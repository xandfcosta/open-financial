import assert from 'node:assert/strict'
import { test } from 'node:test'
import { monthTotals } from './month-count.ts'
import { markOwnMovements } from './own-movements.ts'
import type { Account, Transaction } from './projection.ts'

const account = (accountId: string, kind: Account['kind'] = 'bank'): Account => ({
  accountId,
  connectionId: 'x',
  institution: 'Banco',
  name: accountId,
  kind,
  currency: 'BRL',
})
const accounts = [account('a'), account('b'), account('card', 'credit')]
const move = (
  transactionId: string,
  accountId: string,
  cents: number,
  extra: Partial<Transaction> = {},
): Transaction => ({
  transactionId,
  accountId,
  cents,
  day: '2026-12-10',
  currency: 'BRL',
  description: 'Pix',
  pending: false,
  removed: false,
  ...extra,
})
const kinds = (transactions: Transaction[]) =>
  Object.fromEntries(
    markOwnMovements(transactions, accounts).flatMap(({ transactionId, ownMovement }) =>
      ownMovement ? [[transactionId, ownMovement.kind]] : [],
    ),
  )

test('valores opostos entre contas do dono saem das somas, com a outra ponta à vista', () => {
  const marked = markOwnMovements([move('1', 'a', -5000), move('2', 'b', 5000, { day: '2026-12-12' })], accounts)
  assert.deepEqual(marked[0]?.ownMovement, { kind: 'transfer', other: { accountId: 'b', day: '2026-12-12' } })
  assert.deepEqual(monthTotals(marked), [])
})

test('não é transferência com outro valor, outra moeda, na mesma conta ou com mais de três dias', () => {
  const others = [
    move('2', 'b', 5001),
    move('2', 'b', 5000, { currency: 'USD' }),
    move('2', 'a', 5000),
    move('2', 'b', 5000, { day: '2026-12-14' }),
    move('2', 'b', -5000),
  ]
  for (const other of others) assert.deepEqual(kinds([move('1', 'a', -5000), other]), {})
})

test('a outra ponta vale mesmo na virada do mês e do ano', () => {
  const pair = [move('1', 'a', -5000, { day: '2026-12-31' }), move('2', 'b', 5000, { day: '2027-01-02' })]
  assert.deepEqual(kinds(pair), { 1: 'transfer', 2: 'transfer' })
})

test('pagar a fatura não conta, e as compras do cartão contam', () => {
  const marked = markOwnMovements(
    [move('compra', 'card', -7000), move('paga', 'a', -7000), move('recebe', 'card', 7000)],
    accounts,
  )
  assert.deepEqual(monthTotals(marked), [{ currency: 'BRL', in: 0, out: 7000 }])
  assert.equal(marked[1]?.ownMovement?.kind, 'bill')
})

test('fatura paga de uma conta que não está no app é reconhecida pelo texto do cartão', () => {
  assert.deepEqual(kinds([move('1', 'card', 900, { description: 'Pagamento recebido' })]), { 1: 'bill' })
  assert.deepEqual(kinds([move('1', 'card', 900, { description: 'Estorno de pagamento' })]), {})
  assert.deepEqual(kinds([move('1', 'a', 900, { description: 'Pagamento recebido' })]), {})
})

test('cada ponta entra num par só, com a mais próxima, em qualquer ordem', () => {
  const all = [
    move('1', 'a', -5000),
    move('2', 'b', 5000, { day: '2026-12-13' }),
    move('3', 'b', 5000, { day: '2026-12-11' }),
  ]
  assert.deepEqual(kinds(all), { 1: 'transfer', 3: 'transfer' })
  assert.deepEqual(kinds([...all].reverse()), { 1: 'transfer', 3: 'transfer' })
})

test('o dinheiro que passa por uma conta do meio sai todo das somas, em qualquer ordem', () => {
  const through = [account('a'), account('b'), account('c')]
  const ends = [move('1', 'a', -5000), move('2', 'c', 5000), move('3', 'b', 5000), move('4', 'b', -5000)]
  for (const order of [ends, [...ends].reverse()]) {
    const marked = markOwnMovements(order, through)
    assert.deepEqual(monthTotals(marked), [])
    const other = (id: string) =>
      marked.find(({ transactionId }) => transactionId === id)?.ownMovement?.other?.accountId
    assert.deepEqual(['1', '2', '3', '4'].map(other), ['b', 'b', 'a', 'c'])
  }
})

test('quando o dono manda contar uma ponta, a outra também volta', () => {
  assert.deepEqual(kinds([move('1', 'a', -5000, { excluded: false }), move('2', 'b', 5000)]), {})
  assert.deepEqual(kinds([move('1', 'a', -5000, { excluded: true, hidden: true }), move('2', 'b', 5000)]), {})
  assert.deepEqual(kinds([move('1', 'a', -5000, { excluded: true }), move('2', 'b', 5000)]), {
    1: 'transfer',
    2: 'transfer',
  })
})

test('aplicação e resgate ficam para o dono decidir, e não tomam o par de uma transferência', () => {
  for (const description of ['Aplicação CDB', 'APLICACAO RDB', 'Resgate de investimento', 'RESG AUTOMATICO']) {
    assert.deepEqual(kinds([move('1', 'a', -5000, { description }), move('2', 'b', 5000)]), {}, description)
    assert.deepEqual(kinds([move('1', 'a', -5000), move('2', 'b', 5000, { description })]), {}, description)
  }
  const all = [move('1', 'a', -5000, { description: 'Aplicação' }), move('2', 'a', -5000), move('3', 'b', 5000)]
  assert.deepEqual(kinds(all), { 2: 'transfer', 3: 'transfer' })
  assert.deepEqual(kinds([move('1', 'a', -5000, { description: 'Aplicativo' }), move('2', 'b', 5000)]), {
    1: 'transfer',
    2: 'transfer',
  })
})
