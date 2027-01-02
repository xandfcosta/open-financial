import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dayOf, shiftMonth } from './day.ts'
import type { Fact, LedgerEvent, TransactionDetails } from './events.ts'
import { applyFacts, NO_PROJECTION, project } from './projection.ts'
import { type AccountSnapshot, type AccountState, reconcile } from './reconcile.ts'

const account = {
  accountId: 'a1',
  connectionId: 'c1',
  institution: 'Banco Inventado',
  name: 'Conta',
  kind: 'bank' as const,
  currency: 'BRL',
}
const transaction = (id: string, day: string, extra: Partial<TransactionDetails> = {}): TransactionDetails => ({
  transactionId: id,
  accountId: 'a1',
  day,
  cents: -1000,
  currency: 'BRL',
  description: 'Padaria',
  pending: false,
  ...extra,
})
const snapshot = (transactions: TransactionDetails[], extra: Partial<AccountSnapshot> = {}): AccountSnapshot => ({
  account,
  balance: { day: '2026-12-20', cents: 5000 },
  transactions,
  complete: true,
  ...extra,
})

function advance(state: AccountState, facts: Fact[]): AccountState {
  const { accounts, transactions } = applyFacts(
    {
      ...NO_PROJECTION,
      accounts: new Map(state.account && [['a1', state.account]]),
      transactions: new Map(state.transactions.map((each) => [each.transactionId, each])),
    },
    facts,
  )
  return { account: accounts.get('a1'), transactions: [...transactions.values()] }
}
const empty: AccountState = { transactions: [] }
const types = (facts: Fact[]) => facts.map((fact) => fact.type)

test('sincronizar de novo sem novidade não gera evento', () => {
  const seen = snapshot([transaction('t1', '2026-12-01'), transaction('t2', '2026-12-02')])
  const first = reconcile(empty, seen)
  assert.deepEqual(types(first), ['AccountImported', 'BalanceRecorded', 'TransactionImported', 'TransactionImported'])
  assert.deepEqual(reconcile(advance(empty, first), seen), [])
})

test('só o que mudou vira evento', () => {
  const state = advance(
    empty,
    reconcile(empty, snapshot([transaction('t1', '2026-12-01', { pending: true }), transaction('t2', '2026-12-02')])),
  )
  const facts = reconcile(
    state,
    snapshot([transaction('t1', '2026-12-01'), transaction('t2', '2026-12-02')], {
      balance: { day: '2026-12-20', cents: 4000 },
    }),
  )
  assert.deepEqual(types(facts), ['BalanceRecorded', 'TransactionImported'])
  assert.equal(advance(state, facts).transactions[0].pending, false)
})

test('transação que some do banco some do app e pode voltar', () => {
  const [t1, t2] = [transaction('t1', '2026-12-01'), transaction('t2', '2026-12-02')]
  const state = advance(empty, reconcile(empty, snapshot([t1, t2])))
  const removal = reconcile(state, snapshot([t1]))
  assert.deepEqual(removal, [{ type: 'TransactionRemoved', transactionId: 't2', accountId: 'a1' }])
  const without = advance(state, removal)
  assert.deepEqual(reconcile(without, snapshot([t1])), [])
  assert.deepEqual(types(reconcile(without, snapshot([t1, t2]))), ['TransactionImported'])
})

test('sair da janela do banco, atualização incompleta e lista vazia não removem nada', () => {
  const [t1, t2, t3] = [
    transaction('t1', '2025-11-30'),
    transaction('t2', '2025-12-01'),
    transaction('t3', '2025-12-02'),
  ]
  const state = advance(empty, reconcile(empty, snapshot([t1, t2, t3])))
  // A janela agora começa em 02/12, e uma transação daquele dia já pode ter ficado de fora.
  assert.deepEqual(reconcile(state, snapshot([t3])), [])
  assert.deepEqual(reconcile(state, snapshot([t1], { complete: false })), [])
  assert.deepEqual(reconcile(state, snapshot([])), [])
})

test('saldo de um dia anterior não substitui o mais novo', () => {
  const state = advance(empty, reconcile(empty, snapshot([])))
  assert.deepEqual(reconcile(state, snapshot([], { balance: { day: '2026-12-19', cents: 1 } })), [])
})

test('ordem de chegada e repetição não mudam o estado, nem entre aparelhos', () => {
  const facts: Fact[] = [
    ...reconcile(empty, snapshot([transaction('t1', '2026-12-01'), transaction('t2', '2026-12-02')])),
    { type: 'TransactionImported', ...transaction('t1', '2026-12-01', { description: 'Padaria Central' }) },
    { type: 'TransactionRemoved', transactionId: 't2', accountId: 'a1' },
    { type: 'BalanceRecorded', accountId: 'a1', day: '2026-12-21', cents: 1 },
  ]
  // Os dois aparelhos trouxeram os mesmos fatos sem conversar.
  const events: LedgerEvent[] = ['phone', 'desktop'].flatMap((device) =>
    facts.map((fact, i) => ({ ...fact, id: device + i, device, clock: i + 1, version: 1 as const })),
  )
  const view = (list: LedgerEvent[]) => {
    const { accounts, transactions } = project(list)
    return JSON.stringify([[...accounts].sort(), [...transactions].sort()])
  }
  const expected = view(events)
  let seed = 7
  for (let round = 0; round < 200; round++) {
    const shuffled = [...events, ...events.slice(round % events.length)]
    for (let i = shuffled.length - 1; i > 0; i--) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      const j = seed % (i + 1)
      ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
    }
    assert.equal(view(shuffled), expected)
  }
  const { transactions, accounts } = project(events)
  assert.equal(transactions.size, 2)
  assert.equal(transactions.get('t1')!.description, 'Padaria Central')
  assert.equal(transactions.get('t2')!.removed, true)
  assert.equal(accounts.get('a1')!.balance!.cents, 1)
})

test('aplicar cada fato ao chegar dá o mesmo que refazer tudo, e não mexe no estado anterior', () => {
  const facts: Fact[] = [
    ...reconcile(empty, snapshot([transaction('t1', '2026-12-01'), transaction('t2', '2026-12-02')])),
    { type: 'TagCreated', tagId: 'custom:viagem', name: 'Viagem' },
    { type: 'TagSet', transactionId: 't1', accountId: 'a1', tagId: 'custom:viagem' },
    { type: 'TagColorSet', tagId: 'custom:viagem', color: 'sky' },
    { type: 'BankNamed', connectionId: 'c1', name: 'Meu banco' },
    { type: 'AccountNamed', accountId: 'a1', name: 'Do dia a dia' },
    { type: 'CarryStartSet', month: '2026-11' },
    { type: 'RecurrenceSet', description: 'Padaria', recurring: true },
    {
      type: 'InvestmentsRecorded',
      connectionId: 'c1',
      institution: 'Banco Inventado',
      day: '2026-12-20',
      investments: [],
    },
    { type: 'TransactionRemoved', transactionId: 't2', accountId: 'a1' },
  ]
  const before = structuredClone(NO_PROJECTION)
  let stepByStep = NO_PROJECTION
  for (const fact of facts) {
    const previous = structuredClone(stepByStep)
    const next = applyFacts(stepByStep, [fact])
    assert.deepEqual(stepByStep, previous)
    assert.notDeepEqual(next, previous, fact.type + ' não mudou nada')
    stepByStep = next
  }
  const events = facts.map((fact, i) => ({ ...fact, id: 'phone:' + i, device: 'phone', clock: i, version: 1 as const }))
  assert.deepEqual(stepByStep, project(events))
  assert.deepEqual(NO_PROJECTION, before)
})

test('o dia é o de Brasília e o mês atravessa o ano', () => {
  assert.equal(dayOf('2026-01-10T03:00:00.000Z'), '2026-01-10')
  assert.equal(dayOf('2026-01-10T02:59:59.000Z'), '2026-01-09')
  assert.equal(shiftMonth('2026-01', -1), '2025-12')
  assert.equal(shiftMonth('2026-12', 1), '2027-01')
})
