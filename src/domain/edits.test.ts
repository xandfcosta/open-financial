import assert from 'node:assert/strict'
import { test } from 'node:test'
import { budgetOf, monthBudget, NO_BUDGETS } from './budgets.ts'
import {
  isMoved,
  listedIn,
  monthOf,
  monthRange,
  nameOf,
  renameTransaction,
  setReferenceMonth,
  TRANSACTION_NAME_LIMIT,
  transactionsIn,
  usualMonth,
} from './edits.ts'
import type { Fact, LedgerEvent } from './events.ts'
import { needsTag } from './month-count.ts'
import { monthHistory } from './month-summary.ts'
import { project, type Transaction } from './projection.ts'

const details = {
  transactionId: 't1',
  accountId: 'a1',
  day: '2026-12-30',
  cents: -1000,
  currency: 'BRL',
  description: 'PG *LOJA 123',
  pending: false,
}
const purchase: Transaction = { ...details, removed: false }
const moved: Transaction = { ...purchase, referenceMonth: '2027-01' }
const at = (clock: number, fact: Fact, device = 'phone'): LedgerEvent => ({
  ...fact,
  id: device + ':' + clock,
  device,
  clock,
  version: 1,
})
const target = { transactionId: 't1', accountId: 'a1' }
const imported = (description = details.description): Fact => ({ type: 'TransactionImported', ...details, description })
const renamed = (name: string | null): Fact => ({ type: 'TransactionRenamed', ...target, name })
const referred = (month: string | null): Fact => ({ type: 'ReferenceMonthSet', ...target, month })
const after = (events: LedgerEvent[]) => project(events).transactions.get('t1')

test('o nome do dono aparece no lugar do que veio do banco, que continua guardado', () => {
  const transaction = after([at(1, imported()), at(2, renamed('Presente da Ana'))])
  assert.ok(transaction)
  assert.equal(nameOf(transaction), 'Presente da Ana')
  assert.equal(transaction.description, 'PG *LOJA 123')
})

test('uma nova leitura do banco não desfaz as edições', () => {
  const events = [at(1, imported()), at(2, renamed('Presente')), at(3, referred('2027-01')), at(4, imported('PG LOJA'))]
  const transaction = after(events)
  assert.ok(transaction)
  assert.deepEqual(
    [nameOf(transaction), monthOf(transaction), transaction.description],
    ['Presente', '2027-01', 'PG LOJA'],
  )
})

test('vale a última edição, com eventos repetidos e fora de ordem', () => {
  const [bank, first, second, month, back] = [
    at(1, imported()),
    at(2, renamed('Um')),
    at(3, renamed(null)),
    at(4, referred('2027-01')),
    at(5, referred(null)),
  ]
  const transaction = after([back, second, bank, month, first, second])
  assert.ok(transaction)
  assert.equal(nameOf(transaction), details.description)
  assert.ok(!isMoved(transaction))
})

test('nome em branco ou igual ao do banco volta ao original, e repetir não grava', () => {
  assert.deepEqual(renameTransaction(purchase, '  Presente   da Ana '), [renamed('Presente da Ana')])
  assert.deepEqual(renameTransaction(purchase, ''), [])
  assert.deepEqual(renameTransaction(purchase, details.description), [])
  for (const typed of ['', details.description])
    assert.deepEqual(renameTransaction({ ...purchase, name: 'Presente' }, typed), [renamed(null)])
  assert.deepEqual(renameTransaction({ ...purchase, name: 'Presente' }, 'Presente'), [])
  assert.deepEqual(renameTransaction(purchase, 'a'.repeat(200)), [renamed('a'.repeat(TRANSACTION_NAME_LIMIT))])
  assert.deepEqual(renameTransaction(undefined, 'Presente'), [])
  // O nome do banco pode ter espaços a mais ou passar do limite: digitado igual, ainda é o dele.
  for (const description of ['PIX  ENVIADO ', 'b'.repeat(200)])
    assert.deepEqual(renameTransaction({ ...purchase, description }, description), [])
})

test('voltar ao mês de sempre desfaz a troca, e repetir não grava', () => {
  assert.deepEqual(setReferenceMonth(purchase, '2027-01'), [referred('2027-01')])
  assert.deepEqual(setReferenceMonth(purchase, null), [])
  assert.deepEqual(setReferenceMonth(moved, null), [referred(null)])
  assert.deepEqual(setReferenceMonth(moved, '2027-01'), [])
  assert.deepEqual(setReferenceMonth(undefined, '2027-01'), [])
})

test('a transação movida conta só no mês de referência, ao centavo', () => {
  const all = [moved, { ...purchase, transactionId: 't2', cents: -501 }]
  const spent = (month: string) => monthBudget(NO_BUDGETS, transactionsIn(all, month), month).spent
  assert.deepEqual([spent('2026-12'), spent('2027-01')], [501, 1000])
  assert.deepEqual(
    monthHistory(NO_BUDGETS, all, [], { month: '2027-01', count: 3 }).map((each) => [each.month, each.spent]),
    [
      ['2026-12', 501],
      ['2027-01', 1000],
    ],
  )
})

test('a compra do cartão conta no mês da fatura, e a escolha do dono vale mais, até para o mês do dia', () => {
  const billed = { ...purchase, closingMonth: '2027-01' }
  assert.deepEqual([usualMonth(purchase), usualMonth(billed), monthOf(billed)], ['2026-12', '2027-01', '2027-01'])
  assert.deepEqual(setReferenceMonth(billed, '2026-12'), [referred('2026-12')])
  assert.equal(monthOf({ ...billed, referenceMonth: '2026-12' }), '2026-12')
  assert.equal(monthOf({ ...billed, excluded: true }), '2026-12')
  assert.equal(monthOf({ ...billed, excluded: true, hidden: true }), monthOf(billed))
})

test('no mês do dia, a movida continua à vista, fora das somas', () => {
  const [shown] = listedIn([moved], '2026-12')
  assert.ok(shown)
  assert.equal(shown.movedTo, '2027-01')
  assert.ok(!needsTag(shown))
  assert.equal(monthBudget(NO_BUDGETS, [shown], '2026-12').spent, 0)
  assert.deepEqual(listedIn([moved], '2027-01'), [moved])
  assert.deepEqual(listedIn([moved], '2026-11'), [])
})

test('a que não conta no mês fica no do dia dela, mesmo se foi movida antes', () => {
  const outside = { ...moved, excluded: true }
  assert.deepEqual(listedIn([outside], '2026-12'), [outside])
  assert.deepEqual(listedIn([outside], '2027-01'), [])
})

test('o orçamento da tag é o do mês de referência', () => {
  const budgets = { plans: {}, tagBudgets: { food: { '2027-01': 'fun' } } }
  assert.equal(budgetOf(budgets, { ...purchase, tagId: 'food' })?.id, 'fixed')
  assert.equal(budgetOf(budgets, { ...moved, tagId: 'food' })?.id, 'fun')
})

test('os meses vão do primeiro ao último em que algo conta, e o atual sempre entra', () => {
  const old: Transaction = { ...purchase, transactionId: 't0', day: '2026-03-05' }
  assert.deepEqual(monthRange([moved, old], '2026-11'), { first: '2026-03', last: '2027-01' })
  assert.deepEqual(monthRange([old], '2026-11'), { first: '2026-03', last: '2026-11' })
  assert.deepEqual(monthRange([], '2026-11'), { first: '2026-11', last: '2026-11' })
})
