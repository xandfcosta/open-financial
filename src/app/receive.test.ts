import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type EventFile, eventFileName, joinSpans, type Span } from '../domain/event-file.ts'
import type { LedgerEvent } from '../domain/events.ts'
import { DriveAccessRefused, type DriveReport } from '../domain/ports.ts'
import type { ExchangeDeps } from './drive.ts'
import { receiveEvents } from './receive.ts'

function fileOf(device: string, after: number, through: number) {
  const event: LedgerEvent = {
    type: 'BalanceRecorded',
    accountId: 'a1',
    day: '2026-12-01',
    cents: through,
    id: device + ':' + through,
    device,
    clock: through,
    version: 1,
  }
  const content = { format: 'open-financial', version: 1, device, after, through, events: [event] }
  return { name: eventFileName(device, { after, through }), text: JSON.stringify(content) }
}

function setup(files: { name: string; text: string }[]) {
  const state = {
    files,
    access: JSON.stringify({ token: 't', expiresAt: 100 }),
    report: { finishedAt: 7 } as DriveReport,
    failAt: undefined as string | undefined,
    failure: new Error('sem internet'),
    downloads: [] as string[],
    received: [] as string[],
    held: new Map<string, Span[]>(),
  }
  const deps = {
    now: () => 50,
    ledger: {
      heldSpans: async () => state.held,
      receive: async (batch: EventFile[]) => {
        for (const { device, span, events } of batch) {
          state.held.set(device, joinSpans([...(state.held.get(device) ?? []), span]))
          state.received.push(...events.map((event) => event.id))
        }
      },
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
        state.report = JSON.parse(JSON.stringify(report))
      },
    },
    drive: {
      listEventFiles: async () => state.files.map(({ name }) => ({ id: name, name })),
      readEventFile: async (_token: string, id: string) => {
        if (id === state.failAt) throw state.failure
        state.downloads.push(id)
        return state.files.find((file) => file.name === id)!.text
      },
    },
  } as unknown as ExchangeDeps
  const receive = async () => {
    state.downloads = []
    for await (const _ of receiveEvents(deps));
  }
  return { state, receive }
}

test('só se baixa o que falta aqui, inclusive quando outro aparelho recria um trecho com outro nome', async () => {
  const { state, receive } = setup([fileOf('phone', 0, 4), fileOf('phone', 4, 9), { name: 'notas.txt', text: '' }])
  await receive()
  assert.deepEqual(state.received, ['phone:4', 'phone:9'])
  await receive()
  assert.deepEqual(state.downloads, [])
  state.files.push(fileOf('phone', 0, 9), fileOf('phone', 9, 12))
  await receive()
  assert.deepEqual(state.downloads, ['phone-000009-000012.json'])
})

test('um buraco não impede os outros arquivos, e o que faltava entra quando aparece', async () => {
  const { state, receive } = setup([fileOf('phone', 0, 4), fileOf('phone', 8, 9)])
  await receive()
  assert.deepEqual(state.received, ['phone:4', 'phone:9'])
  assert.deepEqual(state.held.get('phone'), [
    { after: 0, through: 4 },
    { after: 8, through: 9 },
  ])
  state.files.push(fileOf('phone', 4, 8))
  await receive()
  assert.deepEqual(state.downloads, ['phone-000004-000008.json'])
  assert.deepEqual(state.held.get('phone'), [{ after: 0, through: 9 }])
})

test('arquivo inválido é avisado, não entra nem conta como recebido, e o aviso some quando se resolve', async () => {
  const good = fileOf('phone', 4, 9)
  const { state, receive } = setup([fileOf('phone', 0, 4), { ...good, text: good.text.slice(0, -5) }])
  await receive()
  assert.deepEqual(state.received, ['phone:4'])
  assert.match(state.report.receiveProblem!, /phone-000004-000009\.json do Drive está inválido/)
  assert.equal(state.report.finishedAt, 7)
  state.files[1] = good
  await receive()
  assert.deepEqual(state.received, ['phone:4', 'phone:9'])
  assert.deepEqual(state.report, { finishedAt: 7 })
})

test('falha no meio mantém os lotes já recebidos, e a próxima vez continua dali', async () => {
  const { state, receive } = setup(Array.from({ length: 25 }, (_, i) => fileOf('phone', i, i + 1)))
  state.failAt = 'phone-000022-000023.json'
  await receive()
  assert.equal(state.received.length, 20)
  assert.equal(state.report.receiveProblem, 'sem internet')
  state.failAt = undefined
  await receive()
  assert.equal(state.downloads.length, 5)
  assert.equal(new Set(state.received).size, 25)
})

test('acesso recusado passa a valer como vencido', async () => {
  const { state, receive } = setup([fileOf('phone', 0, 4)])
  state.failAt = 'phone-000000-000004.json'
  state.failure = new DriveAccessRefused('recusado')
  await receive()
  assert.equal(JSON.parse(state.access).expiresAt, 0)
  assert.equal(state.report.receiveProblem, 'recusado')
})
