import type { Fact } from './events.ts'
import type { Transaction } from './projection.ts'

/**
 * Tira a transação das contas do mês ou a devolve. Vazio quando a escolha já era essa. Mandar contar vira
 * evento mesmo sem escolha anterior: é assim que o dono corrige o que o app reconheceu por engano.
 */
export function setMonthCount(transaction: Transaction | undefined, counts: boolean): Fact[] {
  if (!transaction || transaction.excluded === !counts) return []
  const { transactionId, accountId } = transaction
  return [{ type: 'MonthCountSet', transactionId, accountId, counts }]
}

/**
 * Quanto da transação conta nas somas do mês. O banco pode corrigir o valor depois da escolha do dono: a parte que
 * não cabe mais no valor novo deixa de valer.
 */
export function countedCents({ cents, partialCents = cents }: Transaction) {
  const fits = Math.sign(partialCents) === Math.sign(cents) && Math.abs(partialCents) < Math.abs(cents)
  return fits ? partialCents : cents
}

/** `size` é positivo, tenha entrado ou saído. Nulo, ou o valor todo, volta a contar inteira. Vazio se não serve. */
export function setCountedAmount(transaction: Transaction | undefined, size: number | null): Fact[] {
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
