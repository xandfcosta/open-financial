import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ownerChanges } from './changes.ts'
import type { Fact, LedgerEvent } from './events.ts'

const at = (clock: number, fact: Fact): LedgerEvent => ({
  ...fact,
  id: 'phone:' + clock,
  device: 'phone',
  clock,
  version: 1,
})
const tagged = (transactionId: string, tagId: string | null): Fact => ({
  type: 'TagSet',
  transactionId,
  accountId: 'a1',
  tagId,
})
const ids = (events: LedgerEvent[]) => ownerChanges(events).map((event) => event.id)

test('só o que o dono fez conta como mudança, da mais nova para a mais antiga', () => {
  const events = [
    at(1, { type: 'BalanceRecorded', accountId: 'a1', day: '2026-12-01', cents: 1 }),
    at(2, tagged('t1', 'food')),
    at(3, { type: 'TransactionRemoved', transactionId: 't2', accountId: 'a1' }),
    at(4, { type: 'TagCreated', tagId: 'custom:viagem', name: 'Viagem' }),
  ]
  assert.deepEqual(ids(events), ['phone:4', 'phone:2'])
})

test('da mesma transação fica só a última escolha, mesmo fora de ordem ou repetida', () => {
  const [first, second, other] = [at(1, tagged('t1', 'food')), at(2, tagged('t1', null)), at(3, tagged('t2', 'food'))]
  assert.deepEqual(ids([other, second, first, second]), ['phone:3', 'phone:2'])
})
