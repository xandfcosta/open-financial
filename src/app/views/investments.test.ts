import assert from 'node:assert/strict'
import { test } from 'node:test'
import { NO_INVESTMENT_FILTER } from '../../domain/investment-filter.ts'
import type { InvestmentGroup } from '../../domain/investments.ts'
import { type InvestmentsData, investmentsPage } from './investments.ts'

const page = (data: Partial<InvestmentsData>) =>
  String(
    investmentsPage({
      groups: [],
      filter: NO_INVESTMENT_FILTER,
      order: 'largest',
      today: '2026-12-25',
      hasBanks: true,
      unread: 0,
      ...data,
    }),
  )
const group = (connectionId: string, cents: number, extra: Partial<InvestmentGroup> = {}): InvestmentGroup => ({
  connectionId,
  institution: 'Banco ' + connectionId,
  name: 'CDB Inventado',
  kind: 'fixed_income',
  currency: 'BRL',
  cents,
  investments: [],
  ...extra,
})
const count = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].length

test('antes de ler o banco, a tela não diz que não há investimentos', () => {
  assert.match(page({ unread: 1 }), /ainda não foram lidos/)
  assert.doesNotMatch(page({ unread: 1 }), /não informaram/)
  assert.match(page({}), /Seus bancos não informaram nenhum/)
  assert.match(page({ hasBanks: false }), /Conectar ao Pluggy/)
})

test('só há gráfico quando existe divisão para mostrar, e nunca com duas moedas juntas', () => {
  const same = page({ groups: [group('a', 100), group('b', 300)] })
  assert.match(same, /id="by-bank"/)
  assert.doesNotMatch(same, /id="by-kind"/)
  assert.match(same, /75%[\s\S]*25%/)
  const currencies = page({ groups: [group('a', 100), group('b', 300, { currency: 'USD' })] })
  assert.doesNotMatch(currencies, /share-chart/)
})

test('cada fatia começa onde a anterior termina, sem arredondar', () => {
  const shown = page({ groups: ['a', 'b', 'c'].map((id) => group(id, 100)) })
  const starts = [...shown.matchAll(/stroke-dashoffset="-?([\d.]+)"/g)].map(([, start]) => Number(start))
  assert.equal(starts.length, 3)
  starts.forEach((start, index) => {
    assert.ok(Math.abs(start - (index * 100) / 3) < 1e-9, String(start))
  })
  const dividers = [...shown.matchAll(/rotate\(([\d.]+) 21 21\)/g)].map(([, angle]) => Math.round(Number(angle)))
  assert.deepEqual(dividers, [0, 120, 240])
})

test('com mais bancos do que cores, os menores viram uma fatia só', () => {
  const groups = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id, index) => group(id, 1000 - index))
  const shown = page({ groups })
  assert.equal(count(shown, /<circle/g), 6)
  assert.match(shown, /Outros bancos/)
  assert.equal(count(page({ groups: groups.slice(0, 6) }), /<circle/g), 6)
  assert.doesNotMatch(page({ groups: groups.slice(0, 6) }), /Outros bancos/)
})
