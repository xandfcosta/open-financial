import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Fact, LedgerEvent } from './events.ts'
import { CHOICES, carryChoices, choiceMade, hasChoices } from './owner-choices.ts'
import { project, type StoredTransaction } from './projection.ts'

const on = { transactionId: 't1', accountId: 'a1' }
/** Uma de cada. A da divisão vem com a tag, que fica com o resto. */
const MADE: Fact[] = [
  { type: 'TagSet', ...on, tagId: 'food' },
  { type: 'TransactionSplit', ...on, parts: [{ tagId: 'gifts', cents: 400 }] },
  { type: 'TransactionBudgetSet', ...on, budgetId: 'goals' },
  { type: 'TransactionHidden', ...on },
  { type: 'TransactionRenamed', ...on, name: 'Presente' },
  { type: 'ReferenceMonthSet', ...on, month: '2027-01' },
  { type: 'CountedAmountSet', ...on, cents: -1000 },
  { type: 'TransactionNoteSet', ...on, note: 'Da Maria' },
]
const imported = (transactionId: string): Fact => ({
  type: 'TransactionImported',
  transactionId,
  accountId: 'a1',
  day: '2026-12-10',
  cents: -1500,
  currency: 'BRL',
  description: 'Livraria',
  pending: false,
})
const after = (facts: Fact[]) =>
  project(
    facts.map(
      (fact, index): LedgerEvent => ({ ...fact, id: 'phone:' + index, device: 'phone', clock: index + 1, version: 1 }),
    ),
  ).transactions
const get = (facts: Fact[], transactionId: string) => after(facts).get(transactionId) as StoredTransaction
const chosenIn = (transaction: StoredTransaction) => CHOICES.map((choice) => [choice, transaction[choice]])

test('toda escolha do dono passa para a transação que fica no lugar', () => {
  const before = [imported('t1'), ...MADE, imported('t2')]
  const old = get(before, 't1')
  // Uma escolha nova precisa entrar em `MADE`, ou este teste não a provaria.
  assert.deepEqual(new Set(MADE.flatMap((fact) => Object.keys(choiceMade(fact) ?? {}))), new Set(CHOICES))
  for (const [choice, value] of chosenIn(old)) assert.notEqual(value, undefined, String(choice))
  const facts = carryChoices(old, get(before, 't2'))
  assert.deepEqual(chosenIn(get([...before, ...facts], 't2')), chosenIn(old))
})

test('a escolha já feita na que fica não é trocada, e passar de novo não muda nada', () => {
  const before = [imported('t1'), ...MADE, imported('t2')]
  const old = get(before, 't1')
  const done = get([...before, ...carryChoices(old, get(before, 't2'))], 't2')
  assert.deepEqual(carryChoices(old, done), [])
  const own: StoredTransaction = {
    ...get(before, 't2'),
    ...{ tagId: 'fun', budgetId: 'fun', excluded: false, name: 'Livro', referenceMonth: '2026-11' },
    ...{ partialCents: -1, note: 'Minha' },
  }
  assert.deepEqual(carryChoices(old, own), [])
})

test('cada escolha sozinha já conta como mudança do dono, e o que vem do banco, não', () => {
  assert.equal(hasChoices(get([imported('t1')], 't1')), false)
  const fromBank: Fact = { type: 'TransactionBillRecorded', ...on, month: '2027-01' }
  assert.equal(choiceMade(fromBank), undefined)
  assert.equal(hasChoices(get([imported('t1'), fromBank], 't1')), false)
  for (const fact of MADE) assert.equal(hasChoices(get([imported('t1'), fact], 't1')), true, fact.type)
  const counted: Fact = { type: 'MonthCountSet', ...on, counts: true }
  assert.equal(hasChoices(get([imported('t1'), counted], 't1')), true)
})
