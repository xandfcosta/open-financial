import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Budgets, monthBudget } from './budgets.ts'
import { isDay } from './day.ts'
import { monthTotals } from './month-count.ts'
import type { Transaction } from './projection.ts'
import { allTags } from './tags.ts'
import {
  filterTransactions,
  KINDS,
  NO_FILTER,
  NO_TAG,
  sortTransactions,
  type TransactionFilter,
} from './transaction-filter.ts'

const move = (id: string, day: string, cents: number, more: Partial<Transaction> = {}): Transaction => ({
  transactionId: id,
  accountId: 'a1',
  day,
  cents,
  currency: 'BRL',
  description: 'Compra',
  pending: false,
  removed: false,
  ...more,
})
// Do dia mais novo para o mais antigo, como o histórico entrega.
const transactions = [
  move('a', '2026-12-20', 500000),
  move('b', '2026-12-12', -10000, { tagId: 'food' }),
  move('c', '2026-12-12', -5001, { tagId: 'food', budgetId: 'fun' }),
  move('d', '2026-12-10', -90000, { tagId: 'investment', accountId: 'a2' }),
  move('e', '2026-12-08', -10000, { tagId: 'food', excluded: true }),
  move('f', '2026-12-05', -700),
]
const budgets: Budgets = { plans: {}, tagBudgets: {} }
const find = (filter: Partial<TransactionFilter>) =>
  filterTransactions(transactions, { tags: allTags([]), budgets }, { ...NO_FILTER, ...filter })
const ids = (found: Transaction[]) => found.map(({ transactionId }) => transactionId).join('')

test('cada filtro novo sozinho', () => {
  assert.equal(ids(find({ kind: 'income' })), 'a')
  assert.equal(ids(find({ kind: 'spent' })), 'bcf')
  assert.equal(ids(find({ kind: 'saved' })), 'd')
  assert.equal(ids(find({ kind: 'outside' })), 'e')
  assert.equal(ids(find({ budgetId: 'fixed' })), 'b')
  assert.equal(ids(find({ budgetId: 'fun' })), 'c')
  assert.equal(ids(find({ day: '2026-12-12' })), 'bc')
  assert.equal(ids(find({ min: 10000 })), 'abd')
  assert.equal(ids(find({ max: 5001 })), 'cf')
  assert.equal(ids(find({ min: 5001, max: 10000 })), 'bc')
  assert.equal(ids(find({ min: 2, max: 1 })), '')
})

test('"sem tag" é o gasto que falta marcar, a não ser que o dono peça as entradas', () => {
  assert.equal(ids(find({ tagId: NO_TAG })), 'f')
  assert.equal(ids(find({ tagId: NO_TAG, kind: 'spent' })), 'f')
  assert.equal(ids(find({ tagId: NO_TAG, kind: 'income' })), 'a')
})

test('o que não conta no mês só aparece quando o dono pede', () => {
  assert.equal(ids(find({})), 'abcdf')
  assert.equal(ids(find({ showOutside: true })), 'abcdef')
  assert.equal(ids(find({ showOutside: true, min: 10000 })), 'abde')
  assert.equal(ids(find({ showOutside: true, kind: 'spent' })), 'bcf')
})

test('os filtros valem juntos, e os tipos repartem o mês sem sobra', () => {
  assert.equal(ids(find({ day: '2026-12-12', budgetId: 'fixed', kind: 'spent', max: 10000 })), 'b')
  assert.equal(ids(find({ accountId: 'a2', kind: 'spent' })), '')
  assert.equal(KINDS.flatMap((kind) => find({ kind })).length, transactions.length)
})

test('o total de um orçamento filtrado é o da tela de Orçamento', () => {
  for (const { id, used, count } of monthBudget(budgets, transactions, '2026-12').lines) {
    const found = find({ budgetId: id })
    assert.equal(found.length, count)
    assert.equal(monthTotals(found)[0]?.out ?? 0, used)
  }
})

test('ordenar por valor ignora o sentido do dinheiro e, no empate, mantém o mais novo primeiro', () => {
  assert.equal(ids(sortTransactions(transactions, 'newest')), 'abcdef')
  assert.equal(ids(sortTransactions(transactions, 'oldest')), 'fedcba')
  assert.equal(ids(sortTransactions(transactions, 'largest')), 'adbecf')
  assert.equal(ids(sortTransactions(transactions, 'smallest')), 'fcbeda')
})

test('só um dia que existe serve de filtro', () => {
  assert.deepEqual(['2026-12-31', '2028-02-29'].map(isDay), [true, true])
  assert.deepEqual(
    ['', '2026-12', '2026-02-30', '2026-13-01', '2026-12-00', '2026-12-1x'].map(isDay),
    Array(6).fill(false),
  )
})
