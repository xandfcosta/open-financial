import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  filterInvestments,
  type InvestmentFilter,
  type InvestmentOrder,
  NO_INVESTMENT_FILTER,
  sortInvestments,
} from './investment-filter.ts'
import type { InvestmentGroup } from './investments.ts'

const TODAY = '2027-01-31'
/** Cada aplicação vale 1.000 centavos. */
const group = (name: string, dueDays: (string | null)[], extra: Partial<InvestmentGroup> = {}): InvestmentGroup => ({
  connectionId: 'c1',
  institution: 'Banco',
  name,
  kind: 'fixed_income',
  currency: 'BRL',
  cents: dueDays.length * 1000,
  investments: dueDays.map((dueDay, index) => ({
    investmentId: name + index,
    name,
    kind: 'fixed_income',
    currency: 'BRL',
    cents: 1000,
    invested: 900,
    dueDay,
  })),
  ...extra,
})
const groups = [
  group('CDB Inventado', ['2027-01-20', '2027-02-28', '2027-03-01', '2028-01-31', '2028-02-01']),
  group('Ação Inventada', [null], { kind: 'equity', connectionId: 'c2' }),
  group('Letra Inventada', ['2027-06-10', null]),
]
const find = (filter: Partial<InvestmentFilter>) =>
  filterInvestments(groups, { ...NO_INVESTMENT_FILTER, ...filter }, TODAY).map(({ name, cents }) => [name, cents])

test('sem filtro, nada muda', () => {
  assert.deepEqual(filterInvestments(groups, NO_INVESTMENT_FILTER, TODAY), groups)
})

test('a busca não olha acento nem maiúscula, e os filtros se somam', () => {
  assert.deepEqual(find({ text: ' acao ' }), [['Ação Inventada', 1000]])
  assert.deepEqual(find({ kind: 'equity' }), [['Ação Inventada', 1000]])
  assert.deepEqual(find({ connectionId: 'c1', text: 'letra' }), [['Letra Inventada', 2000]])
  assert.deepEqual(find({ connectionId: 'c1', kind: 'equity' }), [])
})

test('pelo vencimento, a linha fica só com as aplicações que servem', () => {
  assert.deepEqual(find({ due: 'month' }), [['CDB Inventado', 2000]])
  assert.deepEqual(find({ due: 'year' }), [
    ['CDB Inventado', 2000],
    ['Letra Inventada', 1000],
  ])
  assert.deepEqual(find({ due: 'later' }), [['CDB Inventado', 1000]])
  assert.deepEqual(find({ due: 'never' }), [
    ['Ação Inventada', 1000],
    ['Letra Inventada', 1000],
  ])
})

test('a linha filtrada pelo vencimento soma o valor antes dos impostos', () => {
  const [taxed] = [group('CDB Inventado', ['2027-02-28', null])]
  taxed.investments[0].gross = 1050
  const [found] = filterInvestments([taxed], { ...NO_INVESTMENT_FILTER, due: 'month' }, TODAY)
  assert.equal(found.cents, 1050)
})

test('a ordem é pelo valor ou pelo próximo vencimento, com as que não vencem no fim', () => {
  const names = (order: InvestmentOrder) => sortInvestments(groups, order, TODAY).map(({ name }) => name.split(' ')[0])
  assert.deepEqual(names('largest'), ['CDB', 'Letra', 'Ação'])
  assert.deepEqual(names('smallest'), ['Ação', 'Letra', 'CDB'])
  // O CDB de 20 de janeiro já venceu: vale o seguinte.
  assert.deepEqual(names('soonest'), ['CDB', 'Letra', 'Ação'])
  assert.deepEqual(names('latest'), ['Letra', 'CDB', 'Ação'])
})
