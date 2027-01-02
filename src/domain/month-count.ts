import type { Fact } from './events.ts'
import type { AnyTransaction, StoredTransaction, Transaction } from './projection.ts'

/**
 * O que a transação faz no mês. `count` entra em tudo. `hide` sai da lista, do que entrou e gastou e dos orçamentos, mas
 * pesa no que sobra. `ignore` não entra em conta nenhuma.
 */
export const MONTH_CHOICES = ['count', 'hide', 'ignore'] as const
export type MonthChoice = (typeof MONTH_CHOICES)[number]
export const isMonthChoice = (value: string | undefined): value is MonthChoice =>
  MONTH_CHOICES.some((choice) => choice === value)

export function monthChoiceOf({ excluded, hidden }: AnyTransaction): MonthChoice {
  if (!excluded) return 'count'
  return hidden ? 'hide' : 'ignore'
}

/**
 * Vazio quando a escolha já era essa. Mandar contar vira evento mesmo sem escolha anterior: é assim que o dono corrige o
 * que o app reconheceu por engano.
 */
export function setMonthChoice(transaction: StoredTransaction | undefined, choice: MonthChoice): Fact[] {
  if (!transaction) return []
  const { transactionId, accountId, excluded } = transaction
  if (excluded !== undefined && monthChoiceOf(transaction) === choice) return []
  if (choice === 'hide') return [{ type: 'TransactionHidden', transactionId, accountId }]
  return [{ type: 'MonthCountSet', transactionId, accountId, counts: choice === 'count' }]
}

/**
 * Quanto da transação conta nas somas do mês. O banco pode corrigir o valor depois da escolha do dono: a parte que
 * não cabe mais no valor novo deixa de valer.
 */
export function countedCents({ cents, partialCents = cents }: AnyTransaction) {
  const fits = Math.sign(partialCents) === Math.sign(cents) && Math.abs(partialCents) < Math.abs(cents)
  return fits ? partialCents : cents
}

/** Quanto dela pesa no que sobra do mês. A escondida pesa inteira: o dinheiro andou de verdade. */
export function carriedCents(transaction: Transaction) {
  if (transaction.hidden) return transaction.cents
  return transaction.excluded ? 0 : countedCents(transaction)
}

/** `size` é positivo, tenha entrado ou saído. Nulo, ou o valor todo, volta a contar inteira. Vazio se não serve. */
export function setCountedAmount(transaction: StoredTransaction | undefined, size: number | null): Fact[] {
  if (!transaction) return []
  const { transactionId, accountId, cents: whole } = transaction
  if (size !== null && (!Number.isSafeInteger(size) || size <= 0 || size > Math.abs(whole))) return []
  const cents = size === null || size === Math.abs(whole) ? null : size * Math.sign(whole)
  if ((transaction.partialCents ?? null) === cents) return []
  return [{ type: 'CountedAmountSet', transactionId, accountId, cents }]
}

/** Um gasto que conta no mês e ainda não tem tag. */
export const needsTag = ({ cents, tagId, excluded }: Transaction) => cents < 0 && !tagId && !excluded

export type MonthTotal = { currency: string; in: number; out: number }
/** O que entrou e o que saiu, por moeda, em centavos positivos. Só o que conta no mês. */
export function monthTotals(transactions: Transaction[]): MonthTotal[] {
  const totals = new Map<string, MonthTotal>()
  for (const transaction of transactions) {
    const { currency, excluded } = transaction
    if (excluded) continue
    const cents = countedCents(transaction)
    const total = totals.get(currency) ?? { currency, in: 0, out: 0 }
    if (cents > 0) total.in += cents
    else total.out -= cents
    totals.set(currency, total)
  }
  return [...totals.values()]
}
