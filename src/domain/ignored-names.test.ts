import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Fact, LedgerEvent } from './events.ts'
import {
  answerSuggestion,
  countSimilar,
  type IgnoredNames,
  isIgnoredName,
  markIgnoredNames,
  setIgnoredName,
  suggestIgnored,
} from './ignored-names.ts'
import { markOwnMovements } from './own-movements.ts'
import { type Account, project, type Transaction } from './projection.ts'

const APPLIED = 'APLICAÇÃO AUTOMÁTICA 001'
const transaction = (transactionId: string, extra: Partial<Transaction> = {}): Transaction => ({
  transactionId,
  accountId: 'a1',
  day: '2026-12-10',
  cents: -1000,
  currency: 'BRL',
  description: APPLIED,
  pending: false,
  removed: false,
  ...extra,
})
const account = (accountId: string, ignoredNames?: IgnoredNames): Account => ({
  accountId,
  connectionId: 'i1',
  institution: 'Banco',
  name: 'Conta',
  kind: 'bank',
  currency: 'BRL',
  ignoredNames,
})
const rule = { 'aplicacao automatica': true }
const outOf = (transactions: Transaction[], accounts: Account[]) =>
  markIgnoredNames(transactions, accounts).flatMap(({ transactionId, excluded }) => (excluded ? transactionId : []))

test('a regra vale para o mesmo nome naquela conta, sem olhar números, acentos e maiúsculas', () => {
  const all = [
    transaction('t1'),
    transaction('t2', { description: 'Aplicacao automatica 777', day: '2027-03-01' }),
    transaction('t3', { description: 'Aplicação da meta' }),
    transaction('t4', { accountId: 'a2' }),
  ]
  assert.deepEqual(outOf(all, [account('a1', rule), account('a2')]), ['t1', 't2'])
  assert.deepEqual(outOf(all, [account('a1', { 'aplicacao automatica': false })]), [])
  assert.equal(countSimilar(all, transaction('t1')), 2)
})

test('a escolha feita numa transação vale mais, e a criada à mão fica fora da regra', () => {
  const all = [transaction('t1', { excluded: false }), transaction('t2', { manual: true }), transaction('t3')]
  assert.deepEqual(outOf(all, [account('a1', rule)]), ['t3'])
  assert.equal(countSimilar(all, transaction('t3')), 2)
})

test('a outra ponta da transferência continua fora do mês', () => {
  const all = [
    transaction('out', { description: 'Transferência', accountId: 'a1' }),
    transaction('in', { description: 'Recebida', accountId: 'a2', cents: 1000 }),
  ]
  const accounts = [account('a1', { transferencia: true }), account('a2')]
  assert.deepEqual(outOf(markOwnMovements(all, accounts), accounts), ['out', 'in'])
})

test('mandar nunca contar tira também a que o dono tinha mandado contar', () => {
  const fact: Fact = { type: 'IgnoredNameSet', accountId: 'a1', description: APPLIED, ignored: true }
  const accounts = [account('a1')]
  assert.deepEqual(setIgnoredName(accounts, transaction('t1'), true), [fact])
  assert.deepEqual(setIgnoredName(accounts, transaction('t1', { excluded: false }), true), [
    fact,
    { type: 'MonthCountSet', transactionId: 't1', accountId: 'a1', counts: false },
  ])
  assert.deepEqual(setIgnoredName([account('a1', rule)], transaction('t1'), false), [{ ...fact, ignored: false }])
})

test('repetir a escolha não grava de novo, e a criada à mão não vira regra', () => {
  assert.deepEqual(setIgnoredName([account('a1', rule)], transaction('t1'), true), [])
  assert.deepEqual(setIgnoredName([account('a1')], transaction('t1', { manual: true }), true), [])
  assert.deepEqual(setIgnoredName([], transaction('t1'), true), [])
  assert.deepEqual(setIgnoredName([account('a1')], undefined, true), [])
})

test('sugere o que o banco aplica e resgata sozinho, e nunca a aplicação comum nem o rendimento', () => {
  const suggested = (description: string) =>
    suggestIgnored([transaction('t1', { description })], [account('a1')]).length
  for (const text of [
    'CONTA REMUNERADA - APLICAÇÃO AUTOMÁTICA',
    'Conta remunerada - resgate',
    'APLIC AUT MAIS',
    'RESG AUTOM',
    'BB Rende Fácil',
    'INVEST FACIL',
  ])
    assert.equal(suggested(text), 1, text)
  for (const text of [
    'Aplicação RDB',
    'Resgate RDB',
    'REND PAGO APLIC AUT MAIS',
    'Rendimento conta remunerada',
    'CONTA REMUNERADA - RESGATE REMUNERAÇÃO',
    'Resgate Autopeças',
    'Débito automático',
  ])
    assert.equal(suggested(text), 0, text)
})

test('pergunta uma vez por conta, com todos os nomes, e não volta a perguntar', () => {
  const redeemed = transaction('t2', { description: 'RESGATE AUTOMÁTICO', cents: 500 })
  const all = [transaction('t1'), redeemed, transaction('t3', { description: 'Aplicação automática 002' })]
  const [suggestion, ...others] = suggestIgnored(all, [account('a1'), account('a2')])
  assert.ok(suggestion)
  assert.equal(others.length, 0)
  assert.deepEqual([suggestion.count, suggestion.descriptions.length], [3, 2])
  const facts = answerSuggestion(suggestion, false)
  assert.equal(facts.length, 2)
  const answered = { 'aplicacao automatica': false, 'resgate automatico': false }
  assert.deepEqual(suggestIgnored(all, [account('a1', answered)]), [])
  assert.deepEqual(suggestIgnored([transaction('t1', { excluded: true })], [account('a1')]), [])
})

test('vale a última escolha, com eventos repetidos e fora de ordem', () => {
  const at = (clock: number, fact: Fact): LedgerEvent => ({
    ...fact,
    id: 'phone:' + clock,
    device: 'phone',
    clock,
    version: 1,
  })
  const { ignoredNames, ...details } = account('a1')
  const imported = at(1, { type: 'AccountImported', ...details })
  const on = at(2, { type: 'IgnoredNameSet', accountId: 'a1', description: APPLIED, ignored: true })
  const off = at(3, { type: 'IgnoredNameSet', accountId: 'a1', description: 'aplicação automática 9', ignored: false })
  const isOn = (events: LedgerEvent[]) => isIgnoredName(project(events).accounts.get('a1'), transaction('t1'))
  assert.equal(isOn([on, imported, on, at(4, { type: 'AccountImported', ...details })]), true)
  assert.equal(isOn([off, on, imported, off]), false)
})
