import assert from 'node:assert/strict'
import { test } from 'node:test'
import { billMonthOf } from './card-bills.ts'
import type { Fact, LedgerEvent } from './events.ts'
import { deleteManual, keepBoth, markTwins, mergeManual, saveManual } from './manual.ts'
import { markOwnMovements } from './own-movements.ts'
import { type Account, project, type Transaction } from './projection.ts'
import { reconcile } from './reconcile.ts'

const account: Account = {
  accountId: 'a1',
  connectionId: 'x',
  institution: 'Banco',
  name: 'Conta',
  kind: 'bank',
  currency: 'BRL',
}
const entry = { day: '2026-12-10', cents: -1500, description: 'Feira' }
const recorded = (extra: Partial<typeof entry> = {}): Fact => ({
  type: 'ManualTransactionRecorded',
  transactionId: 'm1',
  accountId: 'a1',
  currency: 'BRL',
  ...entry,
  ...extra,
})
const imported = (transactionId = 't1', day = '2026-12-12'): Fact => ({
  type: 'TransactionImported',
  transactionId,
  accountId: 'a1',
  day,
  cents: -1500,
  currency: 'BRL',
  description: 'PG *FEIRA',
  pending: false,
})
const inOrder = (facts: Fact[]): LedgerEvent[] =>
  facts.map((fact, i) => ({ ...fact, id: 'phone:' + (i + 1), device: 'phone', clock: i + 1, version: 1 }))
const after = (facts: Fact[]) => project(inOrder(facts)).transactions
const get = (transactions: Map<string, Transaction>, id: string) => {
  const found = transactions.get(id)
  assert.ok(found)
  return found
}
const manual = get(after([recorded()]), 'm1')
const fromBank = get(after([imported()]), 't1')
const twinsOf = (transactions: Transaction[]) =>
  markTwins(transactions).flatMap(({ transactionId, twin }) => (twin ? [transactionId + '=' + twin.transactionId] : []))

test('criar grava a transação na moeda da conta, e o que não serve não grava', () => {
  assert.deepEqual(saveManual({ account }, 'm1', { ...entry, description: '  Feira ' }), [recorded()])
  assert.deepEqual(saveManual({}, 'm1', entry), [])
  assert.deepEqual(saveManual({ account }, 'm1', { ...entry, description: ' ' }), [])
  assert.deepEqual(saveManual({ account }, 'm1', { ...entry, cents: 0 }), [])
  assert.deepEqual(saveManual({ account }, 'm1', { ...entry, cents: Number.NaN }), [])
})

test('corrigir muda só a que o dono criou, e repetir não grava', () => {
  const corrected = { ...entry, cents: -1650, day: '2026-12-11' }
  assert.deepEqual(saveManual({ transaction: manual, account }, 'm1', corrected), [recorded(corrected)])
  assert.deepEqual(saveManual({ transaction: manual, account }, 'm1', entry), [])
  assert.deepEqual(saveManual({ transaction: fromBank, account }, 't1', corrected), [])
  assert.deepEqual(deleteManual(fromBank), [])
})

test('corrigir mantém a tag, e a apagada não volta com uma correção de outro aparelho', () => {
  const tagged: Fact = { type: 'TagSet', transactionId: 'm1', accountId: 'a1', tagId: 'food' }
  const corrected = get(after([recorded(), tagged, recorded({ cents: -1650 })]), 'm1')
  assert.deepEqual([corrected.tagId, corrected.cents], ['food', -1650])
  assert.equal(get(after([recorded(), ...deleteManual(manual), recorded({ cents: -1650 })]), 'm1').removed, true)
})

test('a leitura do banco não apaga a criada à mão', () => {
  const snapshot = {
    account,
    balance: { day: '2026-12-20', cents: 0 },
    transactions: [{ ...fromBank, day: '2026-12-01' }],
    complete: true,
  }
  const facts = reconcile({ account, transactions: [manual] }, snapshot)
  assert.ok(facts.every((fact) => !('transactionId' in fact) || fact.transactionId !== 'm1'))
})

test('a criada à mão não vira transferência nem entra em fatura', () => {
  const received = { ...fromBank, accountId: 'a2', cents: 1500 }
  const marked = markOwnMovements([manual, received], [account, { ...account, accountId: 'a2' }])
  assert.ok(marked.every(({ ownMovement }) => !ownMovement))
  assert.equal(billMonthOf(manual, { closeDay: 1, dueDay: 8 }), undefined)
})

test('parecem a mesma com conta e valor iguais e até cinco dias entre elas', () => {
  assert.deepEqual(twinsOf([manual, fromBank]), ['m1=t1', 't1=m1'])
  assert.deepEqual(twinsOf([manual, { ...fromBank, day: '2026-12-15' }]), ['m1=t1', 't1=m1'])
  assert.deepEqual(twinsOf([manual, { ...fromBank, day: '2026-12-16' }]), [])
  assert.deepEqual(twinsOf([manual, { ...fromBank, cents: -1501 }]), [])
  assert.deepEqual(twinsOf([manual, { ...fromBank, accountId: 'a2' }]), [])
  assert.deepEqual(twinsOf([fromBank, { ...fromBank, transactionId: 't2' }]), [])
})

test('cada uma forma um par só, com a mais próxima, em qualquer ordem', () => {
  const nearest = { ...fromBank, transactionId: 't2', day: '2026-12-10' }
  const all = [manual, fromBank, nearest]
  assert.deepEqual(twinsOf(all), ['m1=t2', 't2=m1'])
  assert.deepEqual(twinsOf([...all].reverse()), ['t2=m1', 'm1=t2'])
})

test('juntar deixa só a do banco, com a tag, o nome e o mês do dono', () => {
  const chosen: Fact[] = [
    { type: 'TagSet', transactionId: 'm1', accountId: 'a1', tagId: 'food' },
    { type: 'ReferenceMonthSet', transactionId: 'm1', accountId: 'a1', month: '2027-01' },
    { type: 'CountedAmountSet', transactionId: 'm1', accountId: 'a1', cents: -500 },
    { type: 'TransactionNoteSet', transactionId: 'm1', accountId: 'a1', note: 'Dividida' },
  ]
  const before = [recorded(), ...chosen, imported()]
  const transactions = after(before)
  const facts = mergeManual(transactions.get('m1'), transactions.get('t1'))
  const joined = after([...before, ...facts])
  assert.equal(get(joined, 'm1').removed, true)
  const { tagId, name, referenceMonth, description, removed, partialCents, note } = get(joined, 't1')
  assert.deepEqual([partialCents, note], [-500, 'Dividida'])
  assert.deepEqual(
    { tagId, name, referenceMonth, description, removed },
    { tagId: 'food', name: 'Feira', referenceMonth: '2027-01', description: 'PG *FEIRA', removed: false },
  )
  assert.deepEqual(mergeManual(joined.get('m1'), joined.get('t1')), [])
  // A que já substituiu uma do dono não serve de par para outra igual.
  assert.deepEqual(twinsOf([{ ...manual, transactionId: 'm2' }, get(joined, 't1')]), [])
})

test('juntar não troca o que o dono já tinha escolhido na do banco', () => {
  const chosen = { ...fromBank, tagId: 'fun', name: 'Feira de sábado', referenceMonth: '2026-11', excluded: false }
  const types = mergeManual({ ...manual, tagId: 'food', excluded: true }, chosen).map(({ type }) => type)
  assert.deepEqual(types, ['ManualTransactionDeleted', 'TransactionsMerged'])
})

test('dizer que são diferentes encerra a pergunta só daquele par', () => {
  const kept = after([recorded(), imported(), ...keepBoth(manual, fromBank), ...keepBoth(manual, fromBank)])
  assert.deepEqual(get(kept, 'm1').notSameAs, ['t1'])
  assert.deepEqual(twinsOf([...kept.values()]), [])
  assert.deepEqual(twinsOf([...kept.values(), { ...fromBank, transactionId: 't2' }]), ['m1=t2', 't2=m1'])
  assert.deepEqual(keepBoth(kept.get('m1'), kept.get('t1')), [])
})
