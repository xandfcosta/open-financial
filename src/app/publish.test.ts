import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Span } from '../domain/event-file.ts'
import type { LedgerEvent } from '../domain/events.ts'
import { DriveAccessRefused, type DriveReport } from '../domain/ports.ts'
import { type PublishDeps, publishEvents } from './publish.ts'

function setup(total: number) {
  const make = (clock: number): LedgerEvent => ({
    type: 'BalanceRecorded',
    accountId: 'a1',
    day: '2026-12-01',
    cents: clock,
    id: 'phone:' + clock,
    device: 'phone',
    clock,
    version: 1,
  })
  const events = Array.from({ length: total }, (_, i) => make(i + 1))
  const state = {
    access: JSON.stringify({ token: 't', expiresAt: 100 }),
    report: undefined as DriveReport | undefined,
    failure: undefined as Error | undefined,
    files: [] as { name: string; clocks: number[] }[],
  }
  const deps = {
    now: () => 50,
    ledger: {
      ownHead: async () => (events.length ? { device: 'phone', clock: events.length } : undefined),
      ownEvents: async ({ after, through }: Span, limit: number) =>
        events.filter(({ clock }) => clock > after && clock <= through).slice(0, limit),
    },
    secrets: {
      read: async () => state.access,
      save: async (_: string, text: string) => {
        state.access = text
      },
    },
    driveReports: {
      last: async () => state.report,
      save: async (report: DriveReport) => {
        state.report = report
      },
    },
    drive: {
      openFolder: async () => 'pasta',
      listEventFiles: async () => state.files.map((file) => file.name),
      createEventFile: async (_token: string, _folderId: string, name: string, json: string) => {
        if (state.failure) throw state.failure
        state.files.push({ name, clocks: JSON.parse(json).events.map((event: LedgerEvent) => event.clock) })
      },
    },
  } as unknown as PublishDeps
  const publish = async () => {
    for await (const _ of publishEvents(deps));
  }
  const grow = () => events.push(make(events.length + 1))
  const names = () => state.files.map((file) => file.name)
  return { state, publish, grow, names }
}

test('cada envio leva só o que falta, em arquivos de tamanho limitado', async () => {
  const { state, publish, grow, names } = setup(5001)
  await publish()
  assert.deepEqual(names(), ['phone-000000-005000.json', 'phone-005000-005001.json'])
  await publish()
  assert.equal(state.files.length, 2)
  grow()
  await publish()
  assert.deepEqual(state.files[2], { name: 'phone-005001-005002.json', clocks: [5002] })
})

test('arquivo apagado no Drive é refeito igual', async () => {
  const { state, publish, grow } = setup(2)
  await publish()
  grow()
  await publish()
  grow()
  await publish()
  const [lost] = state.files.splice(1, 1)
  await publish()
  assert.equal(state.files.length, 3)
  assert.deepEqual(state.files[2], lost)
})

test('arquivos de outro aparelho não contam como deste', async () => {
  const { state, publish, names } = setup(1)
  state.files.push({ name: 'desktop-000000-000009.json', clocks: [] })
  await publish()
  assert.deepEqual(names(), ['desktop-000000-000009.json', 'phone-000000-000001.json'])
})

test('falha é avisada sem esquecer o último envio, e a tentativa seguinte resolve', async () => {
  const { state, publish, grow, names } = setup(1)
  await publish()
  grow()
  state.failure = new Error('sem espaço')
  await publish()
  assert.deepEqual(state.report, { finishedAt: 50, problem: 'sem espaço' })
  state.failure = undefined
  await publish()
  assert.deepEqual(state.report, { finishedAt: 50 })
  assert.deepEqual(names(), ['phone-000000-000001.json', 'phone-000001-000002.json'])
})

test('acesso recusado passa a valer como vencido, e vencido não envia nada', async () => {
  const { state, publish } = setup(1)
  state.failure = new DriveAccessRefused('recusado')
  await publish()
  assert.equal(JSON.parse(state.access).expiresAt, 0)
  state.failure = undefined
  await publish()
  assert.equal(state.files.length, 0)
})
