import assert from 'node:assert/strict'
import { test } from 'node:test'
import { NO_BUDGETS } from './budgets.ts'
import { markClosingMonths } from './card-bills.ts'
import { carryInto } from './month-summary.ts'
import { openingBalance } from './opening-balance.ts'
import { markOwnMovements } from './own-movements.ts'
import type { Account, Transaction } from './projection.ts'

const START = '2026-08'
const checking: Account = {
  accountId: 'checking',
  connectionId: 'i1',
  institution: 'Banco',
  name: 'Conta',
  kind: 'bank',
  currency: 'BRL',
  balance: { day: '2026-09-20', cents: 100000 },
}
const card: Account = {
  ...checking,
  accountId: 'card',
  name: 'Cartão',
  kind: 'credit',
  balance: undefined,
  bills: [
    { month: '2026-07', dueDay: '2026-07-05', closeDay: '2026-06-28', cents: 9900, paid: 9900 },
    { month: '2026-08', dueDay: '2026-08-05', closeDay: '2026-07-29', cents: 41652, paid: 41652 },
  ],
}
const move = (accountId: string, day: string, cents: number, extra: Partial<Transaction> = {}): Transaction => ({
  transactionId: accountId + day + cents,
  accountId,
  day,
  cents,
  currency: 'BRL',
  description: 'Compra',
  pending: false,
  removed: false,
  ...extra,
})
const accounts = [checking, card]
const read = (transactions: Transaction[]) => markOwnMovements(markClosingMonths(transactions, accounts), accounts)
const opening = (transactions: Transaction[]) => openingBalance(accounts, read(transactions), START)

const salary = move('checking', '2026-08-02', 150000)
const payment = [
  move('checking', '2026-08-02', -41652, { description: 'Pagamento de fatura' }),
  move('card', '2026-08-02', 41652, { description: 'Pagamento recebido' }),
]
const beforeClosing = move('card', '2026-07-12', -41652)

test('começa com o saldo da conta menos a fatura fechada e ainda não paga', () => {
  // Hoje há 1.000,00. Sem o salário e sem o pagamento, havia -83,48 no fim de julho.
  assert.equal(opening([salary, ...payment, beforeClosing]), 100000 - 150000 + 41652 - 41652)
  // Sem o cartão, só o saldo.
  assert.equal(openingBalance([checking], [salary], START), -50000)
})

test('a fatura paga antes do começo não é dívida, e a paga em parte só deve o resto', () => {
  const paid = (cents: number) =>
    read([
      move('checking', '2026-07-30', -cents, { description: 'Pagamento de fatura' }),
      move('card', '2026-07-30', cents, { description: 'Pagamento recebido' }),
    ])
  assert.equal(openingBalance([card], paid(41652), START), 0)
  assert.equal(openingBalance([card], paid(41000), START), -652)
})

test('o que não conta no mês mexeu no saldo, e a criada à mão e a que ainda vai cair, não', () => {
  const base = opening([salary])
  assert.equal(opening([salary, move('checking', '2026-08-10', -700, { excluded: true })]), base + 700)
  assert.equal(opening([salary, move('checking', '2026-08-10', -700, { manual: true })]), base)
  assert.equal(opening([salary, move('checking', '2026-10-10', -700)]), base)
})

test('a transação que o dono pôs do outro lado do começo não conta duas vezes', () => {
  const all = [
    salary,
    ...payment,
    beforeClosing,
    move('card', '2026-08-10', -2000),
    move('checking', '2026-07-30', 300),
  ]
  // O saldo de hoje menos a compra que ainda não foi paga.
  const started = leftFromStart(all)
  assert.equal(started, 100000 - 2000)
  const moved = (day: string, referenceMonth: string) =>
    all.map((each) => (each.day === day && !each.excluded ? { ...each, referenceMonth } : each))
  assert.equal(leftFromStart(moved('2026-07-12', '2026-08')), started)
  assert.equal(leftFromStart(moved('2026-08-10', '2026-07')), started)
  assert.equal(leftFromStart(moved('2026-07-30', '2026-08')), started)
  // Escondida, continua pesando: o que sobra segue igual ao dinheiro de verdade.
  const hidden = all.map((each) => (each.day === '2026-08-10' ? { ...each, excluded: true, hidden: true } : each))
  assert.equal(leftFromStart(hidden), started)
})
const leftFromStart = (transactions: Transaction[]) =>
  carryInto({ ...NO_BUDGETS, carryStart: START }, read(transactions), accounts, {
    month: '2026-10',
    today: '2026-10-20',
  })?.cents

test('conta sem saldo ou em outra moeda e cartão sem os dias da fatura ficam fora', () => {
  const others = [
    { ...checking, balance: undefined },
    { ...checking, currency: 'USD' },
    { ...card, bills: undefined },
  ]
  assert.equal(openingBalance(others, [salary, beforeClosing], START), 0)
})
