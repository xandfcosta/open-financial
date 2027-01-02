import assert from 'node:assert/strict'
import { test } from 'node:test'
import { markTransactions } from './marks.ts'
import { monthTotals } from './month-count.ts'
import type { Account, StoredTransaction } from './projection.ts'

const account = (accountId: string, extra: Partial<Account> = {}): Account => ({
  accountId,
  connectionId: 'c1',
  institution: 'Banco Inventado',
  name: accountId,
  kind: 'bank',
  currency: 'BRL',
  ...extra,
})
const move = (transactionId: string, accountId: string, cents: number, extra: Partial<StoredTransaction> = {}) => ({
  transactionId,
  accountId,
  cents,
  day: '2026-12-10',
  currency: 'BRL',
  description: 'Pix enviado',
  pending: false,
  removed: false,
  ...extra,
})

test('a outra ponta da transferência fica fora do mês, mesmo com o nome desta escondido ou ignorado', () => {
  const pair = [move('out', 'a', -5000), move('in', 'b', 5000, { description: 'Pix recebido' })]
  for (const choice of ['hidden', true] as const) {
    const accounts = [account('a', { ignoredNames: { 'pix enviado': choice } }), account('b')]
    const marked = markTransactions(pair, accounts)
    assert.deepEqual(
      marked.map(({ ownMovement }) => ownMovement?.kind),
      ['transfer', 'transfer'],
      String(choice),
    )
    assert.deepEqual(monthTotals(marked), [], String(choice))
  }
})

test('a removida não aparece, não forma par e não parece repetida', () => {
  const stored = [
    move('gone-in', 'b', 5000, { removed: true }),
    move('gone-twin', 'a', -5000, { removed: true }),
    move('manual', 'a', -5000, { manual: true }),
    move('out', 'b', -5000),
  ]
  const marked = markTransactions(stored, [account('a'), account('b')])
  assert.deepEqual(
    marked.map(({ transactionId, ownMovement, twin }) => [transactionId, ownMovement, twin]),
    [
      ['manual', undefined, undefined],
      ['out', undefined, undefined],
    ],
  )
})

test('uma leitura só traz todas as marcas, na mesma ordem, sem mexer no que está guardado', () => {
  const accounts = [
    account('a', { ignoredNames: { aplicacao: true } }),
    account('b'),
    account('card', { kind: 'credit', billDays: { closeDay: 5, dueDay: 12 } }),
  ]
  const stored = [
    move('purchase', 'card', -900),
    move('manual', 'card', -900, { manual: true }),
    move('ignored', 'a', -700, { description: 'Aplicação' }),
    move('out', 'a', -5000),
    move('in', 'b', 5000),
  ]
  const before = structuredClone(stored)
  const [purchase, manual, ignored, out, received] = markTransactions(stored, accounts)
  assert.equal(purchase?.closingMonth, '2027-01')
  assert.equal(purchase?.twin?.transactionId, 'manual')
  // A cópia que vai dentro da outra já tem as marcas dela.
  assert.equal(manual?.twin?.closingMonth, '2027-01')
  assert.deepEqual([ignored?.excluded, ignored?.ownMovement], [true, undefined])
  assert.deepEqual([out?.ownMovement?.kind, received?.ownMovement?.kind], ['transfer', 'transfer'])
  assert.deepEqual(stored, before)
})

test('toda transação marcada já diz se conta, e a guardada continua sem escolha', () => {
  const accounts = [account('a', { ignoredNames: { aplicacao: true } }), account('b')]
  const stored = [
    move('plain', 'a', -100),
    move('chosen', 'a', -200, { excluded: false }),
    move('removed-by-owner', 'a', -300, { excluded: true }),
    move('ignored', 'a', -700, { description: 'Aplicação' }),
    move('out', 'a', -5000),
    move('in', 'b', 5000),
  ]
  assert.deepEqual(
    markTransactions(stored, accounts).map(({ excluded }) => excluded),
    [false, false, true, true, true, true],
  )
  assert.equal('excluded' in stored[0], false)
})
