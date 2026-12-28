import { type Budgets, budgetOf, isSaved } from './budgets.ts'
import { needsTag } from './month-count.ts'
import type { Transaction } from './projection.ts'
import type { Tag } from './tags.ts'
import { comparable } from './text.ts'

export const NO_TAG = 'none'
/** Cada transação é de um tipo só: a escondida é `hidden`, e a que não conta, `outside`, tenha entrado ou saído. */
export const KINDS = ['income', 'spent', 'saved', 'hidden', 'outside'] as const
export type Kind = (typeof KINDS)[number]
export const isKind = (value: string | undefined): value is Kind => KINDS.some((kind) => kind === value)

/** O que o dono escolheu ver. Campo vazio não filtra. `tagId` como `NO_TAG` mostra o que falta marcar. */
export type TransactionFilter = {
  text: string
  accountId: string
  tagId: string
  budgetId: string
  kind: Kind | ''
  /** AAAA-MM-DD. */
  day: string
  /** Em centavos, sem olhar se entrou ou saiu. Os dois limites entram. */
  min: number | undefined
  max: number | undefined
  /** Mostra também o que não conta no mês e o que o dono escondeu. De início, ficam fora da lista. */
  showOutside: boolean
}
export const NO_FILTER: TransactionFilter = {
  text: '',
  accountId: '',
  tagId: '',
  budgetId: '',
  kind: '',
  day: '',
  min: undefined,
  max: undefined,
  showOutside: false,
}

function kindOf(budgets: Budgets, transaction: Transaction): Kind {
  if (transaction.excluded) return transaction.hidden ? 'hidden' : 'outside'
  if (transaction.cents >= 0) return 'income'
  return isSaved(budgets, transaction) ? 'saved' : 'spent'
}

/** O texto procura no nome da transação, no que veio do banco, na anotação e no nome da tag. */
export function filterTransactions(
  transactions: Transaction[],
  { tags, budgets }: { tags: Tag[]; budgets: Budgets },
  {
    text,
    accountId,
    tagId,
    budgetId,
    kind,
    day,
    min = 0,
    max = Number.POSITIVE_INFINITY,
    showOutside,
  }: TransactionFilter,
) {
  const wanted = comparable(text)
  const tagNames = new Map(tags.map((tag) => [tag.tagId, tag.name]))
  // A entrada não precisa de tag, e só aparece aqui quando o dono pede justamente as entradas.
  const lacksTag = (transaction: Transaction) => (kind === 'income' ? !transaction.tagId : needsTag(transaction))
  const hasTag = (transaction: Transaction) =>
    tagId === NO_TAG ? lacksTag(transaction) : !tagId || transaction.tagId === tagId
  const hasText = (transaction: Transaction) =>
    [
      transaction.name ?? '',
      transaction.description,
      transaction.note ?? '',
      tagNames.get(transaction.tagId ?? '') ?? '',
    ].some((name) => comparable(name).includes(wanted))
  // Só o que sai e conta no mês usa um orçamento: assim o total é o mesmo da tela de Orçamento.
  const hasBudget = (transaction: Transaction) =>
    !budgetId || (transaction.cents < 0 && !transaction.excluded && budgetOf(budgets, transaction)?.id === budgetId)
  const hasAmount = ({ cents }: Transaction) => Math.abs(cents) >= min && Math.abs(cents) <= max
  // Quem pede um desses tipos quer ver justamente o que a lista não mostra.
  const showsExcluded = showOutside || kind === 'outside' || kind === 'hidden'
  const isShown = (transaction: Transaction) => showsExcluded || !transaction.excluded
  return transactions.filter(
    (transaction) =>
      isShown(transaction) &&
      (!accountId || transaction.accountId === accountId) &&
      (!day || transaction.day === day) &&
      (!kind || kindOf(budgets, transaction) === kind) &&
      hasAmount(transaction) &&
      hasTag(transaction) &&
      hasBudget(transaction) &&
      hasText(transaction),
  )
}

/** O primeiro é o de sempre: do dia mais novo para o mais antigo. */
export const ORDERS = ['newest', 'oldest', 'largest', 'smallest'] as const
export type Order = (typeof ORDERS)[number]
export const isOrder = (value: string | undefined): value is Order => ORDERS.some((order) => order === value)
export const isByAmount = (order: Order) => order === 'largest' || order === 'smallest'

/** `transactions` vêm do dia mais novo para o mais antigo. Pelo valor, não importa se entrou ou saiu. */
export function sortTransactions(transactions: Transaction[], order: Order) {
  if (order === 'newest') return transactions
  if (order === 'oldest') return [...transactions].reverse()
  const direction = order === 'largest' ? -1 : 1
  return [...transactions].sort((a, b) => direction * (Math.abs(a.cents) - Math.abs(b.cents)))
}
