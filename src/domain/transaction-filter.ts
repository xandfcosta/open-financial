import { needsTag } from './month-count.ts'
import type { Transaction } from './projection.ts'
import type { Tag } from './tags.ts'

/** O que o dono escolheu ver. Campo vazio não filtra. `tagId` como `NO_TAG` mostra o que falta marcar. */
export type TransactionFilter = { text: string; accountId: string; tagId: string }
export const NO_TAG = 'none'

/** Sem acento e sem diferença entre maiúscula e minúscula: "farmacia" acha "Farmácia". */
const comparable = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR')
    .trim()

/** O texto procura no nome da transação e no da tag. */
export function filterTransactions(
  transactions: Transaction[],
  tags: Tag[],
  { text, accountId, tagId }: TransactionFilter,
) {
  const wanted = comparable(text)
  const tagNames = new Map(tags.map((tag) => [tag.tagId, tag.name]))
  const hasTag = (transaction: Transaction) =>
    tagId === NO_TAG ? needsTag(transaction) : !tagId || transaction.tagId === tagId
  const hasText = (transaction: Transaction) =>
    [transaction.description, tagNames.get(transaction.tagId ?? '') ?? ''].some((name) =>
      comparable(name).includes(wanted),
    )
  return transactions.filter(
    (transaction) => (!accountId || transaction.accountId === accountId) && hasTag(transaction) && hasText(transaction),
  )
}
