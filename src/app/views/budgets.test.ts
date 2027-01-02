import assert from 'node:assert/strict'
import { test } from 'node:test'
import { monthBudget, NO_BUDGETS } from '../../domain/budgets.ts'
import type { Carry } from '../../domain/month-summary.ts'
import { monthResult } from './budgets.ts'

const shown = (carry?: Carry, unreadBanks?: number) => {
  const budget = { ...monthBudget(NO_BUDGETS, [], '2027-01'), income: 1000, left: 1000 }
  return String(monthResult({ month: '2027-01', today: '2027-01-04', budget, carry, unreadBanks })).replace(/\s/g, ' ')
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

test('antes de o mês anterior fechar, a sobra já entra, com o aviso de que pode mudar', () => {
  const page = shown({ from: '2026-12', cents: 2550, isOpen: true })
  assert.match(page, /R\$ 25,50 de sobra/)
  assert.match(page, /A sobra de dezembro ainda pode mudar: os bancos ainda mandam transações atrasadas até o dia 5\./)
  assert.match(shown({ from: '2026-12', cents: -100, isOpen: true }), /A falta de dezembro ainda pode mudar/)
  assert.doesNotMatch(shown({ from: '2026-12', cents: 2550 }) + shown(), /carry-warning/)
})

test('o banco que não foi lido desde a virada aparece no aviso, mesmo depois do dia 5', () => {
  assert.match(shown({ from: '2026-12', cents: 1 }, 1), /ainda pode mudar: falta ler um banco desde a virada do mês\./)
  const page = shown({ from: '2026-12', cents: 1, isOpen: true }, 2)
  assert.match(page, /até o dia 5, e falta ler 2 bancos desde a virada do mês\./)
  // Sem sobra para receber, não há o que avisar.
  assert.doesNotMatch(shown(undefined, 2), /carry-warning/)
})

test('a sobra zerada não aparece, e a do começo diz que é dele', () => {
  assert.doesNotMatch(shown() + shown({ from: '2026-12', cents: 0 }), /id="carry"/)
  assert.match(shown({ from: '2026-12', cents: -100, isOpening: true }), /R\$ 1,00 de falta no começo/)
})
