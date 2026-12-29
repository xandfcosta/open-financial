import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type EventFile, joinSpans, type Span, writeEventFile } from '../domain/event-file.ts'
import type { LedgerEvent } from '../domain/events.ts'
import { DriveAccessRefused, DriveAppRefused, DriveOverloaded, type DriveReport } from '../domain/ports.ts'
import { disconnectDrive, driveStatus, type ExchangeDeps } from './drive.ts'
import { createExchange } from './exchange.ts'

const balance = (device: string, clock: number): LedgerEvent => ({
  type: 'BalanceRecorded',
  accountId: 'a1',
  day: '2026-12-01',
  cents: clock,
  id: device + ':' + clock,
  device,
  clock,
  version: 1,
})
function fileOf(device: string, after: number, through: number, clocks = [through]) {
  const events = clocks.map((clock) => balance(device, clock))
  const { name, content } = writeEventFile({ device, span: { after, through }, events })
  return { name, content }
}

/** O aparelho "phone", com `total` eventos próprios, e um Drive com `files`. */
function setup({ total = 0, files = [] as { name: string; content: string }[] } = {}) {
  const own = Array.from({ length: total }, (_, i) => balance('phone', i + 1))
  const received = new Map<string, Span[]>()
  const others: LedgerEvent[] = []
  const secrets = new Map([['drive.access', JSON.stringify({ token: 't', expiresAt: 100 })]])
  const drive = {
    files,
    downloads: [] as string[],
    /** Roda antes de cada pedido ao Drive. Serve para falhar ou para mudar algo no meio. */
    before: async (_request: 'marker' | 'news' | 'list' | 'read' | 'create' | 'trash', _name?: string) => {},
  }
  const clock = { now: 50 }
  const inDrive = () => JSON.stringify(drive.files.map((file) => file.name))
  let report: DriveReport | undefined
  const deps = {
    now: () => clock.now,
    ledger: {
      ownDevice: async () => 'phone',
      heldSpans: async () =>
        new Map([...received, ...(own.length ? [['phone', [{ after: 0, through: own.length }]] as const] : [])]),
      eventsOf: async (device: string, { after, through }: Span, limit: number) =>
        [...own, ...others]
          .filter((event) => event.device === device && event.clock > after && event.clock <= through)
          .slice(0, limit),
      receive: async (batch: EventFile[]) => {
        for (const { device, span, events } of batch) {
          received.set(device, joinSpans([...(received.get(device) ?? []), span]))
          others.push(...events)
        }
      },
    },
    secrets: {
      read: async (name: string) => secrets.get(name),
      save: async (name: string, text: string) => void secrets.set(name, text),
      forget: async (name: string) => void secrets.delete(name),
    },
    driveReports: {
      last: async () => report,
      save: async (next: DriveReport) => {
        // Como o IndexedDB, guarda uma cópia; aqui, sem os campos vazios.
        report = JSON.parse(JSON.stringify(next))
      },
    },
    drive: {
      // Aqui, o ponto na história do Drive é a própria lista de arquivos.
      newsMarker: async () => {
        await drive.before('marker')
        return inDrive()
      },
      hasNews: async (_token: string, marker: string) => {
        await drive.before('news')
        return marker !== inDrive()
      },
      openFolder: async () => 'pasta',
      listEventFiles: async () => {
        await drive.before('list')
        return drive.files.map(({ name }) => ({ id: name, name }))
      },
      readEventFile: async (_token: string, id: string) => {
        await drive.before('read', id)
        drive.downloads.push(id)
        return drive.files.find((file) => file.name === id)!.content
      },
      createEventFile: async (_token: string, _folderId: string, name: string, content: string) => {
        await drive.before('create', name)
        drive.files.push({ name, content })
        return name
      },
      trashEventFile: async (_token: string, id: string) => {
        await drive.before('trash', id)
        drive.files = drive.files.filter((file) => file.name !== id)
      },
    },
  } as unknown as ExchangeDeps
  return {
    deps,
    drive,
    received,
    clock,
    exchange: createExchange(deps, 20),
    /** Os pedidos feitos ao Drive enquanto `work` roda. */
    async requests(work: () => Promise<unknown>) {
      const { before } = drive
      const made: string[] = []
      drive.before = async (request, name) => {
        made.push(request)
        await before(request, name)
      }
      await work()
      drive.before = before
      return made
    },
    grow: () => own.push(balance('phone', own.length + 1)),
    names: () => drive.files.map((file) => file.name),
    receivedIds: () => others.map((event) => event.id),
    /** O que as telas mostram do relatório. */
    report: () => {
      const { settled: _settled, delivered: _delivered, ...shown } = report ?? {}
      return shown
    },
    setReport: (next: DriveReport) => (report = next),
  }
}
const failOn = (request: string, error: Error, name?: string) => async (current: string, currentName?: string) => {
  if (current === request && (!name || name === currentName)) throw error
}
const works = async () => {}

test('cada envio leva só o que falta, em arquivos de tamanho limitado', async () => {
  const { exchange, grow, names } = setup({ total: 5001 })
  await exchange.run()
  assert.deepEqual(names(), ['phone-000000-005000.json', 'phone-005000-005001.json'])
  await exchange.run()
  assert.equal(names().length, 2)
  grow()
  await exchange.run()
  assert.equal(names()[2], 'phone-005001-005002.json')
})

test('arquivo apagado no Drive é refeito igual', async () => {
  const { exchange, drive, grow } = setup({ total: 2 })
  await exchange.run()
  grow()
  await exchange.run()
  grow()
  await exchange.run()
  const [lost] = drive.files.splice(1, 1)
  await exchange.run()
  assert.equal(drive.files.length, 3)
  assert.deepEqual(drive.files[2], lost)
})

test('arquivo perdido de outro aparelho é refeito, só no trecho que este tem por inteiro', async () => {
  const { exchange, drive, names } = setup({
    files: [fileOf('desktop', 0, 5, [3]), fileOf('desktop', 5, 7), fileOf('desktop', 9, 12)],
  })
  await exchange.run()
  const [lost] = drive.files.splice(0, 1)
  await exchange.run()
  assert.deepEqual(names().slice(2), [lost.name])
  assert.deepEqual(drive.files[2], lost)
})

test('só se baixa o que falta aqui, inclusive quando outro aparelho recria um trecho com outro nome', async () => {
  const { exchange, drive, receivedIds } = setup({
    files: [fileOf('desktop', 0, 4), fileOf('desktop', 4, 9), { name: 'notas.txt', content: '' }],
  })
  await exchange.run()
  assert.deepEqual(receivedIds(), ['desktop:4', 'desktop:9'])
  drive.downloads = []
  await exchange.run()
  assert.deepEqual(drive.downloads, [])
  drive.files.push(fileOf('desktop', 0, 9), fileOf('desktop', 9, 12))
  await exchange.run()
  assert.deepEqual(drive.downloads, ['desktop-000009-000012.json'])
})

test('um buraco não impede os outros arquivos, e o que faltava entra quando aparece', async () => {
  const { exchange, drive, received, receivedIds } = setup({
    files: [fileOf('desktop', 0, 4), fileOf('desktop', 8, 9)],
  })
  await exchange.run()
  assert.deepEqual(receivedIds(), ['desktop:4', 'desktop:9'])
  drive.files.push(fileOf('desktop', 4, 8))
  await exchange.run()
  assert.deepEqual(received.get('desktop'), [{ after: 0, through: 9 }])
})

test('arquivo inválido é avisado e não impede de enviar, mas a troca só conta quando se resolve', async () => {
  const good = fileOf('desktop', 4, 9)
  const { exchange, drive, names, receivedIds, report, setReport } = setup({
    total: 1,
    files: [fileOf('desktop', 0, 4), { ...good, content: good.content.slice(0, -5) }],
  })
  setReport({ finishedAt: 7, renewalTried: true })
  await exchange.run()
  assert.deepEqual(receivedIds(), ['desktop:4'])
  assert.ok(names().includes('phone-000000-000001.json'))
  assert.match(report().problem!, /desktop-000004-000009\.json do Drive está inválido/)
  assert.equal(report().finishedAt, 7)
  // O Drive aceitou o acesso, então ele pode se renovar sozinho da próxima vez.
  assert.equal(report().renewalTried, undefined)
  drive.files[1] = good
  await exchange.run()
  assert.deepEqual(receivedIds(), ['desktop:4', 'desktop:9'])
  assert.deepEqual(report(), { finishedAt: 50 })
})

test('falha no meio do recebimento mantém os lotes já gravados, e a próxima vez continua dali', async () => {
  const { exchange, drive, receivedIds, report } = setup({
    files: Array.from({ length: 25 }, (_, i) => fileOf('desktop', i, i + 1)),
  })
  drive.before = failOn('read', new Error('sem internet'), 'desktop-000022-000023.json')
  await exchange.run()
  assert.equal(receivedIds().length, 20)
  assert.deepEqual(report(), { problem: 'sem internet' })
  drive.before = works
  await exchange.run()
  assert.equal(new Set(receivedIds()).size, 25)
  assert.equal(receivedIds().length, 25)
})

test('falha no envio é avisada sem esquecer a última troca, e a tentativa seguinte resolve', async () => {
  const { exchange, drive, grow, names, report } = setup({ total: 1 })
  await exchange.run()
  grow()
  drive.before = failOn('create', new Error('sem espaço'))
  await exchange.run()
  assert.deepEqual(report(), { finishedAt: 50, problem: 'sem espaço' })
  drive.before = works
  await exchange.run()
  assert.deepEqual(report(), { finishedAt: 50 })
  assert.equal(names().length, 2)
})

test('acesso recusado passa a valer como vencido e encerra a rodada', async () => {
  const { deps, exchange, drive, names, report } = setup({ total: 1, files: [fileOf('desktop', 0, 4)] })
  drive.before = failOn('read', new DriveAccessRefused('recusado'))
  await exchange.run()
  assert.equal(names().length, 1)
  assert.equal(report().problem, 'recusado')
  const status = await driveStatus(deps)
  assert.ok(status.connected && status.expired)
  drive.before = async () => assert.fail('usou o acesso vencido')
  await exchange.run()
  assert.equal(report().problem, 'recusado')
})

test('mudança feita durante uma troca vai na rodada seguinte, e vários pedidos viram uma só', async () => {
  const { exchange, drive, grow, names } = setup({ total: 1 })
  let lists = 0
  let asked: Promise<void>[] = []
  drive.before = async (request) => {
    if (request === 'list') lists++
    // O histórico já foi lido: esta rodada não vê o que surgir agora.
    if (request !== 'create' || asked.length) return
    grow()
    asked = [exchange.run(), exchange.run(), exchange.run()]
  }
  await exchange.run()
  assert.deepEqual(names(), ['phone-000000-000001.json'])
  await Promise.all(asked)
  assert.deepEqual(names(), ['phone-000000-000001.json', 'phone-000001-000002.json'])
  assert.equal(lists, 2)
})

test('desconectar no meio de uma troca espera, e a conexão não reaparece', async () => {
  const { deps, exchange, drive, report } = setup({ total: 1 })
  let disconnected: Promise<void> | undefined
  drive.before = async (request) => {
    if (request !== 'create') return
    disconnected = exchange.whenIdle(() => disconnectDrive(deps.secrets, deps.driveReports))
    throw new DriveAccessRefused('recusado')
  }
  await exchange.run()
  await disconnected
  assert.deepEqual(await driveStatus(deps), { connected: false })
  assert.deepEqual(report(), {})
})

test('a recusa de um acesso antigo não derruba o que foi renovado no meio', async () => {
  const { deps, exchange, drive } = setup({ total: 1 })
  drive.before = async () => {
    await deps.secrets.save('drive.access', JSON.stringify({ token: 'novo', expiresAt: 100 }))
    throw new DriveAccessRefused('recusado')
  }
  await exchange.run()
  const status = await driveStatus(deps)
  assert.ok(status.connected && !status.expired)
})

test('consulta sem novidade não lista nem baixa nada', async () => {
  const { exchange, requests } = setup({ total: 1 })
  // O próprio envio também é uma mudança no Drive: a primeira consulta a confere.
  await exchange.run()
  await exchange.check()
  assert.deepEqual(await requests(exchange.check), ['news'])
})

test('consulta recebe o que chegou ao Drive e envia o que mudou aqui', async () => {
  const { exchange, drive, grow, names, receivedIds } = setup({ total: 1 })
  await exchange.run()
  drive.files.push(fileOf('desktop', 0, 4))
  await exchange.check()
  assert.deepEqual(receivedIds(), ['desktop:4'])
  grow()
  await exchange.check()
  assert.equal(names().at(-1), 'phone-000001-000002.json')
})

test('escolhas em seguida vão num arquivo só', async () => {
  const { exchange, grow, names } = setup({ total: 1 })
  await exchange.run()
  const soon = [1, 2, 3].map(() => {
    grow()
    return exchange.checkSoon()
  })
  assert.equal(names().length, 1)
  await Promise.all(soon)
  assert.deepEqual(names().slice(1), ['phone-000001-000004.json'])
})

test('consulta que falha não avisa, e a próxima envia o que ficou', async () => {
  const { exchange, drive, grow, names, report } = setup({ total: 1 })
  await exchange.run()
  grow()
  drive.before = async () => {
    throw new Error('sem internet')
  }
  await exchange.check()
  assert.deepEqual(report(), { finishedAt: 50 })
  drive.before = works
  await exchange.check()
  assert.equal(names().length, 2)
})

test('o app recusado avisa até numa consulta, e o aviso só sai quando uma troca dá certo', async () => {
  const { deps, drive, exchange } = setup({ total: 1 })
  drive.before = failOn('marker', new DriveAppRefused('O Google recusou o app.'))
  await exchange.check()
  assert.equal((await deps.driveReports.last())?.isRefused, true)
  assert.match((await deps.driveReports.last())?.problem ?? '', /recusou o app/)
  drive.before = failOn('marker', new Error('sem internet'))
  await exchange.run()
  assert.equal((await deps.driveReports.last())?.isRefused, true)
  drive.before = works
  await exchange.run()
  assert.equal((await deps.driveReports.last())?.isRefused, undefined)
  assert.equal((await driveStatus(deps)).connected, true)
})

test('pedido do dono junto de uma consulta avisa a falha', async () => {
  const { exchange, drive, report } = setup({ total: 1 })
  drive.before = async () => {
    throw new Error('sem internet')
  }
  await Promise.all([exchange.check(), exchange.run()])
  assert.equal(report().problem, 'sem internet')
})

test('arquivo inválido não é baixado de novo a cada consulta', async () => {
  const { exchange, drive, requests } = setup({ files: [{ ...fileOf('desktop', 0, 4), content: '{' }] })
  await exchange.check()
  assert.equal(drive.downloads.length, 1)
  assert.deepEqual(await requests(exchange.check), ['news'])
})

test('Drive sobrecarregado faz as consultas esperarem cada vez mais, mas não o dono', async () => {
  const { deps, exchange, drive, clock, requests, report } = setup({ total: 1 })
  await deps.secrets.save('drive.access', JSON.stringify({ token: 't', expiresAt: 1e9 }))
  drive.before = async () => {
    throw new DriveOverloaded('muitos pedidos')
  }
  await exchange.check()
  assert.deepEqual(report().pause, { until: 60_050, ms: 60_000 })
  assert.deepEqual(await requests(exchange.check), [])
  clock.now = 60_050
  await exchange.check()
  assert.deepEqual(report().pause, { until: 180_050, ms: 120_000 })
  for (let i = 0; i < 8; i++) {
    clock.now = report().pause!.until
    await exchange.check()
  }
  assert.equal(report().pause!.ms, 900_000)
  assert.deepEqual(await requests(exchange.check), [])
  drive.before = works
  await exchange.run()
  assert.equal(report().pause, undefined)
})

test('sem acesso, a consulta não faz nada', async () => {
  const { deps, exchange, requests } = setup({ total: 1 })
  await disconnectDrive(deps.secrets, deps.driveReports)
  assert.deepEqual(await requests(exchange.check), [])
})

const all = (name: string, count: number) => Array.from({ length: count }, (_, i) => fileOf(name, i, i + 1))

test('com muitos arquivos, o aparelho junta os seus num só, e ninguém baixa nem recria os antigos', async () => {
  const { exchange, drive, grow, names, report } = setup({ total: 20, files: all('phone', 19) })
  await exchange.run()
  assert.equal(names().length, 20)
  grow()
  await exchange.run()
  assert.deepEqual(names(), ['phone-000020-000021.json', 'phone-000000-000021.json'])
  assert.deepEqual(report(), { finishedAt: 50 })
  await exchange.run()
  assert.equal(names().length, 2)

  // Outro aparelho que já tinha tudo, e um que nunca viu nada.
  const reader = setup({ files: drive.files })
  await reader.exchange.run()
  assert.equal(new Set(reader.receivedIds()).size, 21)
  const upToDate = setup({ files: all('phone', 21) })
  await upToDate.exchange.run()
  upToDate.drive.files = [...drive.files]
  upToDate.drive.downloads = []
  await upToDate.exchange.run()
  assert.deepEqual(upToDate.drive.downloads, [])
  assert.deepEqual(upToDate.names(), names())
})

test('os de outro aparelho só são juntados quando passam muito, e só no trecho que este tem', async () => {
  const some = setup({ files: all('desktop', 39) })
  await some.exchange.run()
  assert.equal(some.names().length, 39)
  const many = setup({ files: [...all('desktop', 40), fileOf('desktop', 50, 60)] })
  await many.exchange.run()
  assert.deepEqual(many.names(), ['desktop-000050-000060.json', 'desktop-000000-000040.json'])
})

test('um arquivo cheio não é refeito nem relido, e só o resto é juntado de novo', async () => {
  const { exchange, drive, grow, names, requests } = setup({ total: 5000 })
  await exchange.run()
  for (let i = 0; i < 20; i++) {
    grow()
    await exchange.run()
  }
  assert.equal(names().length, 21)
  const made = await requests(exchange.run)
  assert.deepEqual(names(), ['phone-000000-005000.json', 'phone-005000-005020.json'])
  assert.deepEqual(drive.downloads, ['phone-005000-005020.json'])
  assert.equal(made.filter((request) => request === 'trash').length, 20)
})

test('nada sai do Drive se o arquivo junto não voltar igual', async () => {
  const { deps, exchange, drive, names, report } = setup({ total: 20, files: all('phone', 20) })
  const { readEventFile } = deps.drive
  deps.drive.readEventFile = async (token, id) => (await readEventFile(token, id)).slice(0, -5)
  await exchange.run()
  assert.equal(names().length, 21)
  assert.deepEqual(report(), { finishedAt: 50 })
  // Na vez seguinte ele usa o que já criou, em vez de enviar outro.
  deps.drive.readEventFile = readEventFile
  await exchange.run()
  assert.deepEqual(names(), ['phone-000000-000020.json'])
  assert.deepEqual(drive.downloads, ['phone-000000-000020.json', 'phone-000000-000020.json'])
})

test('interromper a junção em qualquer etapa não perde nada nem avisa o dono', async () => {
  for (const request of ['create', 'read', 'trash']) {
    const { exchange, drive, names, report } = setup({ total: 25, files: all('phone', 25) })
    let calls = 0
    drive.before = async (current) => {
      if (current === request && ++calls === (request === 'trash' ? 4 : 1)) throw new Error('sem internet')
    }
    await exchange.run()
    assert.deepEqual(report(), { finishedAt: 50 }, request)
    assert.equal(names().length, { create: 25, read: 26, trash: 22 }[request], request)
    await exchange.run()
    assert.deepEqual(names(), ['phone-000000-000025.json'], request)
  }
})

test('com nomes repetidos, dois aparelhos ficam com o mesmo arquivo', async () => {
  const { deps, exchange } = setup({ total: 20 })
  const [whole] = [
    fileOf(
      'phone',
      0,
      20,
      Array.from({ length: 20 }, (_, i) => i + 1),
    ),
  ]
  let files = [
    { id: 'b', ...whole },
    { id: 'a', ...whole },
    ...all('phone', 20).map((file) => ({ id: file.name, ...file })),
  ]
  deps.drive.listEventFiles = async () => files.map(({ id, name }) => ({ id, name }))
  deps.drive.readEventFile = async (_token, id) => files.find((file) => file.id === id)!.content
  deps.drive.trashEventFile = async (_token, id) => {
    files = files.filter((file) => file.id !== id)
  }
  await exchange.run()
  assert.deepEqual(
    files.map(({ id }) => id),
    ['a'],
  )
})

test('o acesso recusado durante a junção vale como vencido', async () => {
  const { deps, exchange, drive } = setup({ total: 20, files: all('phone', 20) })
  drive.before = failOn('trash', new DriveAccessRefused('recusado'))
  await exchange.run()
  const status = await driveStatus(deps)
  assert.ok(status.connected && status.expired)
})
