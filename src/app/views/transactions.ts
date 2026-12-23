import { html } from 'hono/html'
import { shiftMonth } from '../../domain/day.ts'
import type { Account, Transaction } from '../../domain/projection.ts'
import type { Tag } from '../../domain/tags.ts'
import { monthLabel } from '../format.ts'
import { mainClass } from './layout.ts'
import { liveAttributes } from './live.ts'
import { transactionList } from './transaction-list.ts'

function address(month: string, accountId?: string) {
  const query = new URLSearchParams({ month })
  if (accountId) query.set('account', accountId)
  return '/transactions?' + query
}

function chip(label: string, href: string, current: boolean) {
  const state = current ? 'border-brand bg-brand text-white' : 'border-line bg-panel hover:border-accent'
  return html`<a href="${href}" ${current ? html`aria-current="true"` : ''} class="inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-medium ${state}">${label}</a>`
}

export function transactionsPage({
  month,
  accountId,
  accounts,
  transactions,
  tags,
  revision,
}: {
  month: string
  accountId?: string
  accounts: Account[]
  transactions: Transaction[]
  tags: Tag[]
  /** Ausente quando não há outros aparelhos para acompanhar. */
  revision?: number
}) {
  return html`<main id="transactions" class="${mainClass}" ${liveAttributes(revision)}>
<h1 class="text-2xl font-semibold tracking-tight">Transações</h1>
<nav aria-label="Conta" class="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
${chip('Todas', address(month), !accountId)}${accounts.map((account) => chip(account.name, address(month, account.accountId), account.accountId === accountId))}</nav>
<div class="mt-4 flex items-center justify-between">
<a class="button-quiet" href="${address(shiftMonth(month, -1), accountId)}" aria-label="Mês anterior">←</a>
<h2 id="month" class="font-semibold">${monthLabel(month)}</h2>
<a class="button-quiet" href="${address(shiftMonth(month, 1), accountId)}" aria-label="Próximo mês">→</a></div>
${transactions.length ? transactionList(transactions, accounts, tags) : html`<p class="mt-10 text-center text-muted">Nenhuma transação neste mês.</p>`}
</main>`
}
