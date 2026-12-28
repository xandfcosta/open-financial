import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CardBill } from '../../domain/card-bills.ts'
import { billsPage } from './bills.ts'

const card = {
  accountId: 'a',
  connectionId: 'i',
  institution: 'B',
  name: 'Gold',
  kind: 'credit',
  currency: 'BRL',
} as const
const page = (extra: { isUnread?: boolean }) =>
  String(billsPage({ cards: [{ card, bills: [], ...extra }], today: '2026-12-25' }))

test('com vários cartões, cada um mostra as faturas mais próximas de hoje; escolhido, mostra todas', () => {
  const bill = (month: string, status: 'open' | 'closed' | 'next'): CardBill => ({
    month,
    status,
    cents: 100,
    isFromBank: false,
  })
  const months = ['2026-11', '2026-10', '2026-09', '2026-08']
  const gold = { card, bills: [bill('2026-12', 'open'), ...months.map((month) => bill(month, 'closed'))] }
  const other = { card: { ...card, accountId: 'b', name: 'Black' }, bills: [bill('2027-01', 'open')] }
  const show = (chosen?: typeof gold) => String(billsPage({ cards: [gold, other], chosen, today: '2026-12-25' }))
  assert.match(show(), /Setembro de 2026/)
  assert.doesNotMatch(show(), /Agosto de 2026/)
  assert.match(show(), /account=b&amp;bill=2027-01/)
  assert.equal(show().match(/Ver todas as faturas/g)?.length, 1)
  assert.match(show(gold), /Agosto de 2026/)
  assert.doesNotMatch(show(gold), /account=b&amp;bill|Ver todas as faturas/)
})

test('antes de ler o banco, a tela não diz que ele não informa as faturas', () => {
  assert.match(page({ isUnread: true }), /ainda não foram lidas/)
  assert.doesNotMatch(page({ isUnread: true }), /não informa|<form/)
  assert.match(page({}), /Este banco não informa/)
})
