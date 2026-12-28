import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Fact, LedgerEvent } from './events.ts'
import {
  answerSuggestion,
  choiceForName,
  countSimilar,
  type IgnoredNames,
  markIgnoredNames,
  setNameChoice,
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
  assert.deepEqual(setNameChoice(accounts, transaction('t1'), 'ignore'), [fact])
  assert.deepEqual(setNameChoice(accounts, transaction('t1', { excluded: false }), 'ignore'), [
    fact,
    { type: 'MonthCountSet', transactionId: 't1', accountId: 'a1', counts: false },
  ])
  assert.deepEqual(setNameChoice([account('a1', rule)], transaction('t1'), 'count'), [{ ...fact, ignored: false }])
})

test('esconder as parecidas substitui o nunca contar, e a própria acompanha', () => {
  const hidden: Fact = { type: 'NameHidden', accountId: 'a1', description: APPLIED }
  assert.deepEqual(setNameChoice([account('a1', rule)], transaction('t1'), 'hide'), [hidden])
  assert.deepEqual(setNameChoice([account('a1', rule)], transaction('t1', { excluded: true }), 'hide'), [
    hidden,
    { type: 'TransactionHidden', transactionId: 't1', accountId: 'a1' },
  ])
  const accounts = [account('a1', { 'aplicacao automatica': 'hidden' })]
  assert.deepEqual(setNameChoice(accounts, transaction('t1'), 'hide'), [])
  const [marked, chosen] = markIgnoredNames([transaction('t1'), transaction('t2', { excluded: false })], accounts)
  assert.deepEqual([marked?.excluded, marked?.hidden, chosen?.excluded], [true, true, false])
})

test('repetir a escolha não grava de novo, e a criada à mão não vira regra', () => {
  assert.deepEqual(setNameChoice([account('a1', rule)], transaction('t1'), 'ignore'), [])
  assert.deepEqual(setNameChoice([account('a1')], transaction('t1', { manual: true }), 'ignore'), [])
  assert.deepEqual(setNameChoice([], transaction('t1'), 'ignore'), [])
  assert.deepEqual(setNameChoice([account('a1')], undefined, 'ignore'), [])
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

test('o tipo da operação completa o texto, e sozinho não sugere nada', () => {
  const suggested = (operation: string, description: string) =>
    suggestIgnored([transaction('t1', { description, operation })], [account('a1')]).length
  // Há banco que manda a aplicação com o tipo do resgate.
  for (const operation of ['APLICACAO_FINANCEIRA', 'RESGATE_APLIC_FINANCEIRA']) {
    for (const text of ['MOV CDB AUT', 'Saldo remunerado', 'APLICAÇÃO AUTOMÁTICA'])
      assert.equal(suggested(operation, text), 1, text)
    for (const text of ['Aplicação RDB', 'Resgate RDB', 'CDB AUT REND', 'Conta remunerada - remuneração'])
      assert.equal(suggested(operation, text), 0, text)
  }
  assert.equal(suggested('OUTROS', 'MOV CDB AUT'), 0)
  assert.equal(suggested('OUTROS', 'INVEST FACIL'), 1)
  assert.equal(suggested('PIX', 'INVEST FACIL'), 0)
  assert.equal(suggested('RENDIMENTO_APLIC_FINANCEIRA', 'APLIC AUT MAIS'), 0)
})

test('com CPF ou CNPJ na descrição nunca é sugerida, com qualquer tipo; com data ou contrato, é', () => {
  const suggested = (description: string, operation?: string) =>
    suggestIgnored([transaction('t1', { description, operation })], [account('a1')]).length
  for (const operation of [undefined, 'OUTROS', 'APLICACAO_FINANCEIRA'])
    for (const text of ['INVEST FACIL 11.222.333', 'RESGATE AUT 12345678909'])
      assert.equal(suggested(text, operation), 0, text)
  for (const text of ['INVEST FACIL 28/12/2026', 'RESGATE AUT 12345678900']) assert.equal(suggested(text), 1, text)
})

test('pergunta uma vez por conta, com todos os nomes, e não volta a perguntar', () => {
  const redeemed = transaction('t2', { description: 'RESGATE AUTOMÁTICO', cents: 500 })
  const all = [transaction('t1'), redeemed, transaction('t3', { description: 'Aplicação automática 002' })]
  const [suggestion, ...others] = suggestIgnored(all, [account('a1'), account('a2')])
  assert.ok(suggestion)
  assert.equal(others.length, 0)
  assert.deepEqual([suggestion.count, suggestion.descriptions.length], [3, 2])
  const facts = answerSuggestion(suggestion, 'count')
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
  const isOn = (events: LedgerEvent[]) => choiceForName(project(events).accounts.get('a1'), transaction('t1'))
  assert.equal(isOn([on, imported, on, at(4, { type: 'AccountImported', ...details })]), 'ignore')
  assert.equal(isOn([off, on, imported, off]), 'count')
  const hidden = at(5, { type: 'NameHidden', accountId: 'a1', description: APPLIED })
  assert.equal(isOn([hidden, off, imported, on, hidden]), 'hide')
})
