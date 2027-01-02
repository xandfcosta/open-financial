import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Budgets, budgetsOf, isSaved, monthBudget, NO_BUDGETS } from './budgets.ts'
import { ownerChanges } from './changes.ts'
import { parseEventFile, writeEventFile } from './event-file.ts'
import type { Fact, LedgerEvent } from './events.ts'
import { countedCents, setCountedAmount } from './month-count.ts'
import { incomeByTag, spentByDay, spentByTag } from './month-summary.ts'
import { carryChoices } from './owner-choices.ts'
import { project, type Transaction } from './projection.ts'
import { partsOf, splitOf, splitTransaction } from './split.ts'
import { allTags, setTag } from './tags.ts'
import { filterTransactions, matchesPart, NO_FILTER, NO_TAG, type TransactionFilter } from './transaction-filter.ts'

const tags = allTags([])
const details = {
  transactionId: 't1',
  accountId: 'a1',
  day: '2026-12-10',
  cents: -20000,
  currency: 'BRL',
  description: 'Mercado',
  pending: false,
}
const market: Transaction = { ...details, removed: false, tagId: 'food' }
const gift = { tagId: 'leisure', cents: 5000 }
const divided: Transaction = { ...market, split: [gift] }
const split = (parts: { tagId: string; cents: number }[]): Fact => ({
  type: 'TransactionSplit',
  transactionId: 't1',
  accountId: 'a1',
  parts,
})
const parts = (transaction: Transaction) => partsOf(transaction).map((part) => [part.tagId, countedCents(part)])
const inHistory = (facts: Fact[]): LedgerEvent[] =>
  facts.map((fact, i) => ({ ...fact, id: `phone:${i + 1}`, device: 'phone', clock: i + 1, version: 1 }))

test('o resto fica na tag da transação, e as partes somam o que conta, ao centavo', () => {
  assert.deepEqual(parts(market), [['food', -20000]])
  assert.deepEqual(parts(divided), [
    ['food', -15000],
    ['leisure', -5000],
  ])
  assert.deepEqual(parts({ ...divided, cents: 20000 }), [
    ['food', 15000],
    ['leisure', 5000],
  ])
})

test('quando o valor muda, quem absorve é a tag da transação', () => {
  assert.deepEqual(parts({ ...divided, cents: -21000 }), [
    ['food', -16000],
    ['leisure', -5000],
  ])
  assert.deepEqual(parts({ ...divided, partialCents: -5001 }), [
    ['food', -1],
    ['leisure', -5000],
  ])
  // Não sobra nada para ela: a divisão deixa de valer, e volta se o valor voltar.
  const reduced = { ...divided, partialCents: -5000 }
  assert.equal(splitOf(reduced), undefined)
  assert.deepEqual(parts(reduced), [['food', -5000]])
  assert.equal(setCountedAmount(reduced, null).length, 1)
})

test('só divide a que tem tag, entre tags que existem, sem repetir, e deixando algo para a dela', () => {
  assert.deepEqual(splitTransaction(tags, market, [gift]), [split([gift])])
  assert.deepEqual(splitTransaction(tags, divided, [gift]), [])
  assert.deepEqual(splitTransaction(tags, divided, []), [split([])])
  assert.deepEqual(splitTransaction(tags, market, []), [])
  assert.deepEqual(splitTransaction(tags, undefined, [gift]), [])
  assert.deepEqual(splitTransaction(tags, { ...market, tagId: undefined }, [gift]), [])
  for (const wrong of [
    [{ tagId: 'food', cents: 1 }],
    [{ tagId: 'inventada', cents: 1 }],
    [gift, gift],
    [{ tagId: 'leisure', cents: 20000 }],
    [{ tagId: 'leisure', cents: 0 }],
    [{ tagId: 'leisure', cents: -1 }],
    [{ tagId: 'leisure', cents: 1.5 }],
    [{ tagId: 'leisure', cents: Number.NaN }],
  ])
    assert.deepEqual(splitTransaction(tags, market, wrong), [], JSON.stringify(wrong))
})

test('trocar a tag mantém as outras partes, junta a que já era dela, e tirar a tag desfaz a divisão', () => {
  const tagged = (tagId: string | null): Fact => ({ type: 'TagSet', transactionId: 't1', accountId: 'a1', tagId })
  assert.deepEqual(setTag(tags, divided, 'bills'), [tagged('bills')])
  assert.deepEqual(setTag(tags, divided, 'leisure'), [tagged('leisure'), split([])])
  assert.deepEqual(setTag(tags, divided, null), [tagged(null), split([])])
})

test('cada parte cai no orçamento da tag dela, e a transação conta uma vez só', () => {
  const health = { tagId: 'health', cents: 1000 }
  const saved = { tagId: 'investment', cents: 4000 }
  // O orçamento escolhido só para ela não vale enquanto está dividida.
  const all: Transaction = { ...market, budgetId: 'knowledge', split: [gift, health, saved] }
  const month = monthBudget(NO_BUDGETS, [all], '2026-12')
  const used = month.lines.filter(({ count }) => count).map(({ id, used, count }) => [id, used, count])
  assert.deepEqual(used, [
    ['fixed', 11000, 1],
    ['fun', 5000, 1],
    ['freedom', 4000, 1],
  ])
  assert.deepEqual([month.spent, month.saved, month.left], [16000, 4000, -20000])
  assert.deepEqual(
    budgetsOf(NO_BUDGETS, all).map(({ id }) => id),
    ['fixed', 'fun', 'freedom'],
  )
  assert.equal(isSaved(NO_BUDGETS, all), false)
  assert.deepEqual(
    budgetsOf(NO_BUDGETS, { ...all, split: undefined }).map(({ id }) => id),
    ['knowledge'],
  )
  assert.deepEqual([...spentByDay(NO_BUDGETS, [all])], [['2026-12-10', 16000]])
  assert.deepEqual(spentByTag(NO_BUDGETS, [all]), [
    { tagId: 'food', cents: 10000 },
    { tagId: 'leisure', cents: 5000 },
    { tagId: 'health', cents: 1000 },
  ])
  assert.deepEqual(incomeByTag([{ ...divided, cents: 20000 }]), [
    { tagId: 'food', cents: 15000 },
    { tagId: 'leisure', cents: 5000 },
  ])
})

test('o filtro acha a dividida por qualquer parte, e a soma é só da que ele pediu', () => {
  const budgets: Budgets = NO_BUDGETS
  const all = [{ ...market, split: [gift, { tagId: 'investment', cents: 4000 }] }]
  const found = (chosen: Partial<TransactionFilter>) => {
    const filter = { ...NO_FILTER, ...chosen }
    const matching = filterTransactions(all, { tags, budgets }, filter)
    return matching
      .flatMap(partsOf)
      .filter(matchesPart(budgets, filter))
      .reduce((sum, { cents }) => sum + cents, 0)
  }
  assert.equal(found({}), -20000)
  assert.equal(found({ tagId: 'food' }), -11000)
  assert.equal(found({ tagId: 'leisure' }), -5000)
  assert.equal(found({ budgetId: 'fun' }), -5000)
  assert.equal(found({ kind: 'spent' }), -16000)
  assert.equal(found({ kind: 'saved' }), -4000)
  assert.equal(found({ kind: 'saved', tagId: 'food' }), 0)
  assert.equal(found({ text: 'lazer' }), -20000)
  assert.equal(found({ tagId: NO_TAG }), 0)
  assert.equal(found({ tagId: 'health' }), 0)
})

test('a que o banco recria leva a divisão junto com a tag, e não a põe em outra tag', () => {
  const { tagId: _, ...arrived } = { ...market, transactionId: 't2' }
  const types = (to: Transaction) => carryChoices(divided, to).map(({ type }) => type)
  assert.deepEqual(types(arrived), ['TagSet', 'TransactionSplit'])
  assert.deepEqual(types({ ...arrived, tagId: 'bills' }), [])
})

test('a divisão vai ao Drive, e o arquivo com uma parte inválida é recusado', () => {
  const events = inHistory([split([gift])])
  const read = (written: LedgerEvent[]) => {
    const { name, content } = writeEventFile({ device: 'phone', span: { after: 0, through: 1 }, events: written })
    return parseEventFile(name, content)
  }
  assert.deepEqual(read(events), { device: 'phone', span: { after: 0, through: 1 }, events })
  assert.ok('problem' in read(inHistory([split([{ tagId: 'leisure', cents: -1 }])])))
  assert.equal(ownerChanges(events).length, 1)
})

test('eventos repetidos e fora de ordem dão a mesma divisão, e a sem partes a desfaz', () => {
  const facts: Fact[] = [
    { type: 'TransactionImported', ...details },
    { type: 'TagSet', transactionId: 't1', accountId: 'a1', tagId: 'food' },
    split([{ tagId: 'leisure', cents: 1 }]),
    split([gift]),
    // O que vem do banco depois não a apaga.
    { type: 'TransactionImported', ...details, cents: -21000 },
  ]
  const after = (events: LedgerEvent[]) => project(events).transactions.get('t1')
  const events = inHistory(facts)
  assert.deepEqual(after(events)?.split, [gift])
  assert.deepEqual(after([...events].reverse().concat(events)), after(events))
  assert.equal(after(inHistory([...facts, split([])]))?.split, undefined)
})
