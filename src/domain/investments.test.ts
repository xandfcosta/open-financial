import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Fact, LedgerEvent } from './events.ts'
import {
  type BankInvestments,
  groupInvestments,
  type Investment,
  type Investments,
  investmentTotals,
  isInvestmentList,
  newInvestments,
} from './investments.ts'
import { project } from './projection.ts'

const investment = (investmentId: string, extra: Partial<Investment> = {}): Investment => ({
  investmentId,
  name: 'CDB Inventado',
  kind: 'fixed_income',
  currency: 'BRL',
  cents: 1100,
  invested: 1000,
  dueDay: '2027-03-15',
  ...extra,
})
const seen = (investments: Investment[], day = '2026-12-20'): BankInvestments => ({
  institution: 'Banco',
  day,
  investments,
})
const recorded = (clock: number, facts: Fact[]): LedgerEvent[] =>
  facts.map((fact) => ({ ...fact, id: 'a:' + clock, device: 'a', clock, version: 1 }))

test('a lista só é gravada quando algo muda, e a ordem do banco não é mudança', () => {
  const known: Investments = { c1: seen([investment('1'), investment('2')]) }
  assert.deepEqual(newInvestments(known, 'c1', seen([investment('2'), investment('1')], '2026-12-21')), [])
  assert.equal(newInvestments(known, 'c1', seen([investment('1'), investment('2', { cents: 1101 })])).length, 1)
  assert.equal(newInvestments(known, 'c1', seen([investment('1'), investment('3')])).length, 1)
  assert.equal(newInvestments(known, 'c1', seen([], '2026-12-19')).length, 0)
})

test('sem investimentos nada é gravado, até o banco deixar de mostrar os que havia', () => {
  assert.deepEqual(newInvestments({}, 'c1', seen([])), [])
  assert.equal(newInvestments({ c1: seen([investment('1')]) }, 'c1', seen([])).length, 1)
})

test('a projeção fica com a última lista de cada conexão, com eventos repetidos e fora de ordem', () => {
  const fact = (connectionId: string, data: BankInvestments): Fact => ({
    type: 'InvestmentsRecorded',
    connectionId,
    ...data,
  })
  const events = [
    ...recorded(1, [fact('c1', seen([investment('1')], '2026-12-20'))]),
    ...recorded(2, [fact('c1', seen([investment('2')], '2026-12-21'))]),
    // Outro aparelho gravou depois uma leitura mais velha.
    ...recorded(3, [fact('c1', seen([investment('1')], '2026-12-19'))]),
    ...recorded(4, [fact('c2', seen([investment('9')], '2026-12-20'))]),
  ]
  for (const order of [events, [...events].reverse(), [...events, ...events]]) {
    const { investments } = project(order)
    assert.deepEqual(investments.c1.investments, [investment('2')])
    assert.deepEqual(investments.c2.investments, [investment('9')])
  }
})

test('aplicações de mesmo nome viram uma linha por banco, tipo e moeda, da maior para a menor', () => {
  const groups = groupInvestments(
    {
      c1: seen([
        investment('1', { dueDay: null }),
        investment('2', { dueDay: '2027-05-01' }),
        investment('3', { dueDay: '2027-01-10' }),
        investment('4', { currency: 'USD', cents: 5 }),
      ]),
      c2: seen([investment('5', { cents: 9000 })]),
    },
    { c2: 'Meu banco' },
  )
  assert.deepEqual(
    groups.map(({ institution, currency, cents, investments }) => [
      institution,
      currency,
      cents,
      investments.map(({ investmentId }) => investmentId),
    ]),
    [
      ['Meu banco', 'BRL', 9000, ['5']],
      ['Banco', 'BRL', 3300, ['3', '2', '1']],
      ['Banco', 'USD', 5, ['4']],
    ],
  )
})

test('o que o banco não informou fica fora do aplicado e do rendimento, e não do total', () => {
  const list = [investment('1'), investment('2', { invested: null, dueDay: null }), investment('3', { cents: 900 })]
  assert.deepEqual(investmentTotals(list, '2026-12-25'), {
    gross: 3100,
    net: 3100,
    invested: 2000,
    gain: 0,
    unknown: 1,
    nextDue: '2027-03-15',
  })
  assert.equal(investmentTotals(list, '2027-03-15').nextDue, '2027-03-15')
  assert.equal(investmentTotals(list, '2027-03-16').nextDue, undefined)
})

test('a tela mostra o valor antes dos impostos, e o líquido continua à parte', () => {
  // A segunda é de uma leitura antiga, sem o bruto: vale o líquido.
  const list = [investment('1', { gross: 1130 }), investment('2')]
  const { gross, net, gain } = investmentTotals(list, '2026-12-25')
  assert.deepEqual({ gross, net, gain }, { gross: 2230, net: 2200, gain: 230 })
  const [group] = groupInvestments({ c1: seen(list) }, {})
  assert.equal(group.cents, 2230)
  // A lista já gravada sem o bruto ganha um evento quando o banco o informa, e só um.
  const known: Investments = { c1: seen([investment('1')]) }
  const read = seen([investment('1', { gross: 1130 })])
  assert.equal(newInvestments(known, 'c1', read).length, 1)
  assert.deepEqual(newInvestments({ c1: read }, 'c1', read), [])
})

test('a lista que vem do Drive é conferida campo a campo', () => {
  assert.equal(isInvestmentList([investment('1'), investment('2', { invested: null, dueDay: null })]), true)
  assert.equal(isInvestmentList([investment('1', { gross: 1130 })]), true)
  for (const wrong of [
    { cents: 1.5 },
    { gross: 1.5 },
    { gross: null },
    { kind: 'outra' },
    { dueDay: '2027-02-30' },
    { invested: undefined },
  ])
    assert.equal(isInvestmentList([{ ...investment('1'), ...wrong }]), false, JSON.stringify(wrong))
  assert.equal(isInvestmentList({}), false)
})
