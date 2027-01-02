import { daysApart } from './day.ts'
import type { Fact, TransactionDetails } from './events.ts'
import { carryChoices, hasChoices } from './owner-choices.ts'
import type { StoredTransaction } from './projection.ts'
import { nameKey } from './text.ts'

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
