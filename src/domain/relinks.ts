import { daysApart } from './day.ts'
import { renameTransaction, setNote, setReferenceMonth } from './edits.ts'
import type { Fact, TransactionDetails } from './events.ts'
import { monthChoiceOf, setCountedAmount, setMonthChoice } from './month-count.ts'
import type { StoredTransaction } from './projection.ts'
import { nameKey } from './text.ts'

const CHOICES = ['tagId', 'split', 'budgetId', 'excluded', 'name', 'referenceMonth', 'partialCents', 'note'] as const
/** O dono mudou algo nela? */
const hasChoices = (transaction: StoredTransaction) => CHOICES.some((field) => transaction[field] !== undefined)

/** Leva a `to` o que o dono escolheu em `from`, menos onde ele já tinha escolhido nela. */
export function carryChoices(from: StoredTransaction, to: StoredTransaction): Fact[] {
  const { transactionId, accountId } = to
  const { tagId, split, budgetId, excluded, name, referenceMonth, partialCents, note } = from
  const facts: Fact[] = []
  if (tagId && !to.tagId) {
    facts.push({ type: 'TagSet', transactionId, accountId, tagId })
    // A divisão só faz sentido com a tag que fica com o resto.
    if (split) facts.push({ type: 'TransactionSplit', transactionId, accountId, parts: split })
  }
  if (budgetId && !to.budgetId) facts.push({ type: 'TransactionBudgetSet', transactionId, accountId, budgetId })
  if (excluded !== undefined && to.excluded === undefined) facts.push(...setMonthChoice(to, monthChoiceOf(from)))
  if (name && !to.name) facts.push(...renameTransaction(to, name))
  if (referenceMonth && !to.referenceMonth) facts.push(...setReferenceMonth(to, referenceMonth))
  if (partialCents && !to.partialCents) facts.push(...setCountedAmount(to, Math.abs(partialCents)))
  if (note && !to.note) facts.push(...setNote(to, note))
  return facts
}

const link = (previous: StoredTransaction, next: StoredTransaction): Fact[] => [
  {
    type: 'TransactionRelinked',
    transactionId: next.transactionId,
    accountId: next.accountId,
    previousId: previous.transactionId,
  },
  ...carryChoices(previous, next),
]

/** As que o banco apagou e que ainda não têm uma nova no lugar. `all` tem também as removidas. */
function unreplaced(all: StoredTransaction[]) {
  const replaced = new Set(all.map(({ previousId }) => previousId))
  return all.filter(
    ({ transactionId, removed, manual, lossAccepted }) =>
      removed && !manual && !lossAccepted && !replaced.has(transactionId),
  )
}

const looksOf = ({ day, cents, currency, description }: TransactionDetails) =>
  JSON.stringify([day, cents, currency, description])

/**
 * Liga cada transação que acabou de chegar à que o banco apagou, se são iguais em tudo menos no ID. Com mais de uma de
 * qualquer lado, o app não adivinha: quem diz é o dono. `all` são as da conta, já com as que sumiram agora.
 */
export function relinkArrived(all: StoredTransaction[], arrived: TransactionDetails[]): Fact[] {
  const lost = unreplaced(all)
  return arrived.flatMap((next) => {
    const isAlike = (other: TransactionDetails) => looksOf(other) === looksOf(next)
    const [previous, ...others] = lost.filter(isAlike)
    if (!previous || others.length || arrived.filter(isAlike).length > 1) return []
    return link(previous, { ...next, removed: false })
  })
}

/** Até quantos dias a nova pode estar da antiga: o dia pode mudar quando a compra é confirmada. */
const MAX_DAYS_APART = 10
const CANDIDATE_LIMIT = 5

/** A que o banco apagou com escolhas do dono, e as que podem ser ela, da mais parecida para a menos. */
export type LostTransaction = { transaction: StoredTransaction; candidates: StoredTransaction[] }
export function findLost(all: StoredTransaction[]): LostTransaction[] {
  const present = all.filter(({ removed, manual, previousId }) => !removed && !manual && !previousId)
  return unreplaced(all)
    .filter(hasChoices)
    .map((transaction) => {
      const { accountId, currency, cents, day, description } = transaction
      const isSameAmount = (other: StoredTransaction) => other.cents === cents
      const isSameName = (other: StoredTransaction) => nameKey(other.description) === nameKey(description)
      const difference = (other: StoredTransaction) =>
        (isSameAmount(other) ? 0 : 200) + (isSameName(other) ? 0 : 100) + daysApart(other.day, day)
      const candidates = present
        .filter(
          (other) =>
            other.accountId === accountId &&
            other.currency === currency &&
            Math.sign(other.cents) === Math.sign(cents) &&
            daysApart(other.day, day) <= MAX_DAYS_APART &&
            (isSameAmount(other) || isSameName(other)),
        )
        .sort((a, b) => difference(a) - difference(b))
        .slice(0, CANDIDATE_LIMIT)
      return { transaction, candidates }
    })
}

/** O dono disse qual é a nova. */
export function relink(previous: StoredTransaction | undefined, next: StoredTransaction | undefined): Fact[] {
  if (!previous?.removed || previous.manual || previous.lossAccepted) return []
  if (!next || next.removed || next.manual || next.previousId || next.accountId !== previous.accountId) return []
  return link(previous, next)
}

/** O dono disse que ela não voltou. O app não pergunta mais dela. */
export function acceptLoss(transaction: StoredTransaction | undefined): Fact[] {
  if (!transaction?.removed || transaction.manual || transaction.lossAccepted) return []
  const { transactionId, accountId } = transaction
  return [{ type: 'TransactionLossAccepted', transactionId, accountId }]
}
