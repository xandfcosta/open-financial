import { readNote } from './citations.ts'
import type { AnyTransaction, StoredTransaction } from './projection.ts'

/** Transações ligadas umas às outras pelas descrições, direta ou indiretamente, da mais antiga para a mais nova. */
export type LinkedGroup = {
  transactions: StoredTransaction[]
  /** As citadas que saíram da conta. Ainda juntam quem as cita, e não entram na conta do grupo. */
  gone: StoredTransaction[]
}

const byDay = (a: StoredTransaction, b: StoredTransaction) =>
  a.day + a.transactionId < b.day + b.transactionId ? -1 : Number(a !== b)

/** O grupo de cada transação ligada, pelo ID dela. `stored` tem também as removidas. */
export function linkedGroups(stored: StoredTransaction[]): Map<string, LinkedGroup> {
  const members = new Map<string, Set<StoredTransaction>>()
  const membersWith = (transaction: StoredTransaction) =>
    members.get(transaction.transactionId) ?? new Set([transaction])
  for (const citing of stored) {
    if (citing.removed || !citing.note?.includes('#')) continue
    for (const part of readNote(citing, stored).parts) {
      if (typeof part === 'string') continue
      const joined = new Set([...membersWith(citing), ...membersWith(part.transaction)])
      for (const { transactionId } of joined) members.set(transactionId, joined)
    }
  }
  const groups = new Map<string, LinkedGroup>()
  for (const joined of new Set(members.values())) {
    const all = [...joined].sort(byDay)
    const transactions = all.filter(({ removed }) => !removed)
    // Sozinha com uma que saiu da conta, não há outra para ver.
    if (transactions.length < 2) continue
    const group = { transactions, gone: all.filter(({ removed }) => removed) }
    for (const { transactionId } of transactions) groups.set(transactionId, group)
  }
  return groups
}

export type GroupTotal = { currency: string; received: number; paid: number }
/** Quanto entrou e quanto saiu, por moeda, em centavos positivos. É o valor do banco, conte ele no mês ou não. */
export function groupTotals({ transactions }: { transactions: AnyTransaction[] }): GroupTotal[] {
  const totals = new Map<string, GroupTotal>()
  for (const { currency, cents } of transactions) {
    const total = totals.get(currency) ?? { currency, received: 0, paid: 0 }
    if (cents > 0) total.received += cents
    else total.paid -= cents
    totals.set(currency, total)
  }
  return [...totals.values()]
}
