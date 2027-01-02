import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { BankInvestments } from '../domain/investments.ts'
import { type Bank, BankKeyRefused, type Ledger, type Secrets, type SyncReport } from '../domain/ports.ts'
import type { AccountSnapshot } from '../domain/reconcile.ts'
import { createSync, SYNC_EVERY_MS } from './sync.ts'

function setup({ connected = true, last = undefined as SyncReport | undefined, version = 'v1' } = {}) {
  const state = {
    now: 1000,
    report: last,
    steps: [] as string[],
    failing: undefined as string | undefined,
    isKeyRefused: false,
    investments: undefined as BankInvestments | undefined,
    updatedAt: undefined as number | undefined,
    healthy: true,
    onRecord: async () => {},
  }
  const bank = {
    open: async (_credential: unknown, id: string) => {
      if (state.isKeyRefused) throw new BankKeyRefused('o Pluggy recusou a chave')
      if (state.failing === id) throw new Error('o Pluggy respondeu 500')
      async function* accounts() {
        yield { account: { accountId: id, name: 'Conta' }, transactions: [] } as unknown as AccountSnapshot
      }
      return {
        institution: 'Banco ' + id,
        healthy: state.healthy,
        updatedAt: state.updatedAt,
        accounts: accounts(),
        investments: async () => state.investments,
      }
    },
  } as unknown as Bank
  const ledger = {
    bankNames: async () => ({}),
    record: async (id: string) => {
      state.steps.push('banco ' + id)
      await state.onRecord()
      return 0
    },
    recordInvestments: async (decide) => {
      const facts = decide({})
      state.steps.push('investimentos')
      return facts.length
    },
  } as Partial<Ledger> as Ledger
  const credential = JSON.stringify({ clientId: 'id', clientSecret: 'segredo-inventado', itemIds: ['1', '2'] })
  const sync = createSync({
    bank,
    ledger,
    secrets: { read: async () => (connected ? credential : undefined) } as unknown as Secrets,
    reports: {
      last: async () => state.report,
      save: async (report) => {
        state.report = JSON.parse(JSON.stringify(report))
      },
    },
    exchange: {
      run: async () => void state.steps.push('troca'),
      whenIdle: (work) => work(),
    },
    version: { id: version },
    now: () => state.now,
  })
  return { state, sync }
}

test('troca com o Drive, lê todos os bancos e troca de novo', async () => {
  const { state, sync } = setup()
  await sync.run()
  assert.deepEqual(state.steps, ['troca', 'banco 1', 'banco 2', 'troca'])
  assert.deepEqual(state.report, {
    attemptedAt: 1000,
    finishedAt: 1000,
    appVersion: 'v1',
    problems: [],
    connections: { 1: { readAt: 1000, readBy: 'v1' }, 2: { readAt: 1000, readBy: 'v1' } },
  })
})

test('os investimentos vêm depois das contas, e só quando o banco os informa', async () => {
  const { state, sync } = setup()
  state.investments = { institution: 'Banco', day: '2026-12-20', investments: [] }
  await sync.run()
  assert.deepEqual(state.steps, ['troca', 'banco 1', 'investimentos', 'banco 2', 'investimentos', 'troca'])
})

test('sem banco conectado, só troca com o Drive, e não diz que leu o banco', async () => {
  const { state, sync } = setup({ connected: false })
  await sync.run()
  assert.deepEqual(state.steps, ['troca', 'troca'])
  assert.deepEqual(state.report, { attemptedAt: 1000, appVersion: 'v1', problems: [] })
})

test('um banco que falha é avisado e não impede o outro', async () => {
  const { state, sync } = setup({
    last: { attemptedAt: 1, finishedAt: 2, problems: [], connections: { 1: { readAt: 2 }, antiga: { readAt: 2 } } },
  })
  state.failing = '1'
  await sync.run()
  assert.deepEqual(state.steps, ['troca', 'banco 2', 'troca'])
  assert.deepEqual(state.report, {
    attemptedAt: 1000,
    finishedAt: 2,
    appVersion: 'v1',
    problems: ['Conexão: o Pluggy respondeu 500'],
    connections: { 1: { readAt: 2, problem: 'o Pluggy respondeu 500' }, 2: { readAt: 1000, readBy: 'v1' } },
  })
  assert.equal(await sync.isDue(), false)
})

test('a chave recusada é um aviso só, e some quando os bancos voltam a ser lidos', async () => {
  const { state, sync } = setup()
  state.isKeyRefused = true
  await sync.run()
  assert.equal(state.report?.isKeyRefused, true)
  assert.deepEqual(state.report?.problems, [])
  assert.match(state.report?.connections?.[2]?.problem ?? '', /recusou a chave/)
  assert.equal(state.report?.finishedAt, undefined)
  state.isKeyRefused = false
  await sync.run()
  assert.equal(state.report?.isKeyRefused, undefined)
})

test('está na hora na primeira vez, depois do intervalo ou a pedido', async () => {
  const { state, sync } = setup()
  assert.equal(await sync.isDue(), true)
  await sync.run()
  state.now += SYNC_EVERY_MS - 1
  assert.equal(await sync.isDue(), false)
  assert.equal(await sync.nextAt(), state.now + 1)
  await sync.resumeOnOpen()
  assert.equal(await sync.isDue(), true)
  await sync.run()
  state.now += SYNC_EVERY_MS
  assert.equal(await sync.isDue(), true)
})

test('uma versão nova do app sincroniza logo, sem esperar o intervalo, e uma vez só', async () => {
  const { state, sync } = setup()
  await sync.run()
  assert.equal(await sync.isDue(), false)
  const updated = setup({ last: state.report, version: 'v2' })
  assert.equal(await updated.sync.isDue(), true)
  await updated.sync.run()
  assert.equal(await updated.sync.isDue(), false)
})

test('o banco que não mudou não é lido de novo, e conta como em dia', async () => {
  const { state, sync } = setup()
  const readAgain = async (options?: { isFull: boolean }) => {
    state.steps = []
    state.now += SYNC_EVERY_MS
    await sync.run(options)
    return state.steps.filter((step) => step.startsWith('banco')).length
  }
  state.updatedAt = 500
  assert.equal(await readAgain(), 2)
  assert.equal(await readAgain(), 0)
  assert.deepEqual(state.steps, ['troca', 'troca'])
  assert.equal(state.report?.connections?.[1]?.readAt, state.now)
  assert.equal(state.report?.finishedAt, state.now)
  assert.equal(await readAgain({ isFull: true }), 2)
  state.updatedAt = 600
  assert.equal(await readAgain(), 2)
  // Sem a hora do banco não se sabe se ele mudou.
  state.updatedAt = undefined
  assert.equal(await readAgain(), 2)
  assert.equal(await readAgain(), 2)
})

test('uma versão nova, uma falha e uma leitura interrompida leem tudo, mesmo sem mudança no banco', async () => {
  const { state, sync } = setup()
  state.updatedAt = 500
  await sync.run()
  const whole = state.report as SyncReport
  const readsAfter = async (last: SyncReport, options: { version?: string; healthy?: boolean } = {}) => {
    const next = setup({ last, version: options.version })
    next.state.updatedAt = 500
    next.state.healthy = options.healthy ?? true
    await next.sync.run()
    return next.state.steps.filter((step) => step.startsWith('banco'))
  }
  assert.deepEqual(await readsAfter(whole), [])
  assert.deepEqual(await readsAfter(whole, { version: 'v2' }), ['banco 1', 'banco 2'])
  assert.deepEqual(await readsAfter(whole, { healthy: false }), ['banco 1', 'banco 2'])
  assert.deepEqual(await readsAfter({ ...whole, unfinished: true }), ['banco 1', 'banco 2'])

  state.failing = '1'
  state.updatedAt = 600
  await sync.run()
  state.failing = undefined
  state.steps = []
  await sync.run()
  assert.deepEqual(state.steps, ['troca', 'banco 1', 'troca'])
})

test('interrompida no meio, a próxima abertura recomeça sem esperar o intervalo', async () => {
  const { state, sync } = setup()
  let atInterruption: SyncReport | undefined
  state.onRecord = async () => {
    atInterruption = state.report
  }
  await sync.run()
  // O navegador encerrou o app na leitura do banco: só ficou o que já estava gravado.
  assert.equal(await setup({ last: atInterruption }).sync.isDue(), true)
})

test('pedido durante uma sincronização espera por ela, sem ler o banco de novo', async () => {
  const { state, sync } = setup()
  let second: Promise<void> | undefined
  let erased: boolean | undefined
  state.onRecord = async () => {
    second ??= sync.run().then(() => void state.steps.push('segundo pedido'))
    erased = await sync.unlessRunning(async () => {})
    assert.equal(await sync.isRunning(), true)
  }
  assert.equal(await sync.isRunning(), false)
  await sync.run()
  await second
  assert.deepEqual(state.steps, ['troca', 'banco 1', 'banco 2', 'troca', 'segundo pedido'])
  assert.equal(erased, false)
  assert.equal(await sync.unlessRunning(async () => {}), true)
})

test('na virada do mês em Brasília, sincroniza na hora e lê todos os bancos, uma vez só', async () => {
  const { state, sync } = setup()
  const reads = () => state.steps.filter((step) => step.startsWith('banco')).length
  state.updatedAt = 500
  state.now = Date.parse('2026-12-31T23:59:30-03:00')
  await sync.run()
  assert.equal(await sync.isDue(), false)
  // Em UTC, janeiro começou três horas antes.
  state.now = Date.parse('2026-12-31T23:59:59-03:00')
  assert.equal(await sync.isDue(), false)
  state.now = Date.parse('2027-01-01T00:00:00-03:00')
  assert.equal(await sync.isDue(), true)
  state.steps = []
  await sync.run()
  assert.equal(reads(), 2, 'não leu o banco que não tinha mudado')
  assert.equal(await sync.isDue(), false)
  state.now += SYNC_EVERY_MS
  state.steps = []
  await sync.run()
  assert.equal(reads(), 0, 'leu tudo de novo no mesmo mês')
})

test('a virada que falha ou para no meio é tentada de novo, e só lê o que faltou', async () => {
  const { state, sync } = setup()
  state.updatedAt = 500
  state.now = Date.parse('2026-12-20T12:00:00-03:00')
  await sync.run()
  const december = state.report as SyncReport
  state.now = Date.parse('2027-01-03T09:00:00-03:00')
  state.failing = '1'
  await sync.run()
  assert.equal(state.report?.connections?.[1]?.readAt, december.attemptedAt)
  state.failing = undefined
  state.now += SYNC_EVERY_MS
  assert.equal(await sync.isDue(), true)
  state.steps = []
  await sync.run()
  assert.deepEqual(state.steps, ['troca', 'banco 1', 'troca'])

  const stopped = setup({ last: { ...december, attemptedAt: state.now, unfinished: true } })
  stopped.state.updatedAt = 500
  stopped.state.now = state.now + 1000
  assert.equal(await stopped.sync.isDue(), true)
  await stopped.sync.run()
  assert.deepEqual(stopped.state.steps, ['troca', 'banco 1', 'banco 2', 'troca'])
})
