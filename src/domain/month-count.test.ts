import assert from 'node:assert/strict'
import { test } from 'node:test'
import { monthBudget, NO_BUDGETS } from './budgets.ts'
import { setNote } from './edits.ts'
import { parseEventFile, writeEventFile } from './event-file.ts'
import type { Fact, LedgerEvent } from './events.ts'
import { carriedCents, countedCents, monthTotals, needsTag, setCountedAmount, setMonthChoice } from './month-count.ts'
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
  assert.deepEqual(setMonthChoice(purchase(), 'ignore'), [counted(false)])
  assert.deepEqual(setMonthChoice(purchase({ excluded: true }), 'count'), [counted(true)])
  assert.deepEqual(setMonthChoice(purchase(), 'count'), [counted(true)])
  assert.deepEqual(setMonthChoice(purchase({ excluded: false }), 'count'), [])
  assert.deepEqual(setMonthChoice(purchase({ excluded: true }), 'ignore'), [])
  assert.deepEqual(setMonthChoice(undefined, 'ignore'), [])
})

const hide: Fact = { type: 'TransactionHidden', transactionId: 't1', accountId: 'a1' }
test('só esconder troca com as outras duas escolhas, e vale a última', () => {
  const hidden = purchase({ excluded: true, hidden: true })
  assert.deepEqual(setMonthChoice(purchase(), 'hide'), [hide])
  assert.deepEqual(setMonthChoice(purchase({ excluded: true }), 'hide'), [hide])
  assert.deepEqual(setMonthChoice(hidden, 'hide'), [])
  assert.deepEqual(setMonthChoice(hidden, 'ignore'), [counted(false)])
  assert.deepEqual(setMonthChoice(hidden, 'count'), [counted(true)])
  const stateAfter = (...facts: Fact[]) => {
    const events = inOrder([imported, ...facts])
    const { excluded, hidden } = project([...events, ...events].reverse()).transactions.get('t1') ?? {}
    return [excluded, hidden]
  }
  assert.deepEqual(stateAfter(counted(false), hide), [true, true])
  assert.deepEqual(stateAfter(hide, counted(false)), [true, false])
  assert.deepEqual(stateAfter(hide, counted(true)), [false, false])
})

test('a escondida pesa inteira no que sobra, e em mais nada do mês', () => {
  const hidden = purchase({ excluded: true, hidden: true, partialCents: -400, tagId: 'food' })
  assert.deepEqual(
    [hidden, purchase({ excluded: true }), purchase({ partialCents: -400 })].map(carriedCents),
    [-1000, 0, -400],
  )
  const income = purchase({ transactionId: 't2', cents: 5000 })
  const refund = purchase({ transactionId: 't3', cents: 300, excluded: true, hidden: true })
  const dollars = purchase({ transactionId: 't4', currency: 'USD', excluded: true, hidden: true })
  const month = monthBudget(NO_BUDGETS, [income, hidden, refund, dollars], '2026-12')
  const { base, income: received, spent, saved, hidden: hiddenTotal, left } = month
  assert.deepEqual([base, received, spent, saved, hiddenTotal, left], [5000, 5000, 0, 0, -700, 4300])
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

const partial = (cents: number | null): Fact => ({
  type: 'CountedAmountSet',
  transactionId: 't1',
  accountId: 'a1',
  cents,
})
test('o dono escolhe quanto da transação conta, com o sinal dela', () => {
  assert.deepEqual(setCountedAmount(purchase(), 400), [partial(-400)])
  assert.deepEqual(setCountedAmount(purchase({ cents: 1000 }), 400), [partial(400)])
  assert.deepEqual(setCountedAmount(purchase({ partialCents: -400 }), 400), [])
  assert.deepEqual(setCountedAmount(purchase({ partialCents: -400 }), null), [partial(null)])
  assert.deepEqual(setCountedAmount(purchase({ partialCents: -400 }), 1000), [partial(null)])
  for (const wrong of [0, -5, 1001, 1.5, Number.NaN]) assert.deepEqual(setCountedAmount(purchase(), wrong), [])
  assert.deepEqual(setCountedAmount(undefined, 1), [])
})

test('só a parte escolhida entra nas somas, e o valor do banco não muda', () => {
  const transactions = [purchase({ partialCents: -400 }), purchase({ cents: 5000, partialCents: 2000 })]
  assert.deepEqual(monthTotals(transactions), [{ currency: 'BRL', in: 2000, out: 400 }])
  const { income, spent, left } = monthBudget(NO_BUDGETS, transactions, '2026-12')
  assert.deepEqual({ income, spent, left }, { income: 2000, spent: 400, left: 1600 })
})

test('a parte escolhida sobrevive ao banco, menos se não couber no valor novo', () => {
  const after = (cents: number) =>
    project(inOrder([imported, partial(-400), { ...imported, cents }])).transactions.get('t1') ?? purchase()
  assert.equal(countedCents(after(-900)), -400)
  assert.equal(countedCents(after(-300)), -300)
  assert.equal(countedCents(after(900)), 900)
})

test('a descrição do dono é guardada sem espaços sobrando, e em branco se apaga', () => {
  const noted = (note: string | null): Fact => ({
    type: 'TransactionNoteSet',
    transactionId: 't1',
    accountId: 'a1',
    note,
  })
  assert.deepEqual(setNote(purchase(), ' Metade em dinheiro '), [noted('Metade em dinheiro')])
  assert.deepEqual(setNote(purchase({ note: 'a' }), 'a'), [])
  assert.deepEqual(setNote(purchase({ note: 'a' }), ' '), [noted(null)])
  assert.deepEqual(setNote(purchase(), ''), [])
  const found = filterTransactions(
    [purchase({ note: 'Metade em dinheiro' })],
    { tags: [], budgets: NO_BUDGETS },
    { ...NO_FILTER, text: 'dinheiro' },
  )
  assert.equal(found.length, 1)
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
    filterTransactions(
      transactions,
      { tags: allTags([]), budgets: NO_BUDGETS },
      { ...NO_FILTER, showOutside: true, ...filter },
    )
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
