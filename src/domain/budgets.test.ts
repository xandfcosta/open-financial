import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  type Budgets,
  budgetOf,
  budgetOfTag,
  DEFAULT_PLAN,
  isShares,
  limitsOf,
  type MonthPlan,
  monthBudget,
  NO_BUDGETS,
  planOf,
  setPlan,
  setTagBudget,
  setTransactionBudget,
  stateOf,
  withBudget,
} from './budgets.ts'
import { ownerChanges } from './changes.ts'
import { parseEventFile, writeEventFile } from './event-file.ts'
import type { Fact, LedgerEvent } from './events.ts'
import { project, type Transaction } from './projection.ts'
import { createTag } from './tags.ts'

const at = (clock: number, fact: Fact, device = 'a'): LedgerEvent => ({
  ...fact,
  id: `${device}:${clock}`,
  device,
  clock,
  version: 1,
})
const budgetsFrom = (facts: Fact[]) => project(facts.map((fact, i) => at(i + 1, fact))).budgets
const plan = (fixed: number, fun: number, base: number | null = null): MonthPlan => ({
  base,
  shares: { fixed, comfort: 0, fun, goals: 0, knowledge: 0, freedom: 0 },
})
const purchase = (extra: Partial<Transaction>): Transaction => ({
  transactionId: 't',
  accountId: 'c',
  day: '2026-12-10',
  cents: -1000,
  currency: 'BRL',
  description: 'Compra',
  pending: false,
  removed: false,
  ...extra,
})
const change = (budgets: Budgets, month: string, next: MonthPlan) =>
  setPlan(budgets, { month, currentMonth: '2026-12', plan: next })

test('a divisão inicial soma 100%', () => {
  assert.ok(isShares(DEFAULT_PLAN.shares))
  assert.deepEqual(Object.values(DEFAULT_PLAN.shares), [3000, 1500, 1000, 1500, 500, 2500])
})

test('só vale a divisão que soma 100%, com fatias inteiras e base positiva', () => {
  assert.equal(change(NO_BUDGETS, '2026-12', plan(9000, 1000)).length, 1)
  for (const wrong of [plan(9000, 999), plan(11000, -1000), plan(9999.5, 0.5), plan(9000, 1000, 0)])
    assert.deepEqual(change(NO_BUDGETS, '2026-12', wrong), [])
  assert.deepEqual(change(NO_BUDGETS, '2026-12', DEFAULT_PLAN), [])
  assert.deepEqual(change(NO_BUDGETS, '2027-01', plan(9000, 1000)), [])
})

test('mudar o mês atual vale para os próximos, e não para os anteriores', () => {
  const budgets = budgetsFrom(change(NO_BUDGETS, '2026-12', plan(9000, 1000, 500_000)))
  assert.deepEqual(planOf(budgets, '2026-11'), DEFAULT_PLAN)
  assert.deepEqual(planOf(budgets, '2027-03'), plan(9000, 1000, 500_000))
})

test('mudar um mês passado não altera nenhum dos que já começaram', () => {
  const first = change(NO_BUDGETS, '2026-09', plan(9000, 1000))
  const before = budgetsFrom(first)
  const after = budgetsFrom([...first, ...change(before, '2026-10', plan(5000, 5000))])
  assert.deepEqual(planOf(after, '2026-10'), plan(5000, 5000))
  for (const month of ['2026-08', '2026-09', '2026-11', '2026-12', '2027-01'])
    assert.deepEqual(planOf(after, month), planOf(before, month), month)
})

test('a divisão em centavos não perde nem cria dinheiro', () => {
  const { shares } = DEFAULT_PLAN
  for (const base of [0, 1, 7, 99, 100_001, 123_457, 987_654_321]) {
    const total = Object.values(limitsOf(base, shares)).reduce((sum, cents) => sum + cents, 0)
    assert.equal(total, base)
  }
  assert.deepEqual(Object.values(limitsOf(1000, shares)), [300, 150, 100, 150, 50, 250])
})

test('trocar o orçamento da tag vale do mês em diante', () => {
  const budgets = budgetsFrom(setTagBudget(NO_BUDGETS, { tagId: 'food', budgetId: 'comfort', month: '2026-12' }))
  assert.equal(budgetOfTag(budgets, 'food', '2026-11')?.id, 'fixed')
  assert.equal(budgetOfTag(budgets, 'food', '2027-02')?.id, 'comfort')
  assert.deepEqual(setTagBudget(budgets, { tagId: 'food', budgetId: 'comfort', month: '2027-01' }), [])
  assert.deepEqual(setTagBudget(budgets, { tagId: 'food', budgetId: 'outro', month: '2027-01' }), [])
})

test('a tag criada pelo dono vale também para compras de antes dela', () => {
  assert.equal(budgetOfTag(NO_BUDGETS, 'custom:casa', '2026-12'), undefined)
  const budgets = budgetsFrom(setTagBudget(NO_BUDGETS, { tagId: 'custom:casa', budgetId: 'fun', month: '2026-12' }))
  assert.equal(budgetOfTag(budgets, 'custom:casa', '2026-08')?.id, 'fun')
})

test('o orçamento de uma transação não muda o da tag, e a tag pode faltar', () => {
  assert.equal(budgetOf(NO_BUDGETS, purchase({ tagId: 'food' }))?.id, 'fixed')
  assert.equal(budgetOf(NO_BUDGETS, purchase({ tagId: 'food', budgetId: 'goals' }))?.id, 'goals')
  assert.equal(budgetOf(NO_BUDGETS, purchase({ budgetId: 'goals' }))?.id, 'goals')
  assert.equal(budgetOf(NO_BUDGETS, purchase({})), undefined)
  assert.deepEqual(setTransactionBudget(purchase({}), null), [])
  assert.deepEqual(setTransactionBudget(purchase({}), 'outro'), [])
  assert.equal(setTransactionBudget(purchase({ budgetId: 'fun' }), null).length, 1)
})

test('o mês separa gasto, guardado e fora dos orçamentos', () => {
  const month = monthBudget(
    NO_BUDGETS,
    [
      purchase({ cents: 100_000 }),
      purchase({ tagId: 'food' }),
      purchase({ tagId: 'investment', cents: -20_000 }),
      purchase({ cents: -500 }),
      purchase({ tagId: 'custom:casa', cents: -700 }),
      purchase({ tagId: 'food', cents: -9000, excluded: true }),
      purchase({ tagId: 'food', currency: 'USD' }),
    ],
    '2026-12',
  )
  const { income, spent, saved, left, untagged, unassigned, foreign, base } = month
  assert.deepEqual(
    { income, spent, saved, left, untagged, unassigned, foreign, base },
    {
      income: 100_000,
      spent: 2200,
      saved: 20_000,
      left: 77_800,
      untagged: { count: 1, cents: 500 },
      unassigned: { count: 1, cents: 700 },
      foreign: 1,
      base: 100_000,
    },
  )
  assert.deepEqual(
    month.lines.map(({ used, limit }) => [used, limit]),
    [
      [1000, 30_000],
      [0, 15_000],
      [0, 10_000],
      [0, 15_000],
      [0, 5000],
      [20_000, 25_000],
    ],
  )
})

test('a sobra do mês anterior aumenta a base, mas não o que entrou nem o valor fixo', () => {
  const budgets = budgetsFrom(change(NO_BUDGETS, '2026-12', plan(5000, 5000)))
  const { base, income, left, lines } = monthBudget(budgets, [purchase({ cents: 1000 })], '2026-12', 500)
  assert.deepEqual([base, income, left, lines[0]?.limit], [1500, 1000, 1000, 750])
  const fixed = budgetsFrom(change(NO_BUDGETS, '2026-12', plan(5000, 5000, 300_000)))
  assert.equal(monthBudget(fixed, [purchase({ cents: 1000 })], '2026-12', 500).base, 300_000)
})

test('com valor fixo, o que entrou não muda os limites', () => {
  const budgets = budgetsFrom(change(NO_BUDGETS, '2026-12', plan(5000, 5000, 300_000)))
  const { base, income, lines } = monthBudget(budgets, [purchase({ cents: 1000 })], '2026-12')
  assert.deepEqual([base, income, lines[0]?.limit], [300_000, 1000, 150_000])
})

const facts: Fact[] = [
  { type: 'BudgetPlanSet', month: '2026-12', ...plan(9000, 1000) },
  { type: 'TagBudgetSet', tagId: 'food', budgetId: 'fun', month: '2026-12' },
  { type: 'BudgetPlanSet', month: '2026-12', ...plan(8000, 2000, 100) },
  { type: 'TagBudgetSet', tagId: 'food', budgetId: 'comfort', month: '2026-12' },
  { type: 'TransactionBudgetSet', transactionId: 't', accountId: 'c', budgetId: null },
]

test('eventos repetidos e fora de ordem dão o mesmo resultado', () => {
  const events = facts.map((fact, i) => at(i + 1, fact))
  const expected = project(events).budgets
  assert.deepEqual(planOf(expected, '2026-12'), plan(8000, 2000, 100))
  assert.deepEqual(project([...events, ...events].reverse()).budgets, expected)
})

test('os eventos viajam no arquivo do Drive, e uma divisão adulterada é recusada', () => {
  const file = { device: 'a', span: { after: 0, through: 5 }, events: facts.map((fact, i) => at(i + 1, fact)) }
  const { name, content } = writeEventFile(file)
  assert.deepEqual(parseEventFile(name, content), file)
  assert.ok('problem' in parseEventFile(name, content.replace('"fixed":9000', '"fixed":9001')))
})

test('a fila mostra a última divisão de cada mês, e a tag nova aparece uma vez só', () => {
  const created: Fact[] = [
    { type: 'TagCreated', tagId: 'custom:casa', name: 'Casa' },
    { type: 'TagBudgetSet', tagId: 'custom:casa', budgetId: 'fun', month: '2026-12' },
  ]
  const events = [...facts, ...created].map((fact, i) => at(i + 1, fact))
  assert.deepEqual(
    ownerChanges(events).map(({ clock }) => clock),
    [6, 5, 4, 3],
  )
})

test('a tag nova nasce num orçamento, e sem orçamento ela não é criada', () => {
  const created = createTag([], 'Casa', 'sky')
  const budgets = budgetsFrom(withBudget(created, { budgetId: 'fixed', month: '2026-12' }))
  assert.equal(budgetOfTag(budgets, 'custom:casa', '2026-12')?.id, 'fixed')
  assert.deepEqual(withBudget(created, { budgetId: '', month: '2026-12' }), [])
  assert.deepEqual(withBudget([], { budgetId: 'fixed', month: '2026-12' }), [])
})

test('o estado do orçamento: perto a partir de 80%, passou só acima do limite, e meta batida no valor exato', () => {
  const state = (used: number, limit: number, isSaving = false) =>
    stateOf({ id: 'fixed', name: 'Custos Fixos', isSaving, share: 0, count: 0, used, limit })
  assert.deepEqual([state(0, 100), state(79, 100), state(80, 100)], ['fine', 'fine', 'near'])
  assert.deepEqual([state(100, 100), state(101, 100), state(0, 0), state(1, 0)], ['near', 'over', 'fine', 'over'])
  assert.deepEqual([state(99, 100, true), state(100, 100, true), state(0, 0, true)], ['saving', 'met', 'saving'])
})
