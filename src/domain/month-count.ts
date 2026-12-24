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

/** Um gasto que conta no mês e ainda não tem tag. */
export const needsTag = ({ cents, tagId, excluded }: Transaction) => cents < 0 && !tagId && !excluded

export type MonthTotal = { currency: string; in: number; out: number }
/** O que entrou e o que saiu, por moeda, em centavos positivos. Só o que conta no mês. */
export function monthTotals(transactions: Transaction[]): MonthTotal[] {
  const totals = new Map<string, MonthTotal>()
  for (const { cents, currency, excluded } of transactions) {
    if (excluded) continue
    const total = totals.get(currency) ?? { currency, in: 0, out: 0 }
    if (cents > 0) total.in += cents
    else total.out -= cents
    totals.set(currency, total)
  }
  return [...totals.values()]
}
