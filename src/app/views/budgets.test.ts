import assert from 'node:assert/strict'
import { test } from 'node:test'
import { monthBudget, NO_BUDGETS } from '../../domain/budgets.ts'
import type { Carry } from '../../domain/month-summary.ts'
import { monthResult } from './budgets.ts'

const shown = (carry?: Carry) => {
  const budget = { ...monthBudget(NO_BUDGETS, [], '2027-01'), income: 1000, left: 1000 }
  return String(monthResult({ month: '2027-01', today: '2027-01-04', budget, carry })).replace(/\s/g, ' ')
}

test('a sobra soma no que entrou, com o valor dela embaixo', () => {
  const page = shown({ from: '2026-12', cents: 2550 })
  assert.match(page, /id="income"[^>]*>R\$ 35,50<\/dd><dd id="carry"[^>]*>R\$ 25,50 de sobra/)
  assert.match(page, /id="spent"[^>]*>R\$ 0,00/)
  assert.match(page, /id="left"[^>]*text-good">R\$ 35,50/)
})

test('a falta soma no que se gastou e pode deixar o mês no vermelho', () => {
  const page = shown({ from: '2026-12', cents: -3000 })
  assert.match(page, /id="income"[^>]*>R\$ 10,00/)
  assert.match(page, /id="spent"[^>]*>R\$ 30,00<\/dd><dd id="carry"[^>]*>R\$ 30,00 de falta/)
  assert.match(page, /Faltam até o dia 31.*id="left"[^>]*text-bad">R\$ 20,00/)
})

test('antes de o mês anterior fechar, a tela diz quando a sobra entra', () => {
  const page = shown({ from: '2026-12' })
  assert.match(page, /entra no dia 5, quando os bancos já mandaram dezembro inteiro/)
  assert.match(page, /id="left"[^>]*>R\$ 10,00/)
  assert.doesNotMatch(page + shown() + shown({ from: '2026-12', cents: 0 }), /id="carry"/)
  assert.doesNotMatch(shown(), /carry-waiting/)
  assert.match(shown({ from: '2026-12', cents: -100, isOpening: true }), /R\$ 1,00 de falta no começo/)
})
