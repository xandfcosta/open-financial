import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Fact, LedgerEvent } from './events.ts'
import { project, type Transaction } from './projection.ts'
import { allTags, createTag, isTagColor, setTag, TAG_NAME_LIMIT } from './tags.ts'

const details = {
  transactionId: 't1',
  accountId: 'a1',
  day: '2026-12-01',
  cents: -1000,
  currency: 'BRL',
  description: 'Padaria',
  pending: true,
}
const transaction: Transaction = { ...details, removed: false }
const inOrder = (facts: Fact[], device = 'phone', start = 1): LedgerEvent[] =>
  facts.map((fact, i) => ({ ...fact, id: `${device}:${start + i}`, device, clock: start + i, version: 1 }))
const imported: Fact = { type: 'TransactionImported', ...details }
const tagged = (tagId: string | null): Fact => ({ type: 'TagSet', transactionId: 't1', accountId: 'a1', tagId })
const tagAfter = (events: LedgerEvent[]) => project(events).transactions.get('t1')?.tagId

test('as oito tags iniciais já existem, em ordem alfabética', () => {
  assert.deepEqual(
    allTags([]).map((tag) => tag.name),
    ['Alimentação', 'Contas', 'Educação', 'Investimento', 'Lazer', 'Saúde', 'Transporte', 'Vestuário'],
  )
})

test('criar tag limpa o nome e recusa vazio, longo ou repetido', () => {
  const created = createTag(allTags([]), '  Viagem   de férias ', 'teal')
  assert.deepEqual(created, [
    { type: 'TagCreated', tagId: 'custom:viagem de férias', name: 'Viagem de férias' },
    { type: 'TagColorSet', tagId: 'custom:viagem de férias', color: 'teal' },
  ])
  for (const name of ['', '   ', 'x'.repeat(TAG_NAME_LIMIT + 1), 'lazer', ' SAÚDE '])
    assert.deepEqual(createTag(allTags([]), name, 'sky'), [], name)
})

test('a mesma tag criada em dois aparelhos sem conversar vira uma só', () => {
  const events = ['Viagem', 'viagem'].flatMap((name, i) => inOrder(createTag(allTags([]), name, 'sky'), 'device' + i))
  assert.deepEqual(project(events).tags, [{ tagId: 'custom:viagem', name: 'Viagem', color: 'sky' }])
  assert.deepEqual(project(events.reverse()).tags, [{ tagId: 'custom:viagem', name: 'Viagem', color: 'sky' }])
})

test('só vira evento a escolha que muda algo e que existe', () => {
  const tags = allTags([])
  assert.deepEqual(setTag(tags, transaction, 'food'), [tagged('food')])
  assert.deepEqual(setTag(tags, { ...transaction, tagId: 'food' }, null), [tagged(null)])
  assert.deepEqual(setTag(tags, { ...transaction, tagId: 'food' }, 'food'), [])
  assert.deepEqual(setTag(tags, transaction, null), [])
  assert.deepEqual(setTag(tags, transaction, 'inventada'), [])
  assert.deepEqual(setTag(tags, undefined, 'food'), [])
})

test('o que vem do banco depois não apaga a tag', () => {
  const facts: Fact[] = [
    imported,
    tagged('food'),
    { ...imported, pending: false, description: 'Padaria Central' },
    { type: 'TransactionRemoved', transactionId: 't1', accountId: 'a1' },
    imported,
  ]
  assert.equal(tagAfter(inOrder(facts)), 'food')
  // Outro aparelho leu a mesma compra do banco mais tarde.
  assert.equal(tagAfter([...inOrder([imported], 'desktop', 50), ...inOrder([imported, tagged('food')])]), 'food')
})

test('entre dois aparelhos vale a última escolha, em qualquer ordem de chegada', () => {
  const events = [...inOrder([imported, tagged('food')], 'phone'), ...inOrder([tagged('health')], 'desktop', 3)]
  assert.equal(tagAfter(events), 'health')
  assert.equal(tagAfter(events.reverse()), 'health')
  assert.equal(tagAfter([...events, ...inOrder([tagged(null)], 'phone', 4)]), undefined)
})

test('tag de antes de existir cor ganha uma, sempre a mesma', () => {
  const [old] = project(inOrder([{ type: 'TagCreated', tagId: 'custom:pet', name: 'Pet' }])).tags
  assert.deepEqual(old, { tagId: 'custom:pet', name: 'Pet' })
  const colorNow = () =>
    allTags([{ tagId: 'custom:pet', name: 'Pet' }]).find((tag) => tag.tagId === 'custom:pet')?.color
  assert.ok(isTagColor(colorNow()))
  assert.equal(colorNow(), colorNow())
})

test('cor que esta versão não conhece não quebra a tag', () => {
  const [tag] = allTags([{ tagId: 'custom:a', name: ' A', color: 'infravermelho' }])
  assert.ok(isTagColor(tag?.color))
})
