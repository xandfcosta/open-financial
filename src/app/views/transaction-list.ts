import { html } from 'hono/html'
import type { Account, Transaction } from '../../domain/projection.ts'
import type { Tag } from '../../domain/tags.ts'
import { dayLabel, movement } from '../format.ts'
import type { ChangeState } from '../pending.ts'
import { changeMark } from './changes.ts'
import { tagPicker } from './tags.ts'

export type TransactionListData = {
  transactions: Transaction[]
  accounts: Account[]
  tags: Tag[]
  /** Onde está a última mudança do dono em cada transação. */
  marks?: Map<string, ChangeState>
}

const transactionRow = (
  transaction: Transaction,
  account: Account | undefined,
  { tags, marks }: TransactionListData,
) => html`<li class="transaction flex items-start justify-between gap-4 border-b border-line py-3 last:border-0">
<div class="min-w-0"><p class="truncate">${transaction.description}</p>
<p class="flex items-center gap-2 text-sm text-muted"><span class="truncate">${account?.name ?? 'Conta'}${transaction.pending ? ' · pendente' : ''}</span>${changeMark(transaction.transactionId, marks?.get(transaction.transactionId))}</p></div>
<div class="shrink-0 text-right"><p class="tabular-nums ${transaction.cents > 0 ? 'text-good' : 'text-bad'}">${movement(transaction.cents, transaction.currency)}</p>
${tagPicker(transaction, tags)}</div></li>`

/** Lista já ordenada por dia, com um cabeçalho a cada dia novo. */
export function transactionList(data: TransactionListData) {
  const { transactions, accounts } = data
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
    ]) => html`<section class="mt-4"><h3 class="px-4 pb-2 text-sm font-medium text-muted">${dayLabel(day)}</h3>
<ul class="panel py-0">${items.map((transaction) => transactionRow(transaction, byId.get(transaction.accountId), data))}</ul></section>`,
  )}`
}
