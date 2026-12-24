import assert from 'node:assert/strict'
import { test } from 'node:test'
import { latestTransactions } from './month-summary.ts'
import type { Transaction } from './projection.ts'

const move = (day: string, cents: number, more: Partial<Transaction> = {}): Transaction => ({
  transactionId: day + cents,
  accountId: 'a1',
  day,
  cents,
  currency: 'BRL',
  description: 'Compra',
  pending: false,
  removed: false,
  ...more,
})

test('a parcela futura só entra nas últimas quando o dia dela chega', () => {
  const transactions = [move('2027-01-10', -1), move('2026-12-24', -2), move('2026-12-23', -3), move('2026-12-22', -4)]
  const days = (today: string) => latestTransactions(transactions, { today, count: 2 }).map(({ day }) => day)
  assert.deepEqual(days('2026-12-24'), ['2026-12-24', '2026-12-23'])
  assert.deepEqual(days('2027-01-10'), ['2027-01-10', '2026-12-24'])
})
