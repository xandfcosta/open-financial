import type { Fact } from './events.ts'
import type { AnyTransaction, StoredTransaction, Transaction } from './projection.ts'

export const TRANSACTION_NAME_LIMIT = 80
/** Quanto o dono digita numa descrição. */
export const NOTE_LIMIT = 300
/** O que se guarda pode ser maior: o código de uma citada passa do nome dela, se ele for curto. */
const STORED_NOTE_LIMIT = 2 * NOTE_LIMIT

/** O nome que o dono deu ou, sem ele, o que veio do banco. */
export const nameOf = ({ name, description }: AnyTransaction) => name ?? description

const dayMonth = ({ day }: AnyTransaction) => day.slice(0, 7)

/** O mês em que a transação conta se o dono não escolher outro: o da fatura, no cartão, ou o do dia. */
export const usualMonth = (transaction: Transaction) => transaction.closingMonth ?? dayMonth(transaction)

/** O mês (AAAA-MM) em que a transação conta. A que não conta em nenhum fica no do dia dela, e a escondida, no mês em que pesa. */
export const monthOf = (transaction: Transaction) =>
  transaction.excluded && !transaction.hidden
    ? dayMonth(transaction)
    : (transaction.referenceMonth ?? usualMonth(transaction))

/** Conta num mês que não é o do dia dela? */
export const isMoved = (transaction: Transaction) => monthOf(transaction) !== dayMonth(transaction)

/** As que contam no mês, e as que não contam em nenhum mas são de um dia dele. */
export const transactionsIn = (transactions: Transaction[], month: string) =>
  transactions.filter((transaction) => monthOf(transaction) === month)

/** Do primeiro ao último mês com transações. O atual sempre entra. */
export function monthRange(transactions: Transaction[], currentMonth: string) {
  const months = [currentMonth, ...transactions.map(monthOf)].sort()
  return { first: months[0], last: months[months.length - 1] }
}

/**
 * O que a lista do mês mostra: além das dele, as de um dia dele que contam em outro. Estas vêm fora das somas,
 * com o mês em `movedTo`.
 */
export const listedIn = (transactions: Transaction[], month: string): Transaction[] =>
  transactions.flatMap((transaction) => {
    if (monthOf(transaction) === month) return [transaction]
    if (dayMonth(transaction) !== month) return []
    return [{ ...transaction, excluded: true, hidden: false, movedTo: monthOf(transaction) }]
  })

/** Como o nome digitado é guardado: sem espaços sobrando e até o limite. */
export const cleanName = (typed: string) => typed.trim().replace(/\s+/g, ' ').slice(0, TRANSACTION_NAME_LIMIT)

/** Vazio quando nada muda. Um nome em branco, ou igual ao do banco, volta ao que veio dele. */
export function renameTransaction(transaction: StoredTransaction | undefined, typed: string): Fact[] {
  // O nome da criada à mão se corrige nela mesma: não há um do banco para guardar.
  if (!transaction || transaction.manual) return []
  const { transactionId, accountId, description } = transaction
  const clean = cleanName(typed)
  const name = clean && clean !== cleanName(description) ? clean : null
  if ((transaction.name ?? null) === name) return []
  return [{ type: 'TransactionRenamed', transactionId, accountId, name }]
}

/** Vazio quando nada muda. Em branco, apaga a anotação. */
export function setNote(transaction: StoredTransaction | undefined, typed: string): Fact[] {
  if (!transaction) return []
  const { transactionId, accountId } = transaction
  const note = typed.trim().slice(0, STORED_NOTE_LIMIT) || null
  if ((transaction.note ?? null) === note) return []
  return [{ type: 'TransactionNoteSet', transactionId, accountId, note }]
}

/** Põe a transação nas contas de outro mês ou, com `null`, a devolve ao de sempre. Vazio quando nada muda. */
export function setReferenceMonth(transaction: StoredTransaction | undefined, month: string | null): Fact[] {
  if (!transaction) return []
  const { transactionId, accountId } = transaction
  if ((transaction.referenceMonth ?? null) === month) return []
  return [{ type: 'ReferenceMonthSet', transactionId, accountId, month }]
}
