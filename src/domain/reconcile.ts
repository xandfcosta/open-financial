import { type AccountDetail, isSameDetail } from './account-detail.ts'
import { type BankBill, newBills } from './card-bills.ts'
import type { AccountDetails, Fact, TransactionDetails } from './events.ts'
import { newOperation, type Operation } from './operation.ts'
import type { Account, StoredTransaction } from './projection.ts'
import { relinkArrived } from './relinks.ts'

/** O que o banco mostra de uma conta agora. */
export type AccountSnapshot = {
  account: AccountDetails
  balance: { day: string; cents: number }
  /** Do mesmo dia do saldo. */
  detail?: AccountDetail
  transactions: TransactionDetails[]
  /** As faturas fechadas do cartão. */
  bills?: BankBill[]
  /** O mês da fatura de cada transação que o banco pôs em uma. */
  billMonths?: Map<string, string>
  /** De cada transação da conta, o tipo da operação e quem está na outra ponta. */
  operations?: Map<string, Operation>
  /** Falso quando o banco não terminou de atualizar: a ausência de algo não prova nada. */
  complete: boolean
}
export type AccountState = { account?: Account; transactions: StoredTransaction[] }

const ACCOUNT_FIELDS = ['connectionId', 'institution', 'name', 'kind', 'currency'] as const
const TRANSACTION_FIELDS = ['accountId', 'day', 'cents', 'currency', 'description', 'pending'] as const

/** Compara o que o app sabe com o que o banco mostra e devolve só as diferenças. */
export function reconcile(current: AccountState, snapshot: AccountSnapshot): Fact[] {
  const facts: Fact[] = []
  const { account, balance, detail = {} } = snapshot
  const localAccount = current.account
  const accountId = account.accountId

  if (!localAccount || ACCOUNT_FIELDS.some((field) => localAccount[field] !== account[field]))
    facts.push({ type: 'AccountImported', ...account })
  const known = localAccount?.balance
  if (!known || balance.day > known.day || (balance.day === known.day && balance.cents !== known.cents))
    facts.push({ type: 'BalanceRecorded', accountId, ...balance })
  const knownDetail = localAccount?.detail
  if (!isSameDetail(detail, knownDetail ?? {}) && (!knownDetail || balance.day >= knownDetail.day))
    facts.push({ type: 'AccountDetailRecorded', accountId, day: balance.day, detail })
  facts.push(...newBills(accountId, localAccount?.bills, snapshot.bills))

  const local = new Map(current.transactions.map((transaction) => [transaction.transactionId, transaction]))
  const seen = new Set<string>()
  let oldestDay: string | undefined
  for (const transaction of snapshot.transactions) {
    seen.add(transaction.transactionId)
    if (!oldestDay || transaction.day < oldestDay) oldestDay = transaction.day
    const existing = local.get(transaction.transactionId)
    if (!existing || existing.removed || TRANSACTION_FIELDS.some((field) => existing[field] !== transaction[field]))
      facts.push({ type: 'TransactionImported', ...transaction })
    const { transactionId } = transaction
    const month = snapshot.billMonths?.get(transactionId)
    if (month && month !== existing?.billMonth)
      facts.push({ type: 'TransactionBillRecorded', transactionId, accountId, month })
    const told = newOperation(existing, snapshot.operations?.get(transactionId))
    if (told) {
      const { operation = null, counterparty = null } = told
      facts.push({ type: 'TransactionOperationRecorded', transactionId, accountId, operation, counterparty })
    }
  }

  // O banco só mostra um período. O que é do primeiro dia dele, ou de antes, saiu da
  // janela, e não da conta.
  const isGone = ({ transactionId, day, removed, manual }: StoredTransaction) =>
    snapshot.complete && oldestDay && !removed && !manual && day > oldestDay && !seen.has(transactionId)
  const gone = new Set(current.transactions.filter(isGone))
  for (const { transactionId } of gone) facts.push({ type: 'TransactionRemoved', transactionId, accountId })

  const arrived = snapshot.transactions.filter(({ transactionId }) => !local.has(transactionId))
  const after = current.transactions.map((each) => (gone.has(each) ? { ...each, removed: true } : each))
  return [...facts, ...relinkArrived(after, arrived)]
}
