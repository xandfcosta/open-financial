import { type AccountDetails, byClock, type Fact, type LedgerEvent, type TransactionDetails } from './events.ts'

export type Account = AccountDetails & { balance?: { day: string; cents: number } }
export type Transaction = TransactionDetails & { removed: boolean }

export function applyToAccount(current: Account | undefined, fact: Fact): Account | undefined {
  if (fact.type === 'AccountImported') {
    const { accountId, connectionId, institution, name, kind, currency } = fact
    return { ...current, accountId, connectionId, institution, name, kind, currency }
  }
  if (fact.type === 'BalanceRecorded' && current && (!current.balance || fact.day >= current.balance.day)) {
    return { ...current, balance: { day: fact.day, cents: fact.cents } }
  }
  return current
}

export function applyToTransaction(current: Transaction | undefined, fact: Fact): Transaction | undefined {
  if (fact.type === 'TransactionImported') {
    const { transactionId, accountId, day, cents, currency, description, pending } = fact
    return { ...current, transactionId, accountId, day, cents, currency, description, pending, removed: false }
  }
  if (fact.type === 'TransactionRemoved' && current) return { ...current, removed: true }
  return current
}

/** Refaz o estado do zero. A ordem de chegada e a repetição de eventos não importam. */
export function project(events: Iterable<LedgerEvent>) {
  const unique = new Map<string, LedgerEvent>()
  for (const event of events) unique.set(event.id, event)
  const accounts = new Map<string, Account>()
  const transactions = new Map<string, Transaction>()
  for (const event of [...unique.values()].sort(byClock)) {
    if (event.type === 'AccountImported' || event.type === 'BalanceRecorded') {
      const account = applyToAccount(accounts.get(event.accountId), event)
      if (account) accounts.set(event.accountId, account)
    } else {
      const transaction = applyToTransaction(transactions.get(event.transactionId), event)
      if (transaction) transactions.set(event.transactionId, transaction)
    }
  }
  return { accounts, transactions }
}
