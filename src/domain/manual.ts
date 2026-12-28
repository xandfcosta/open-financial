import { daysApart } from './day.ts'
import { cleanName, renameTransaction, setNote, setReferenceMonth } from './edits.ts'
import type { Fact } from './events.ts'
import { monthChoiceOf, setCountedAmount, setMonthChoice } from './month-count.ts'
import type { Account, Transaction } from './projection.ts'

/** O que o dono informa numa transação criada à mão. */
export type ManualEntry = { day: string; cents: number; description: string }

const ENTRY_FIELDS = ['accountId', 'day', 'cents', 'currency', 'description'] as const

/**
 * Cria a transação ou, se `current` existe, a corrige. Vazio quando nada muda ou o que veio não serve.
 * `account` é a conta que o dono escolheu: a moeda é a dela.
 */
export function saveManual(
  { transaction: current, account }: { transaction?: Transaction; account?: Account },
  transactionId: string,
  entry: ManualEntry,
): Fact[] {
  if (!account || (current && (!current.manual || current.removed))) return []
  const description = cleanName(entry.description)
  if (!description || !Number.isSafeInteger(entry.cents) || entry.cents === 0) return []
  const { accountId, currency } = account
  const saved = { accountId, day: entry.day, cents: entry.cents, currency, description }
  if (current && ENTRY_FIELDS.every((field) => current[field] === saved[field])) return []
  return [{ type: 'ManualTransactionRecorded', transactionId, ...saved }]
}

/** Só a que o dono criou. A do banco não se apaga. */
export function deleteManual(transaction: Transaction | undefined): Fact[] {
  if (!transaction?.manual || transaction.removed) return []
  const { transactionId, accountId } = transaction
  return [{ type: 'ManualTransactionDeleted', transactionId, accountId }]
}

/** A mesma conta e o mesmo valor. O par é sempre de uma do dono com uma do banco. */
const canBeTwins = (manual: Transaction, fromBank: Transaction) =>
  Boolean(manual.manual) &&
  !fromBank.manual &&
  !fromBank.mergedWith &&
  !manual.notSameAs?.includes(fromBank.transactionId) &&
  manual.accountId === fromBank.accountId &&
  manual.currency === fromBank.currency &&
  manual.cents === fromBank.cents

/**
 * Fica a do banco. Ela recebe a tag, o nome, o mês e as outras escolhas que o dono fez na dele, menos onde ele
 * já tinha escolhido na do banco.
 */
export function mergeManual(manual: Transaction | undefined, fromBank: Transaction | undefined): Fact[] {
  if (!manual || !fromBank || manual.removed || fromBank.removed || !canBeTwins(manual, fromBank)) return []
  const { transactionId, accountId } = fromBank
  const { tagId, budgetId, excluded, referenceMonth, partialCents, note } = manual
  const facts: Fact[] = [
    ...deleteManual(manual),
    { type: 'TransactionsMerged', transactionId, accountId, manualId: manual.transactionId },
  ]
  if (tagId && !fromBank.tagId) facts.push({ type: 'TagSet', transactionId, accountId, tagId })
  if (budgetId && !fromBank.budgetId) facts.push({ type: 'TransactionBudgetSet', transactionId, accountId, budgetId })
  if (excluded !== undefined && fromBank.excluded === undefined)
    facts.push(...setMonthChoice(fromBank, monthChoiceOf(manual)))
  if (!fromBank.name) facts.push(...renameTransaction(fromBank, manual.description))
  if (referenceMonth && !fromBank.referenceMonth) facts.push(...setReferenceMonth(fromBank, referenceMonth))
  if (partialCents && !fromBank.partialCents) facts.push(...setCountedAmount(fromBank, Math.abs(partialCents)))
  if (note && !fromBank.note) facts.push(...setNote(fromBank, note))
  return facts
}

/** O dono disse que são duas compras. O app não pergunta mais deste par. */
export function keepBoth(manual: Transaction | undefined, fromBank: Transaction | undefined): Fact[] {
  if (!manual || !fromBank || !canBeTwins(manual, fromBank)) return []
  const { transactionId, accountId } = manual
  return [{ type: 'TwinDismissed', transactionId, accountId, otherId: fromBank.transactionId }]
}

/** A compra no cartão pode levar alguns dias para o banco lançar. */
const MAX_DAYS_APART = 5

type Pair = { manual: Transaction; fromBank: Transaction; days: number }
const pairKey = ({ manual, fromBank }: Pair) => manual.transactionId + ' ' + fromBank.transactionId
// A ordem não pode depender de como as transações chegaram: todo aparelho forma os mesmos pares.
function byCloseness(a: Pair, b: Pair) {
  if (a.days !== b.days) return a.days - b.days
  return pairKey(a) < pairKey(b) ? -1 : 1
}

/** Marca com `twin` a do dono e a do banco que parecem a mesma. As duas contam até ele decidir. */
export function markTwins(transactions: Transaction[]): Transaction[] {
  const pairs = transactions
    .filter(({ manual }) => manual)
    .flatMap((manual) =>
      transactions
        .filter((other) => canBeTwins(manual, other))
        .map((fromBank) => ({ manual, fromBank, days: daysApart(manual.day, fromBank.day) })),
    )
    .filter(({ days }) => days <= MAX_DAYS_APART)
    .sort(byCloseness)
  const twins = new Map<string, Transaction>()
  for (const { manual, fromBank } of pairs) {
    if (twins.has(manual.transactionId) || twins.has(fromBank.transactionId)) continue
    twins.set(manual.transactionId, fromBank)
    twins.set(fromBank.transactionId, manual)
  }
  return transactions.map((transaction) => {
    const twin = twins.get(transaction.transactionId)
    return twin ? { ...transaction, twin } : transaction
  })
}
