import { html } from 'hono/html'
import { type Budgets, isSaved } from '../../domain/budgets.ts'
import { shiftMonth } from '../../domain/day.ts'
import { monthTotals, needsTag } from '../../domain/month-count.ts'
import type { Transaction } from '../../domain/projection.ts'
import { filterTransactions, NO_TAG, type TransactionFilter } from '../../domain/transaction-filter.ts'
import { money, monthLabel } from '../format.ts'
import { lineIcon } from './icons.ts'
import { mainClass } from './layout.ts'
import { type TransactionListData, transactionList } from './transaction-list.ts'

/** `transactions` são todas as do mês, ainda sem filtro. */
export type TransactionsData = TransactionListData & { month: string; filter: TransactionFilter }

function address(month: string, { text, accountId, tagId }: TransactionFilter) {
  const query = new URLSearchParams({ month })
  if (text) query.set('q', text)
  if (accountId) query.set('account', accountId)
  if (tagId) query.set('tag', tagId)
  return '/transactions?' + query
}

const option = (value: string, name: string, chosen: string) =>
  html`<option value="${value}" ${value === chosen ? 'selected' : ''}>${name}</option>`

/**
 * Os filtros moram no endereço, e a conexão ao vivo recomeça com eles. O Datastar não mexe no
 * formulário depois de aberto: uma atualização não apaga o que está sendo digitado.
 */
const filters = ({
  month,
  filter,
  accounts,
  tags,
}: TransactionsData) => html`<form id="filters" data-ignore-morph role="search" autocomplete="off" class="mt-4 grid grid-cols-2 gap-2 md:grid-cols-[2fr_1fr_1fr]" data-on:submit="document.activeElement.blur()" data-on:input__debounce.150ms="history.replaceState(null, '', '/transactions?' + new URLSearchParams(new FormData(el))); @get('/transactions/list' + location.search); document.getElementById('live').dispatchEvent(new CustomEvent('live'))">
<input type="hidden" name="month" value="${month}">
<input type="search" name="q" value="${filter.text}" placeholder="Buscar por nome ou tag" aria-label="Buscar por nome ou tag" class="field col-span-2 mt-0 min-h-11 md:col-span-1">
<select name="account" aria-label="Conta" class="field mt-0 min-h-11 min-w-0">${option('', 'Todas as contas', filter.accountId)}${accounts.map((account) => option(account.accountId, account.name, filter.accountId))}</select>
<select name="tag" aria-label="Tag" class="field mt-0 min-h-11 min-w-0">${option('', 'Todas as tags', filter.tagId)}${option(NO_TAG, 'Sem tag', filter.tagId)}${tags.map((tag) => option(tag.tagId, tag.name, filter.tagId))}</select></form>`

const amounts = (totals: { currency: string; cents: number }[]) =>
  totals.map(({ currency, cents }) => money(cents, currency)).join(' + ')

/** Quanto do mês ainda está sem tag, com ou sem filtro na tela. */
function untagged(month: string, transactions: Transaction[]) {
  const missing = transactions.filter(needsTag)
  if (!missing.length) return ''
  const total = amounts(monthTotals(missing).map(({ currency, out }) => ({ currency, cents: out })))
  return html`<section id="untagged" class="panel mt-4 flex items-center justify-between gap-4 py-3"><p><strong class="font-semibold">${missing.length} sem tag</strong>, somando ${total}</p>
<button type="button" id="triage" class="button shrink-0" data-on:click="@get('/transactions/sheet?triage=${month}')">Dar tags</button></section>`
}

function summary(transactions: Transaction[], budgets: Budgets) {
  const savings = monthTotals(transactions.filter((transaction) => isSaved(budgets, transaction)))
  const savedIn = (currency: string) => savings.find((total) => total.currency === currency)?.out ?? 0
  const count = transactions.length === 1 ? '1 transação' : `${transactions.length} transações`
  const amount = (label: string, cents: number, currency: string, look: string) =>
    cents ? html`<span>${label} <strong class="font-semibold ${look}">${money(cents, currency)}</strong></span>` : ''
  return html`<div id="list-summary" class="mt-4 space-y-1 px-4 text-sm text-muted tabular-nums"><p>${count}</p>${monthTotals(
    transactions,
  ).map(
    (total) =>
      html`<p class="flex flex-wrap gap-x-4">${amount('Entrou', total.in, total.currency, 'text-good')}${amount('Saiu', total.out - savedIn(total.currency), total.currency, 'text-bad')}${amount('Guardou', savedIn(total.currency), total.currency, 'text-saved')}</p>`,
  )}</div>`
}

/** O que muda com os filtros. */
export function transactionResults(data: TransactionsData) {
  const { month, filter, tags, transactions } = data
  const shown = filterTransactions(transactions, tags, filter)
  const isFiltering = Boolean(filter.text || filter.accountId || filter.tagId)
  const empty = isFiltering ? 'Nenhuma transação com esses filtros.' : 'Nenhuma transação neste mês.'
  return html`<div id="transaction-results">
<div class="mt-4 flex items-center justify-between">
<a class="button-quiet" href="${address(shiftMonth(month, -1), filter)}" aria-label="Mês anterior">${lineIcon('m14 6-6 6 6 6')}</a>
<h2 id="month">${monthLabel(month)}</h2>
<a class="button-quiet" href="${address(shiftMonth(month, 1), filter)}" aria-label="Próximo mês">${lineIcon('m10 6 6 6-6 6')}</a></div>
${untagged(month, transactions)}
${shown.length ? html`${transactionList({ ...data, transactions: shown })}${summary(shown, data.budgets)}` : html`<p class="mt-10 text-center text-muted">${empty}</p>`}
${isFiltering ? html`<p class="mt-4 text-center"><a id="clear-filters" class="link" href="/transactions?month=${month}">Limpar filtros</a></p>` : ''}</div>`
}

export const transactionsPage = (data: TransactionsData) => html`<main id="transactions" class="${mainClass}">
<h1>Transações</h1>
${filters(data)}
${transactionResults(data)}
</main>`
