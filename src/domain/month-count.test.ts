import assert from 'node:assert/strict'
import { test } from 'node:test'
import { NO_BUDGETS } from './budgets.ts'
import { parseEventFile, writeEventFile } from './event-file.ts'
import type { Fact, LedgerEvent } from './events.ts'
import { monthTotals, needsTag, setMonthCount } from './month-count.ts'
import { project, type Transaction } from './projection.ts'
import { allTags } from './tags.ts'
import { filterTransactions, NO_FILTER, NO_TAG } from './transaction-filter.ts'

const details = {
  transactionId: 't1',
  accountId: 'a1',
  day: '2026-12-01',
  cents: -1000,
  currency: 'BRL',
  description: 'Farmácia São João',
  pending: false,
}
const purchase = (changes: Partial<Transaction> = {}): Transaction => ({ ...details, removed: false, ...changes })
const imported: Fact = { type: 'TransactionImported', ...details }
const counted = (counts: boolean): Fact => ({ type: 'MonthCountSet', transactionId: 't1', accountId: 'a1', counts })
const inOrder = (facts: Fact[], device = 'phone', start = 1): LedgerEvent[] =>
  facts.map((fact, i) => ({ ...fact, id: `${device}:${start + i}`, device, clock: start + i, version: 1 }))
const isExcluded = (events: LedgerEvent[]) => project(events).transactions.get('t1')?.excluded

test('tirar do mês e devolver só viram evento quando mudam algo', () => {
  assert.deepEqual(setMonthCount(purchase(), false), [counted(false)])
  assert.deepEqual(setMonthCount(purchase({ excluded: true }), true), [counted(true)])
  assert.deepEqual(setMonthCount(purchase(), true), [counted(true)])
  assert.deepEqual(setMonthCount(purchase({ excluded: false }), true), [])
  assert.deepEqual(setMonthCount(purchase({ excluded: true }), false), [])
  assert.deepEqual(setMonthCount(undefined, false), [])
})

test('vale a última escolha, em qualquer ordem de chegada, e o banco não a desfaz', () => {
  const events = [
    ...inOrder([imported, counted(false)]),
    ...inOrder([counted(true), counted(false), { ...imported, description: 'Outro nome' }], 'desktop', 3),
  ]
  assert.equal(isExcluded(events), true)
  assert.equal(isExcluded([...events, ...events].reverse()), true)
  assert.equal(isExcluded([...events, ...inOrder([counted(true)], 'phone', 6)]), false)
})

test('a escolha e a cor da tag vão e voltam no arquivo do Drive', () => {
  const events = inOrder([counted(false), { type: 'TagColorSet', tagId: 'custom:a', color: 'teal' }])
  const file = { device: 'phone', span: { after: 0, through: 2 }, events }
  const { name, content } = writeEventFile(file)
  assert.deepEqual(parseEventFile(name, content), file)
})

test('as somas do mês ficam em centavos, por moeda, sem o que não conta', () => {
  const transactions = [
    purchase(),
    purchase({ cents: 5000 }),
    purchase({ cents: -99, excluded: true }),
    purchase({ cents: -250, currency: 'USD' }),
  ]
  assert.deepEqual(monthTotals(transactions), [
    { currency: 'BRL', in: 5000, out: 1000 },
    { currency: 'USD', in: 0, out: 250 },
  ])
})

test('só falta tag no gasto que conta no mês', () => {
  assert.ok(needsTag(purchase()))
  for (const changes of [{ cents: 100 }, { tagId: 'food' }, { excluded: true }]) assert.ok(!needsTag(purchase(changes)))
})

test('busca e filtros valem juntos, sem ligar para acento ou maiúscula', () => {
  const transactions = [
    purchase({ transactionId: 'a', tagId: 'health' }),
    purchase({ transactionId: 'b', accountId: 'a2' }),
    purchase({ transactionId: 'c', description: 'Mercado', tagId: 'food' }),
    purchase({ transactionId: 'd', description: 'Mercado', excluded: true }),
  ]
  const find = (filter: { text?: string; accountId?: string; tagId?: string }) =>
    filterTransactions(transactions, { tags: allTags([]), budgets: NO_BUDGETS }, { ...NO_FILTER, ...filter })
      .map((transaction) => transaction.transactionId)
      .join('')
  assert.equal(find({}), 'abcd')
  assert.equal(find({ text: ' FARMACIA ' }), 'ab')
  assert.equal(find({ text: 'saude' }), 'a')
  assert.equal(find({ text: 'farmacia', accountId: 'a2' }), 'b')
  assert.equal(find({ tagId: 'food', accountId: 'a1' }), 'c')
  assert.equal(find({ tagId: NO_TAG }), 'b')
  assert.equal(find({ tagId: NO_TAG, text: 'mercado' }), '')
})
