import assert from 'node:assert/strict'
import { test } from 'node:test'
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
  String(billsPage({ cards: [card], card, bills: [], today: '2026-12-25', ...extra }))

test('antes de ler o banco, a tela não diz que ele não informa as faturas', () => {
  assert.match(page({ isUnread: true }), /ainda não foram lidas/)
  assert.doesNotMatch(page({ isUnread: true }), /não informa|<form/)
  assert.match(page({}), /Este banco não informa/)
})
