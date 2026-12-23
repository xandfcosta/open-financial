import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type EventFile, joinSpans, type Span, writeEventFile } from '../domain/event-file.ts'
import type { LedgerEvent } from '../domain/events.ts'
import { DriveAccessRefused, type DriveReport } from '../domain/ports.ts'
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
    before: async (_request: 'list' | 'read' | 'create', _name?: string) => {},
  }
  let report: DriveReport | undefined
  const deps = {
    now: () => 50,
    ledger: {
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
      },
    },
  } as unknown as ExchangeDeps
  return {
    deps,
    drive,
    received,
    exchange: createExchange(deps),
    grow: () => own.push(balance('phone', own.length + 1)),
    names: () => drive.files.map((file) => file.name),
    receivedIds: () => others.map((event) => event.id),
    report: () => report,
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
  assert.match(report()!.problem!, /desktop-000004-000009\.json do Drive está inválido/)
  assert.equal(report()!.finishedAt, 7)
  // O Drive aceitou o acesso, então ele pode se renovar sozinho da próxima vez.
  assert.equal(report()!.renewalTried, undefined)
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
  assert.equal(report()!.problem, 'recusado')
  const status = await driveStatus(deps)
  assert.ok(status.connected && status.expired)
  drive.before = async () => assert.fail('usou o acesso vencido')
  await exchange.run()
  assert.equal(report()!.problem, 'recusado')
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
