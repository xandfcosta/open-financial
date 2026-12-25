import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Budgets, monthBudget, NO_BUDGETS } from './budgets.ts'
import { latestTransactions, monthHistory, netWorth, spentByDay, spentByTag } from './month-summary.ts'
import type { Account, Transaction } from './projection.ts'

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
const december = [
  move('2026-12-05', 500000),
  move('2026-12-05', -10010, { tagId: 'food' }),
  move('2026-12-05', -5, { tagId: 'leisure' }),
  move('2026-12-09', -20000, { tagId: 'food' }),
  move('2026-12-09', -90000, { tagId: 'investment' }),
  move('2026-12-10', -40000),
  move('2026-12-11', -70000, { tagId: 'food', excluded: true }),
  move('2026-12-12', -3000, { currency: 'USD', tagId: 'food' }),
]
const account = (kind: 'bank' | 'credit', currency: string, cents?: number): Account => ({
  accountId: kind + currency + cents,
  connectionId: 'c1',
  institution: 'Banco',
  name: 'Conta',
  kind,
  currency,
  ...(cents === undefined ? {} : { balance: { day: '2026-12-10', cents } }),
})
const sum = (values: Iterable<number>) => [...values].reduce((total, cents) => total + cents, 0)

test('gastos por dia e por tag somam o mesmo que o orçamento do mês', () => {
  const byDay = spentByDay(NO_BUDGETS, december)
  const byTag = spentByTag(NO_BUDGETS, december)
  assert.deepEqual(
    [...byDay],
    [
      ['2026-12-05', 10015],
      ['2026-12-09', 20000],
      ['2026-12-10', 40000],
    ],
  )
  assert.deepEqual(byTag, [
    { tagId: 'food', cents: 30010 },
    { tagId: 'leisure', cents: 5 },
    { tagId: undefined, cents: 40000 },
  ])
  const { spent } = monthBudget(NO_BUDGETS, december, '2026-12')
  assert.equal(sum(byDay.values()), spent)
  assert.equal(sum(byTag.map(({ cents }) => cents)), spent)
})

test('a tag que passa a guardar sai dos gastos', () => {
  const budgets: Budgets = { plans: {}, tagBudgets: { food: { '2026-12': 'goals' } } }
  assert.deepEqual(
    spentByTag(budgets, december).map(({ tagId }) => tagId),
    ['leisure', undefined],
  )
})

test('o histórico começa no primeiro mês com transação e mantém o mês vazio do meio', () => {
  const transactions = [...december, move('2026-10-20', -100, { tagId: 'food' }), move('2027-01-05', -900)]
  const months = monthHistory(NO_BUDGETS, transactions, { month: '2026-12', count: 12 })
  assert.deepEqual(
    months.map(({ month, spent }) => [month, spent]),
    [
      ['2026-10', 100],
      ['2026-11', 0],
      ['2026-12', 70015],
    ],
  )
  assert.deepEqual(months[2], { month: '2026-12', income: 500000, spent: 70015, saved: 90000, left: 339985 })
  assert.equal(monthHistory(NO_BUDGETS, transactions, { month: '2026-12', count: 2 }).length, 2)
  assert.deepEqual(monthHistory(NO_BUDGETS, [], { month: '2026-12', count: 12 }), [])
})

test('o patrimônio desconta os cartões e não mistura moedas', () => {
  assert.deepEqual(
    netWorth([
      account('bank', 'BRL', 10000),
      account('credit', 'BRL', -2501),
      account('bank', 'USD', 700),
      account('bank', 'BRL'),
    ]),
    [
      { currency: 'BRL', bank: 10000, credit: -2501, invested: 0, total: 7499 },
      { currency: 'USD', bank: 700, credit: 0, invested: 0, total: 700 },
    ],
  )
})

test('os investimentos entram no patrimônio, até de quem só tem investimentos', () => {
  const investment = (currency: string, cents: number) => ({
    investmentId: currency + cents,
    name: 'CDB Inventado',
    kind: 'fixed_income' as const,
    currency,
    cents,
    invested: null,
    dueDay: null,
  })
  assert.deepEqual(netWorth([account('bank', 'BRL', 10000)], [investment('BRL', 500), investment('USD', 7)]), [
    { currency: 'BRL', bank: 10000, credit: 0, invested: 500, total: 10500 },
    { currency: 'USD', bank: 0, credit: 0, invested: 7, total: 7 },
  ])
})

test('a parcela futura só entra nas últimas quando o dia dela chega', () => {
  const transactions = [move('2027-01-10', -1), move('2026-12-24', -2), move('2026-12-23', -3), move('2026-12-22', -4)]
  const days = (today: string) => latestTransactions(transactions, { today, count: 2 }).map(({ day }) => day)
  assert.deepEqual(days('2026-12-24'), ['2026-12-24', '2026-12-23'])
  assert.deepEqual(days('2027-01-10'), ['2027-01-10', '2026-12-24'])
})
