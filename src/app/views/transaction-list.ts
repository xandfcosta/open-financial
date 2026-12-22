import { html } from 'hono/html'
import type { Account, Transaction } from '../../domain/projection.ts'
import { dayLabel, movement } from '../format.ts'

const transactionRow = (
  transaction: Transaction,
  account?: Account,
) => html`<li class="transaction flex items-baseline justify-between gap-4 border-b border-line py-3">
<div class="min-w-0"><p class="truncate">${transaction.description}</p>
<p class="truncate text-sm text-muted">${account?.name ?? 'Conta'}${transaction.pending ? ' · pendente' : ''}</p></div>
<p class="shrink-0 tabular-nums ${transaction.cents > 0 ? 'text-income' : ''}">${movement(transaction.cents, transaction.currency)}</p></li>`

/** Lista já ordenada por dia, com um cabeçalho a cada dia novo. */
export function transactionList(transactions: Transaction[], accounts: Account[]) {
  const byId = new Map(accounts.map((account) => [account.accountId, account]))
  const days = new Map<string, Transaction[]>()
  for (const transaction of transactions) {
    const sameDay = days.get(transaction.day)
    if (sameDay) sameDay.push(transaction)
    else days.set(transaction.day, [transaction])
  }
  return html`${[...days].map(
    ([
      day,
      items,
    ]) => html`<section class="mt-6"><h3 class="border-b border-line pb-2 text-sm font-medium text-muted">${dayLabel(day)}</h3>
<ul>${items.map((transaction) => transactionRow(transaction, byId.get(transaction.accountId)))}</ul></section>`,
  )}`
}
