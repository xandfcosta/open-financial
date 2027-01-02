import { renameTransaction, setNote, setReferenceMonth } from './edits.ts'
import type { Fact } from './events.ts'
import { monthChoiceOf, setCountedAmount, setMonthChoice } from './month-count.ts'
import type { StoredTransaction } from './projection.ts'
import type { SplitPart } from './split.ts'

/** O que o dono escolheu numa transação. Ausente é sem escolha. */
export type OwnerChoices = {
  /** O nome que ele deu. O do banco continua em `description`. */
  name?: string
  /** O que ele anotou sobre ela. */
  note?: string
  /** Quanto dela conta no mês, se não for o valor todo. Leia por `countedCents`. */
  partialCents?: number
  /** O mês em que conta, se ele escolheu um. Leia por `monthOf`. */
  referenceMonth?: string
  tagId?: string
  /** Quanto dela vai para outras tags. Leia por `partsOf`: ele ignora a divisão que não cabe mais no valor. */
  split?: SplitPart[]
  /** O orçamento escolhido só para ela. Sem ele, vale o da tag. */
  budgetId?: string
  /** Fora das contas do mês. */
  excluded?: boolean
  /** Só com `excluded`: fora da lista e dos orçamentos, mas pesa no que sobra. Leia por `carriedCents`. */
  hidden?: boolean
}

/** O que o fato muda nas escolhas. Ausente se ele não é uma escolha numa transação. */
export function choiceMade(fact: Fact): OwnerChoices | undefined {
  if (fact.type === 'TagSet') return { tagId: fact.tagId ?? undefined }
  if (fact.type === 'TransactionSplit') return { split: fact.parts.length ? fact.parts : undefined }
  if (fact.type === 'TransactionBudgetSet') return { budgetId: fact.budgetId ?? undefined }
  if (fact.type === 'MonthCountSet') return { excluded: !fact.counts, hidden: false }
  if (fact.type === 'TransactionHidden') return { excluded: true, hidden: true }
  if (fact.type === 'TransactionRenamed') return { name: fact.name ?? undefined }
  if (fact.type === 'ReferenceMonthSet') return { referenceMonth: fact.month ?? undefined }
  if (fact.type === 'CountedAmountSet') return { partialCents: fact.cents ?? undefined }
  if (fact.type === 'TransactionNoteSet') return { note: fact.note ?? undefined }
}

type Carry = (from: StoredTransaction, to: StoredTransaction) => Fact[]
/**
 * Como cada escolha passa para a transação que fica no lugar desta, sem trocar o que o dono já escolheu nela. Tem todas:
 * sem isso, a escolha nova se perderia quando o banco trocasse o ID.
 */
const CARRY: Record<keyof OwnerChoices, Carry> = {
  tagId: ({ tagId, split }, to) => {
    if (!tagId || to.tagId) return []
    const { transactionId, accountId } = to
    const facts: Fact[] = [{ type: 'TagSet', transactionId, accountId, tagId }]
    if (split) facts.push({ type: 'TransactionSplit', transactionId, accountId, parts: split })
    return facts
  },
  // Passa com `tagId`: a divisão só faz sentido com a tag que fica com o resto.
  split: () => [],
  budgetId: ({ budgetId }, to) =>
    budgetId && !to.budgetId
      ? [{ type: 'TransactionBudgetSet', transactionId: to.transactionId, accountId: to.accountId, budgetId }]
      : [],
  excluded: (from, to) =>
    from.excluded !== undefined && to.excluded === undefined ? setMonthChoice(to, monthChoiceOf(from)) : [],
  // Passa com `excluded`: são a mesma pergunta.
  hidden: () => [],
  name: ({ name }, to) => (name && !to.name ? renameTransaction(to, name) : []),
  referenceMonth: ({ referenceMonth }, to) =>
    referenceMonth && !to.referenceMonth ? setReferenceMonth(to, referenceMonth) : [],
  partialCents: ({ partialCents }, to) =>
    partialCents && !to.partialCents ? setCountedAmount(to, Math.abs(partialCents)) : [],
  note: ({ note }, to) => (note && !to.note ? setNote(to, note) : []),
}
export const CHOICES = Object.keys(CARRY) as (keyof OwnerChoices)[]

/** O dono mudou algo nela? */
export const hasChoices = (transaction: StoredTransaction) =>
  CHOICES.some((choice) => transaction[choice] !== undefined)

/** Leva a `to` o que o dono escolheu em `from`, menos onde ele já tinha escolhido nela. */
export const carryChoices: Carry = (from, to) => CHOICES.flatMap((choice) => CARRY[choice](from, to))
