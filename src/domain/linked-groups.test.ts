import assert from 'node:assert/strict'
import { test } from 'node:test'
import { codeOf } from './citations.ts'
import { groupTotals, linkedGroups } from './linked-groups.ts'
import type { Transaction } from './projection.ts'

const make = (id: string, day: string, cents: number, extra: Partial<Transaction> = {}): Transaction => ({
  transactionId: 'a1:' + id,
  accountId: 'a1',
  day,
  cents,
  currency: 'BRL',
  description: id,
  pending: false,
  removed: false,
  ...extra,
})
const citing = (...cited: Transaction[]) => ({ note: cited.map((each) => 'ver #' + codeOf(each)).join(' e ') })
const groupOf = (transaction: Transaction, all: Transaction[]) =>
  linkedGroups(all)
    .get(transaction.transactionId)
    ?.transactions.map(({ description }) => description)

const withdrawal = make('resgate', '2026-12-12', 240_000)
const shelf = make('estante', '2026-12-14', -168_000, citing(withdrawal))
const assembly = make('montagem', '2026-12-15', -25_000, citing(withdrawal))
const freight = make('frete', '2027-01-03', -12_000, citing(shelf))
const market = make('mercado', '2026-12-17', -18_430, { note: 'pedido #1' })
const all = [market, freight, assembly, shelf, withdrawal]

test('de qualquer uma se chega ao grupo inteiro, por ordem de dia e em qualquer mês', () => {
  const expected = ['resgate', 'estante', 'montagem', 'frete']
  for (const transaction of [withdrawal, shelf, assembly, freight]) {
    assert.deepEqual(groupOf(transaction, all), expected)
    assert.deepEqual(groupOf(transaction, [...all].reverse()), expected)
  }
})

test('sem ligação não há grupo, e grupos sem nada em comum não se juntam', () => {
  const other = make('outra', '2026-12-01', -100, citing(market))
  const found = [...all, other]
  assert.equal(groupOf(market, all), undefined)
  assert.deepEqual(groupOf(other, found), ['outra', 'mercado'])
  assert.equal(groupOf(shelf, found)?.length, 4)
  assert.equal(linkedGroups([]).size, 0)
})

test('citações em círculo ou repetidas não travam nem repetem ninguém', () => {
  const first = make('um', '2026-12-01', -100)
  const second = make('dois', '2026-12-02', -200, citing(first, first))
  const third = make('tres', '2026-12-03', -300, citing(second))
  const circle = [{ ...first, ...citing(third) }, second, third]
  assert.deepEqual(groupOf(first, circle), ['um', 'dois', 'tres'])
})

test('a que saiu da conta ainda junta quem a cita, mas não conta nem forma grupo com uma só', () => {
  const gone = { ...withdrawal, removed: true }
  assert.equal(linkedGroups([gone, assembly]).size, 0)
  const group = linkedGroups([gone, assembly, shelf]).get(shelf.transactionId)
  assert.ok(group)
  assert.deepEqual(
    group.gone.map(({ description }) => description),
    ['resgate'],
  )
  assert.deepEqual(groupTotals(group), [{ currency: 'BRL', received: 0, paid: 193_000 }])
  // A removida não liga ninguém pela descrição dela.
  assert.equal(linkedGroups([withdrawal, { ...shelf, removed: true }]).size, 0)
})

test('a conta usa o valor do banco, mesmo fora do mês ou contando em parte, e separa as moedas', () => {
  const dollars = make('hotel', '2026-12-20', -5_000, { currency: 'USD', ...citing(withdrawal) })
  const found = [{ ...withdrawal, excluded: true }, { ...shelf, partialCents: -1_000 }, assembly, freight, dollars]
  const group = linkedGroups(found).get(dollars.transactionId)
  assert.ok(group)
  assert.deepEqual(groupTotals(group), [
    { currency: 'BRL', received: 240_000, paid: 205_000 },
    { currency: 'USD', received: 0, paid: 5_000 },
  ])
})
