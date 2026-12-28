import assert from 'node:assert/strict'
import { test } from 'node:test'
import { codeOf, readNote } from './citations.ts'
import type { Fact, LedgerEvent, TransactionDetails } from './events.ts'
import { markTwins } from './manual.ts'
import { type Account, project, type Transaction } from './projection.ts'
import { reconcile } from './reconcile.ts'
import { acceptLoss, findLost, relink } from './relinks.ts'

const account: Account = {
  accountId: 'a1',
  connectionId: 'c1',
  institution: 'Banco Inventado',
  name: 'Cartão',
  kind: 'credit',
  currency: 'BRL',
}
const details = (transactionId: string, extra: Partial<TransactionDetails> = {}): TransactionDetails => ({
  transactionId,
  accountId: 'a1',
  day: '2026-12-10',
  cents: -1500,
  currency: 'BRL',
  description: 'Livraria',
  pending: false,
  ...extra,
})
// A mais antiga que o banco mostra nunca é dada como removida.
const oldest = details('t0', { day: '2026-12-01', cents: -9900, description: 'Mercado' })
const imported = (transaction: TransactionDetails): Fact => ({ type: 'TransactionImported', ...transaction })
const tagged = (transactionId: string): Fact => ({ type: 'TagSet', transactionId, accountId: 'a1', tagId: 'fun' })
const removed = (transactionId: string): Fact => ({ type: 'TransactionRemoved', transactionId, accountId: 'a1' })
const linked: Fact = { type: 'TransactionRelinked', transactionId: 't2', accountId: 'a1', previousId: 't1' }

const inHistory = (facts: Fact[]): LedgerEvent[] =>
  facts.map((fact, index) => ({ ...fact, id: 'phone:' + index, device: 'phone', clock: index + 1, version: 1 }))
const after = (facts: Fact[]) => project(inHistory(facts)).transactions
const read = (before: Fact[], shown: TransactionDetails[], complete = true) =>
  reconcile(
    { account, transactions: [...after(before).values()] },
    { account, balance: { day: '2026-12-20', cents: 0 }, transactions: [oldest, ...shown], complete },
  ).filter(({ type }) => type !== 'BalanceRecorded' && type !== 'AccountDetailRecorded')
const lostIds = (transactions: Iterable<Transaction>) =>
  findLost([...transactions]).map(({ transaction, candidates }) => [
    transaction.transactionId,
    ...candidates.map(({ transactionId }) => transactionId),
  ])

test('a que volta igual com outro ID é ligada à antiga e fica com o que o dono tinha posto', () => {
  const choices: Fact[] = [
    tagged('t1'),
    { type: 'TransactionRenamed', transactionId: 't1', accountId: 'a1', name: 'Presente' },
    { type: 'ReferenceMonthSet', transactionId: 't1', accountId: 'a1', month: '2027-01' },
    { type: 'CountedAmountSet', transactionId: 't1', accountId: 'a1', cents: -500 },
    { type: 'TransactionNoteSet', transactionId: 't1', accountId: 'a1', note: 'Da Maria' },
    { type: 'TransactionBudgetSet', transactionId: 't1', accountId: 'a1', budgetId: 'goals' },
    { type: 'TransactionHidden', transactionId: 't1', accountId: 'a1' },
  ]
  const before = [imported(oldest), imported(details('t1', { pending: true })), ...choices]
  const facts = read(before, [details('t2')])
  assert.deepEqual(facts.slice(0, 3), [imported(details('t2')), removed('t1'), linked])
  const transactions = after([...before, ...facts])
  const { transactionId: _, removed: __, pending: ___, ...old } = after(before).get('t1') as Transaction
  assert.deepEqual(transactions.get('t2'), {
    ...old,
    transactionId: 't2',
    removed: false,
    pending: false,
    previousId: 't1',
  })
  assert.deepEqual(lostIds(transactions.values()), [])
  assert.deepEqual(read([...before, ...facts], [details('t2')]), [])
})

test('liga também a que só volta numa leitura seguinte, e a trocada mais de uma vez', () => {
  const gone = [imported(oldest), imported(details('t1')), tagged('t1'), removed('t1')]
  assert.deepEqual(read(gone, [details('t2')]), [imported(details('t2')), linked, tagged('t2')])
  const twice = [...gone, imported(details('t2')), linked, tagged('t2')]
  const facts = read(twice, [details('t3')])
  assert.deepEqual(facts.slice(2), [{ ...linked, transactionId: 't3', previousId: 't2' }, tagged('t3')])
})

test('com mais de uma igual ou com algo diferente, o app não liga: o dono diz qual é', () => {
  const before = [imported(oldest), imported(details('t1')), tagged('t1')]
  const isLinked = (facts: Fact[]) => facts.some(({ type }) => type === 'TransactionRelinked')
  assert.ok(!isLinked(read(before, [details('t2'), details('t3')])))
  assert.ok(!isLinked(read([...before, imported(details('t4'))], [details('t2')])))
  for (const extra of [{ day: '2026-12-11' }, { cents: -1501 }, { description: 'Livraria SP' }])
    assert.ok(!isLinked(read(before, [details('t2', extra)])))

  const both = [...before, ...read(before, [details('t2'), details('t3')])]
  assert.deepEqual(lostIds(after(both).values()), [['t1', 't2', 't3']])
  const transactions = after(both)
  const facts = relink(transactions.get('t1'), transactions.get('t3'))
  assert.deepEqual(facts, [{ ...linked, transactionId: 't3' }, tagged('t3')])
  const solved = after([...both, ...facts])
  assert.deepEqual(lostIds(solved.values()), [])
  assert.deepEqual(relink(solved.get('t1'), solved.get('t3')), [])
})

test('a leitura incompleta não apaga nem liga', () => {
  const before = [imported(oldest), imported(details('t1')), tagged('t1')]
  assert.deepEqual(read(before, [details('t2')], false), [imported(details('t2'))])
})

test('só oferece as parecidas, da mais parecida para a menos, e só da que tinha escolhas', () => {
  const all = [
    details('t1'),
    details('other-name', { description: 'Outra loja', day: '2026-12-11' }),
    details('other-amount', { cents: -1600 }),
    details('same', { day: '2026-12-12' }),
    details('far', { day: '2026-12-21' }),
    details('income', { cents: 1500 }),
    details('nothing-alike', { cents: -1600, description: 'Outra loja' }),
    details('other-account', { accountId: 'a2' }),
  ].map(imported)
  assert.deepEqual(lostIds(after([...all, removed('t1')]).values()), [])
  assert.deepEqual(lostIds(after([...all, tagged('t1'), removed('t1')]).values()), [
    ['t1', 'same', 'other-name', 'other-amount'],
  ])
})

test('a que o dono disse que não voltou não é mais perguntada nem ligada', () => {
  const before = [imported(oldest), imported(details('t1')), tagged('t1'), removed('t1')]
  const accepted = acceptLoss(after(before).get('t1'))
  assert.deepEqual(accepted, [{ type: 'TransactionLossAccepted', transactionId: 't1', accountId: 'a1' }])
  const transactions = after([...before, ...accepted])
  assert.deepEqual(lostIds(transactions.values()), [])
  assert.deepEqual(acceptLoss(transactions.get('t1')), [])
  assert.deepEqual(relink(transactions.get('t1'), { ...details('t2'), removed: false }), [])
  assert.deepEqual(read([...before, ...accepted], [details('t2')]), [imported(details('t2'))])
  assert.deepEqual(acceptLoss({ ...details('t3'), removed: false }), [])
})

test('eventos repetidos e fora de ordem dão o mesmo estado', () => {
  const before = [imported(oldest), imported(details('t1')), tagged('t1')]
  const events = inHistory([...before, ...read(before, [details('t2')])])
  assert.deepEqual(project([...events].reverse().concat(events)).transactions, project(events).transactions)
})

test('a citação da antiga leva à nova, e a resposta sobre repetida continua valendo', () => {
  const citing = { ...details('t9'), removed: false, note: 'Troca de #' + codeOf({ ...details('t1'), removed: true }) }
  const chain = after([
    ...[details('t1'), details('t2'), details('t3')].map(imported),
    ...[removed('t1'), removed('t2'), linked],
    { ...linked, transactionId: 't3', previousId: 't2' } as Fact,
  ])
  const [, cited] = readNote(citing, [...chain.values()]).parts
  assert.ok(typeof cited === 'object' && cited.transaction.transactionId === 't3')

  const manual: Transaction = { ...details('m1'), removed: false, manual: true, notSameAs: ['t1'] }
  const next: Transaction = { ...details('t2'), removed: false }
  assert.ok(markTwins([manual, next])[0].twin)
  assert.ok(!markTwins([manual, { ...next, previousId: 't1' }])[0].twin)
})
