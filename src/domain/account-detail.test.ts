import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AccountDetail } from './account-detail.ts'
import type { Fact, LedgerEvent } from './events.ts'
import { type Account, applyFacts, NO_PROJECTION, project } from './projection.ts'
import { type AccountSnapshot, reconcile } from './reconcile.ts'

const account = {
  accountId: 'a1',
  connectionId: 'i1',
  institution: 'Banco',
  name: 'Cartão',
  kind: 'credit' as const,
  currency: 'BRL',
}
const snapshot = (day: string, detail?: AccountDetail): AccountSnapshot => ({
  account,
  balance: { day, cents: -100 },
  detail,
  transactions: [],
  complete: true,
})
const read = (current: Account | undefined, next: AccountSnapshot) => {
  const facts = reconcile({ account: current, transactions: [] }, next)
  const known = { ...NO_PROJECTION, accounts: new Map(current && [['a1', current]]) }
  return { facts, account: applyFacts(known, facts).accounts.get('a1') }
}
const details = (facts: Fact[]) => facts.filter(({ type }) => type === 'AccountDetailRecorded')

test('o detalhe vira evento só quando muda, e quem não informa nada não gera nenhum', () => {
  assert.equal(details(read(undefined, snapshot('2026-12-20')).facts).length, 0)
  assert.equal(details(read(undefined, snapshot('2026-12-20', {})).facts).length, 0)
  const first = read(undefined, snapshot('2026-12-20', { creditLimit: 5000, availableLimit: 4000 }))
  assert.equal(details(first.facts).length, 1)
  assert.equal(
    details(read(first.account, snapshot('2026-12-21', { creditLimit: 5000, availableLimit: 4000 })).facts).length,
    0,
  )
  const later = read(first.account, snapshot('2026-12-21', { creditLimit: 5000 }))
  // O que o banco deixou de informar some, em vez de ficar com o valor velho.
  assert.deepEqual(later.account?.detail, { creditLimit: 5000, day: '2026-12-21' })
  assert.equal(details(read(later.account, snapshot('2026-12-20', { creditLimit: 1 })).facts).length, 0)
})

test('a projeção guarda o detalhe do dia mais novo, com eventos repetidos e fora de ordem', () => {
  const event = (clock: number, fact: Fact): LedgerEvent => ({
    ...fact,
    id: 'd:' + clock,
    device: 'd',
    clock,
    version: 1,
  })
  const events = [
    event(1, { type: 'AccountImported', ...account }),
    event(2, { type: 'AccountDetailRecorded', accountId: 'a1', day: '2026-12-21', detail: { dueDay: '2027-01-05' } }),
    event(3, { type: 'AccountDetailRecorded', accountId: 'a1', day: '2026-12-20', detail: { creditLimit: 1 } }),
    event(4, { type: 'AccountImported', ...account, name: 'Cartão novo' }),
  ]
  const { accounts } = project([...events].reverse().concat(events))
  assert.deepEqual(accounts.get('a1'), {
    ...account,
    name: 'Cartão novo',
    detail: { dueDay: '2027-01-05', day: '2026-12-21' },
  })
})
