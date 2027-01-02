import type { Fact } from './events.ts'
import { countedCents } from './month-count.ts'
import type { AnyTransaction, StoredTransaction, Transaction } from './projection.ts'
import type { Tag } from './tags.ts'

/** Quanto de uma transação vai para outra tag. O valor é positivo, tenha o dinheiro entrado ou saído. */
export type SplitPart = { tagId: string; cents: number }

const sizeOf = (parts: SplitPart[]) => parts.reduce((sum, { cents }) => sum + cents, 0)

export const isSplit = (value: unknown): value is SplitPart[] =>
  Array.isArray(value) &&
  value.every((part) => typeof part?.tagId === 'string' && Number.isSafeInteger(part.cents) && part.cents > 0)

/**
 * A divisão que vale. `own` é o que fica na tag da transação: o que conta no mês menos as outras partes. Ausente sem
 * divisão, sem a tag ou quando as partes não deixam nada para ela: aí tudo conta na tag da transação.
 */
export function splitOf(transaction: AnyTransaction): { own: number; parts: SplitPart[] } | undefined {
  const { split, tagId } = transaction
  if (!split || !tagId) return
  const own = Math.abs(countedCents(transaction)) - sizeOf(split)
  return own > 0 ? { own, parts: split } : undefined
}

/**
 * A transação como uma por tag, que somam o que ela conta no mês. A que não está dividida é ela mesma. O orçamento
 * escolhido só para a transação não vale nas partes: cada uma segue o da tag dela.
 */
export function partsOf(transaction: Transaction): Transaction[] {
  const split = splitOf(transaction)
  if (!split) return [transaction]
  const { split: _, budgetId: __, partialCents: ___, ...whole } = transaction
  const sign = Math.sign(whole.cents)
  return [
    { ...whole, cents: sign * split.own },
    ...split.parts.map(({ tagId, cents }) => ({ ...whole, tagId, cents: sign * cents })),
  ]
}

/** `parts` são só as outras tags. Nenhuma desfaz a divisão. Vazio quando nada muda ou elas não servem. */
export function splitTransaction(tags: Tag[], transaction: StoredTransaction | undefined, parts: SplitPart[]): Fact[] {
  if (!transaction) return []
  const { transactionId, accountId, tagId, split = [] } = transaction
  if (JSON.stringify(split) === JSON.stringify(parts)) return []
  const others = new Set(parts.map((part) => part.tagId))
  const areKnown = [...others].every((id) => id !== tagId && tags.some((tag) => tag.tagId === id))
  if (!isSplit(parts) || !areKnown || others.size !== parts.length) return []
  if (parts.length && !splitOf({ ...transaction, split: parts })) return []
  return [{ type: 'TransactionSplit', transactionId, accountId, parts }]
}
