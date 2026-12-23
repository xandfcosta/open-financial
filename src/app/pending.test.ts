import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Span } from '../domain/event-file.ts'
import type { Fact, LedgerEvent } from '../domain/events.ts'
import type { DriveReport } from '../domain/ports.ts'
import { createPending } from './pending.ts'

const tagged = (transactionId: string, tagId: string | null = 'food'): Fact => ({
  type: 'TagSet',
  transactionId,
  accountId: 'a1',
  tagId,
})
const balance: Fact = { type: 'BalanceRecorded', accountId: 'a1', day: '2026-12-01', cents: 1 }

/** O aparelho "phone", com o acesso ao Google valendo até o instante 100, e o que se viu no Drive. */
function setup(facts: Fact[], report?: DriveReport) {
  const events = facts.map(
    (fact, i): LedgerEvent => ({ ...fact, id: 'phone:' + (i + 1), device: 'phone', clock: i + 1, version: 1 }),
  )
  const world = { now: 50, isSending: false, isConnected: true, report }
  const deps = {
    now: () => world.now,
    isSending: () => world.isSending,
    secrets: {
      read: async (name: string) =>
        world.isConnected && name === 'drive.access' ? JSON.stringify({ token: 't', expiresAt: 100 }) : undefined,
    },
    driveReports: { last: async () => world.report },
    ledger: {
      size: async () => events.length,
      heldSpans: async () => new Map([['phone', [{ after: 0, through: events.length }]]]),
      eventsOf: async (_device: string, { after, through }: Span) =>
        events.filter(({ clock }) => clock > after && clock <= through),
      transaction: async (transactionId: string) => ({
        transactionId,
        description: 'Compra ' + transactionId,
        day: '2026-12-01',
      }),
      tags: async () => [{ tagId: 'food', name: 'Alimentação' }],
    },
  } as unknown as Parameters<typeof createPending>[0]
  return { world, deps, pending: createPending(deps) }
}
const upTo = (through: number): DriveReport => ({ delivered: [['phone', [{ after: 0, through }]]] })
const NOTHING_SENT: DriveReport = { delivered: [] }

test('só o que o dono mudou e o Drive não tem fica na lista', async () => {
  const { pending } = setup([tagged('t1'), balance, tagged('t2'), tagged('t3', null)], upTo(1))
  const changes = await pending.read()
  assert.deepEqual(
    changes?.waiting.map(({ title, what }) => [title, what]),
    [
      ['Compra t3', 'Sem tag'],
      ['Compra t2', 'Tag: Alimentação'],
    ],
  )
  assert.deepEqual(
    [...changes.marks],
    [
      ['t3', 'waiting'],
      ['t2', 'waiting'],
    ],
  )
})

test('a lista sobrevive ao encerramento do app', async () => {
  const { deps, pending } = setup([tagged('t1')], NOTHING_SENT)
  const before = await pending.read()
  assert.deepEqual(await createPending(deps).read(), before)
  assert.equal(before?.waiting.length, 1)
})

test('relatório de antes desta lista não faz o que já foi enviado parecer pendente', async () => {
  const held = JSON.stringify([['phone', [{ after: 0, through: 1 }]]])
  const { pending } = setup([tagged('t1')], { settled: { marker: 'm', held } })
  assert.deepEqual((await pending.read())?.waiting, [])
})

test('a marca passa de na fila a enviando, confirma a chegada e some', async () => {
  const { pending, world } = setup([tagged('t1')], NOTHING_SENT)
  const mark = async () => (await pending.read())?.marks.get('t1')
  assert.equal(await mark(), 'waiting')
  world.isSending = true
  assert.equal(await mark(), 'sending')
  world.isSending = false
  world.report = upTo(1)
  const arrived = await pending.read()
  assert.equal(arrived?.marks.get('t1'), 'arrived')
  assert.deepEqual(arrived.waiting, [])
  world.now += 5000
  world.isConnected = true
  assert.notEqual((await pending.read())?.key, arrived.key)
  assert.equal(await mark(), undefined)
})

test('com o acesso vencido, a mudança aparece só neste aparelho', async () => {
  const { pending, world } = setup([tagged('t1')], NOTHING_SENT)
  world.now = 100
  assert.equal((await pending.read())?.marks.get('t1'), 'local')
})

test('sem o Drive não há fila, e desconectar não parece uma chegada', async () => {
  const { pending, world } = setup([tagged('t1')], NOTHING_SENT)
  await pending.read()
  world.isConnected = false
  assert.equal(await pending.read(), undefined)
  world.isConnected = true
  world.report = upTo(1)
  assert.equal((await pending.read())?.marks.size, 0)
})
