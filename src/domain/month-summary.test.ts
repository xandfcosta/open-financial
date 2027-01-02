import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyToBudgets, type Budgets, monthBudget, NO_BUDGETS } from './budgets.ts'
import { transactionsIn } from './edits.ts'
import {
  carryInto,
  incomeByTag,
  latestTransactions,
  monthHistory,
  netWorth,
  spentByDay,
  spentByTag,
} from './month-summary.ts'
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

test('as receitas por tag somam o que entrou no mês, sem o que não conta nem outra moeda', () => {
  const month = [
    ...december,
    move('2026-12-06', 700, { tagId: 'food' }),
    move('2026-12-07', 90000, { tagId: 'food', partialCents: 300 }),
    move('2026-12-07', 80000, { excluded: true }),
    move('2026-12-08', 60000, { currency: 'USD' }),
  ]
  const byTag = incomeByTag(month)
  assert.deepEqual(byTag, [
    { tagId: 'food', cents: 1000 },
    { tagId: undefined, cents: 500000 },
  ])
  assert.equal(sum(byTag.map(({ cents }) => cents)), monthBudget(NO_BUDGETS, month, '2026-12').income)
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
  const today = '2026-12-27'
  const months = monthHistory(NO_BUDGETS, transactions, [], { month: '2026-12', count: 12, today })
  assert.deepEqual(
    months.map(({ month, spent }) => [month, spent]),
    [
      ['2026-10', 100],
      ['2026-11', 0],
      ['2026-12', 70015],
    ],
  )
  assert.equal(months[0].carry, undefined)
  assert.deepEqual(months[2], {
    month: '2026-12',
    income: 500000,
    spent: 70015,
    saved: 90000,
    hidden: 0,
    left: 339985,
    carry: { from: '2026-11', cents: -100 },
  })
  assert.equal(monthHistory(NO_BUDGETS, transactions, [], { month: '2026-12', count: 2, today }).length, 2)
  assert.deepEqual(monthHistory(NO_BUDGETS, [], [], { month: '2026-12', count: 12, today }), [])
})

test('a sobra é a soma do que restou em cada mês anterior, desde o primeiro', () => {
  const transactions = [
    ...december,
    move('2026-10-20', -100, { tagId: 'food' }),
    move('2026-11-30', 700, { referenceMonth: '2026-12' }),
    move('2027-01-05', -900),
  ]
  const leftOf = (month: string) => monthBudget(NO_BUDGETS, transactionsIn(transactions, month), month).left
  const all = ['2026-10', '2026-11', '2026-12'].map(leftOf)
  assert.deepEqual(carryInto(NO_BUDGETS, transactions, [], { month: '2027-01', today: '2027-01-20' }), {
    from: '2026-12',
    cents: sum(all),
  })
  assert.equal(carryInto(NO_BUDGETS, transactions, [], { month: '2026-11', today: '2027-01-20' })?.cents, -100)
  assert.equal(carryInto(NO_BUDGETS, transactions, [], { month: '2026-10', today: '2027-01-20' }), undefined)
  assert.equal(carryInto(NO_BUDGETS, [], [], { month: '2027-01', today: '2027-01-20' }), undefined)
})

test('a escondida muda o que sobra e passa adiante, e a que não conta, não', () => {
  const transactions = [
    move('2026-11-10', 5000),
    move('2026-11-11', -700, { excluded: true, hidden: true }),
    move('2026-11-12', -90, { excluded: true }),
  ]
  const at = { month: '2026-12', today: '2026-12-27' }
  assert.equal(carryInto(NO_BUDGETS, transactions, [], at)?.cents, 4300)
  const [november] = monthHistory(NO_BUDGETS, transactions, [], { ...at, count: 2 })
  assert.deepEqual([november?.income, november?.spent, november?.hidden, november?.left], [5000, 0, -700, 4300])
})

test('a sobra entra na virada do mês, aberta até o dia 5, e a falta também passa adiante', () => {
  const transactions = [move('2026-11-10', -5000), move('2026-12-10', 2000)]
  const into = (month: string, today: string) => carryInto(NO_BUDGETS, transactions, [], { month, today })
  assert.deepEqual(into('2027-01', '2027-01-01'), { from: '2026-12', cents: -3000, isOpen: true })
  assert.deepEqual(into('2027-01', '2027-01-04'), { from: '2026-12', cents: -3000, isOpen: true })
  assert.deepEqual(into('2027-01', '2027-01-05'), { from: '2026-12', cents: -3000 })
  // Enquanto dezembro não fecha, o que já fechou continua valendo nele.
  assert.deepEqual(into('2026-12', '2027-01-04'), { from: '2026-11', cents: -5000 })
  // Meses sem abrir o app se acertam sozinhos, mesmo os vazios.
  assert.deepEqual(into('2027-04', '2027-04-05'), { from: '2027-03', cents: -3000 })
})

test('a sobra parte do mês que o dono escolheu, e do zero se nenhuma conta diz o saldo', () => {
  const transactions = [move('2026-07-10', -5000), move('2026-08-10', 2000), move('2026-09-10', -500)]
  const budgets = applyToBudgets(NO_BUDGETS, { type: 'CarryStartSet', month: '2026-08' })
  const into = (month: string) => carryInto(budgets, transactions, [], { month, today: '2026-12-27' })
  assert.equal(into('2026-07'), undefined)
  assert.equal(into('2026-08'), undefined)
  assert.equal(into('2026-09')?.cents, 2000)
  assert.equal(into('2026-10')?.cents, 1500)
})

test('a transação que chega depois do fechamento corrige a sobra, em qualquer ordem', () => {
  const late = move('2026-11-29', -300)
  const known = [move('2026-11-10', 1000)]
  const cents = (transactions: Transaction[]) =>
    carryInto(NO_BUDGETS, transactions, [], { month: '2026-12', today: '2026-12-27' })?.cents
  assert.equal(cents(known), 1000)
  assert.equal(cents([...known, late]), 700)
  assert.equal(cents([late, ...known]), 700)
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
