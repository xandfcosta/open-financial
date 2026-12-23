import { html } from 'hono/html'
import type { Account, Transaction } from '../../domain/projection.ts'
import type { Tag } from '../../domain/tags.ts'
import { dayLabel, movement } from '../format.ts'
import type { ChangeState } from '../pending.ts'
import { changeMark } from './changes.ts'
import { tagDot } from './tags.ts'

export type TransactionListData = {
  transactions: Transaction[]
  accounts: Account[]
  tags: Tag[]
  /** Onde está a última mudança do dono em cada transação. */
  marks?: Map<string, ChangeState>
}

function label({ tagId, cents, excluded }: Transaction, tags: Tag[]) {
  if (excluded) return html`<span class="italic">Não conta no mês</span>`
  const tag = tags.find((known) => known.tagId === tagId)
  if (tag)
    return html`<span class="shown-tag flex max-w-3/5 shrink-0 items-center gap-1.5 text-ink">${tagDot(tag)}<span class="truncate">${tag.name}</span></span>`
  return cents > 0
    ? html`<span>Entrada</span>`
    : html`<span class="shrink-0 rounded-md border border-dashed border-edge px-1.5 font-medium text-ink">Dar tag</span>`
}

/** Um toque abre a folha da transação. A que não conta no mês fica menor, recuada e riscada. */
export function transactionRow(
  transaction: Transaction,
  { accounts, tags, marks }: Omit<TransactionListData, 'transactions'>,
) {
  const { transactionId, accountId, description, cents, currency, pending, excluded } = transaction
  const account = accounts.find((known) => known.accountId === accountId)
  const amountLook = cents > 0 ? 'text-good' : 'text-bad'
  return html`<li id="transaction-${transactionId}" class="transaction border-b border-line last:border-0 ${excluded ? 'excluded pl-4 text-sm text-muted' : ''}"><button type="button" value="${transactionId}" class="grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 text-left ${excluded ? 'py-2' : 'py-3'}" data-on:click="@get('/transactions/sheet?id=' + encodeURIComponent(el.value))">
<span class="truncate ${excluded ? '' : 'font-medium'}">${description}</span><span class="text-right tabular-nums ${excluded ? 'line-through' : amountLook}">${movement(cents, currency)}</span>
<span class="col-span-2 flex items-center gap-2 text-sm text-muted">${label(transaction, tags)}${changeMark(transactionId, marks?.get(transactionId))}<span class="ml-auto min-w-12 truncate pl-2">${account?.name ?? 'Conta'}${pending ? ' · pendente' : ''}</span></span></button></li>`
}

/** Lista já ordenada por dia, com um cabeçalho a cada dia novo. */
export function transactionList(data: TransactionListData) {
  const days = new Map<string, Transaction[]>()
  for (const transaction of data.transactions) {
    const sameDay = days.get(transaction.day)
    if (sameDay) sameDay.push(transaction)
    else days.set(transaction.day, [transaction])
  }
  return html`${[...days].map(
    ([
      day,
      items,
    ]) => html`<section class="mt-4"><h3 class="px-4 pb-2 text-sm font-medium text-muted">${dayLabel(day)}</h3>
<ul class="panel py-0">${items.map((transaction) => transactionRow(transaction, data))}</ul></section>`,
  )}`
}
