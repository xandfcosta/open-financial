import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Fact, LedgerEvent } from './events.ts'
import { hasDocument, withoutDocument } from './operation.ts'
import { project } from './projection.ts'
import { reconcile } from './reconcile.ts'

const account = {
  accountId: 'a1',
  connectionId: 'i1',
  institution: 'Banco',
  name: 'Conta',
  kind: 'bank' as const,
  currency: 'BRL',
}
const transaction = {
  transactionId: 'a1:t1',
  accountId: 'a1',
  day: '2026-12-10',
  cents: -1000,
  currency: 'BRL',
  description: 'Pix enviado',
  pending: false,
}
const known = { ...transaction, removed: false }
const recorded: Extract<Fact, { type: 'TransactionOperationRecorded' }> = {
  type: 'TransactionOperationRecorded',
  transactionId: 'a1:t1',
  accountId: 'a1',
  operation: 'PIX',
  counterparty: 'Loja Inventada',
}
const at = (clock: number, fact: Fact): LedgerEvent => ({
  ...fact,
  id: 'phone:' + clock,
  device: 'phone',
  clock,
  version: 1,
})

test('o documento sai do nome, e o número que é do nome fica', () => {
  for (const [typed, clean] of [
    ['00.000.000 MARIA INVENTADA', 'MARIA INVENTADA'],
    ['MARIA INVENTADA 00000000000', 'MARIA INVENTADA'],
    ['Maria 000.000.000-00 Inventada', 'Maria Inventada'],
    ['Loja 00.000.000/0001-00', 'Loja'],
    ['Maria ***.000.000-**', 'Maria'],
    ['99  TECNOLOGIA LTDA.', '99 TECNOLOGIA LTDA.'],
    ['Mercado 24/7', 'Mercado 24/7'],
    ['00000000000', ''],
  ])
    assert.equal(withoutDocument(typed), clean)
})

test('reconhece CPF e CNPJ no texto, e não os confunde com data, valor nem contrato', () => {
  for (const text of [
    '11.222.333 MARIA INVENTADA',
    'Pix 11.222.333/0001-81',
    'Pix 123.456.789-09 Maria',
    'Pix ***.456.789-** Maria',
    'MARIA INVENTADA 12345678909',
    'Loja 11222333000181',
  ])
    assert.ok(hasDocument(text), text)
  for (const text of [
    '28/12/2026',
    '28.12.2026',
    '2026-12-28',
    'Pregão 20261228',
    'Horário 20261228153000',
    'Contrato 12345678900',
    'Contrato 00000000000',
    'Nota 123456789091',
    'Valor 11.222.333,00',
    'Aplicação automática 001',
  ])
    assert.ok(!hasDocument(text), text)
})

test('a transação que já estava aqui recebe o tipo e o nome, uma vez só', () => {
  const read = (current: Parameters<typeof reconcile>[0]['transactions'], operations: [string, object][]) =>
    reconcile(
      { account, transactions: current },
      {
        account,
        balance: { day: '2026-12-10', cents: 0 },
        transactions: [transaction],
        operations: new Map(operations),
        complete: true,
      },
    ).filter(({ type }) => type.startsWith('Transaction'))
  const told: [string, object][] = [['a1:t1', { operation: 'PIX', counterparty: 'Loja Inventada' }]]
  assert.deepEqual(read([known], told), [recorded])
  const complete = { ...known, operation: 'PIX', counterparty: 'Loja Inventada' }
  assert.deepEqual(read([complete], told), [])
  // O banco que para de dizer não apaga o que já disse.
  assert.deepEqual(read([complete], []), [])
  assert.deepEqual(read([complete], [['a1:t1', { operation: 'TED' }]]), [{ ...recorded, operation: 'TED' }])
  assert.deepEqual(read([known], [['a1:t1', { operation: 'PIX' }]]), [{ ...recorded, counterparty: null }])
})

test('vale o último, com eventos repetidos e fora de ordem, e reimportar não o apaga', () => {
  const events = [
    at(1, { type: 'TransactionImported', ...transaction }),
    at(2, { ...recorded, operation: null }),
    at(3, recorded),
    at(4, { type: 'TransactionImported', ...transaction, description: 'Outro texto' }),
  ]
  const found = project([...events].reverse().concat(events)).transactions.get('a1:t1')
  assert.deepEqual([found?.operation, found?.counterparty], ['PIX', 'Loja Inventada'])
  const only = project(events.slice(0, 2)).transactions.get('a1:t1')
  assert.equal(only?.operation, undefined)
})
