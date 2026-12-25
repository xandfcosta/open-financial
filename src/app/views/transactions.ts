import { html, raw } from 'hono/html'
import { BUDGET_CURRENCY, BUDGETS, type Budgets, budgetWith, isSaved } from '../../domain/budgets.ts'
import type { CardBill } from '../../domain/card-bills.ts'
import { daysIn, shiftMonth } from '../../domain/day.ts'
import { monthTotals, needsTag } from '../../domain/month-count.ts'
import type { Transaction } from '../../domain/projection.ts'
import {
  filterTransactions,
  isByAmount,
  type Kind,
  NO_FILTER,
  NO_TAG,
  type Order,
  sortTransactions,
  type TransactionFilter,
} from '../../domain/transaction-filter.ts'
import { dayLabel, money, monthLabel } from '../format.ts'
import type { Fragment } from '../stream.ts'
import { billState, billsAddress } from './bills.ts'
import { lineIcon } from './icons.ts'
import { mainClass } from './layout.ts'
import { COLUMNS, type TransactionListData, transactionTable } from './transaction-list.ts'

/** O que a tela mostra. Mora inteiro no endereço. */
export type TransactionsView = {
  month: string
  /** A fatura mostrada no lugar do mês, do cartão que está no filtro. Só com o mês, se ela ainda não existe. */
  bill?: CardBill | { month: string }
  filter: TransactionFilter
  order: Order
}
/** `transactions` são todas as do mês ou da fatura, ainda sem filtro. */
export type TransactionsData = TransactionListData & TransactionsView & { today: string }

const KIND_LABELS: Record<Kind, string> = {
  income: 'Entrou',
  spent: 'Gastou',
  saved: 'Guardou',
  outside: 'Fora do mês',
}
const ORDER_LABELS: Record<Order, string> = {
  newest: 'Mais novas',
  oldest: 'Mais antigas',
  largest: 'Maior valor',
  smallest: 'Menor valor',
}

const amountField = (cents: number | undefined) => (cents === undefined ? '' : String(cents / 100))

function address({ month, bill, filter, order }: TransactionsView) {
  const { text, accountId, tagId, budgetId, kind, day, min, max } = filter
  const fields = {
    month: bill ? '' : month,
    bill: bill?.month ?? '',
    q: text,
    account: accountId,
    tag: tagId,
    budget: budgetId,
    kind,
    day,
    min: amountField(min),
    max: amountField(max),
    order: order === 'newest' ? '' : order,
  }
  return '/transactions?' + new URLSearchParams(Object.entries(fields).filter(([, value]) => value))
}
/** O mês ou a fatura vizinha. O dia escolhido é de um só, e não segue para outro. */
const neighbor = ({ month, bill, filter, order }: TransactionsView, delta: number) =>
  address({
    month: shiftMonth(month, delta),
    bill: bill && { month: shiftMonth(bill.month, delta) },
    filter: { ...filter, day: '' },
    order,
  })

const option = (value: string, name: string, chosen: string) =>
  html`<option value="${value}" ${value === chosen ? 'selected' : ''}>${name}</option>`

const CLOSE_FILTERS = "document.getElementById('filter-dialog').close()"

/**
 * Os filtros moram no endereço, e a conexão ao vivo recomeça com eles. O Datastar não mexe no
 * formulário depois de aberto: uma atualização não apaga o que está sendo digitado nem fecha a folha.
 */
function filters({ month, bill, filter, order, accounts, tags }: TransactionsData) {
  const { text, accountId, tagId, budgetId, kind, day, min, max } = filter
  const labeled = (label: string, field: Fragment, look = '') =>
    html`<label class="block min-w-0 text-sm font-medium ${look}">${label}${field}</label>`
  const select = (name: string, label: string, options: Fragment) =>
    labeled(label, html`<select name="${name}" class="field">${options}</select>`)
  const amount = (name: string, label: string, cents: number | undefined) =>
    labeled(
      label,
      html`<input type="number" inputmode="decimal" min="0" step="0.01" name="${name}" value="${amountField(cents)}" placeholder="0,00" class="field">`,
    )
  return html`<form id="filters" data-ignore-morph role="search" autocomplete="off" class="mt-4 flex gap-2" data-on:submit="document.activeElement.blur(); ${raw(CLOSE_FILTERS)}" data-on:input__debounce.150ms="history.replaceState(null, '', '/transactions?' + new URLSearchParams([...new FormData(el)].filter(([, value]) => value))); @get('/transactions/list' + location.search); document.getElementById('live').dispatchEvent(new CustomEvent('live'))">
${bill ? html`<input type="hidden" name="bill" value="${bill.month}">` : html`<input type="hidden" name="month" value="${month}">`}
<input type="search" name="q" value="${text}" placeholder="Buscar por nome ou tag" aria-label="Buscar por nome ou tag" class="field mt-0 min-h-11 min-w-0 flex-1">
<button type="button" id="open-filters" class="button-quiet shrink-0" aria-haspopup="dialog" data-on:click="document.getElementById('filter-dialog').showModal()">${lineIcon('M4 7h16M7 12h10M10 17h4')}Filtros</button>
<dialog id="filter-dialog" class="sheet" aria-labelledby="filter-title" data-on:click="evt.target === el && el.close()"><div class="space-y-4">
<div class="flex items-start justify-between gap-4"><h2 id="filter-title" tabindex="-1" autofocus class="pt-2 outline-none">Filtros</h2>
<button type="button" class="button-quiet shrink-0 border-0 px-3" aria-label="Fechar" data-on:click="${raw(CLOSE_FILTERS)}">${lineIcon('m6 6 12 12M18 6 6 18')}</button></div>
<div class="grid grid-cols-2 gap-x-3 gap-y-4">
${select('account', 'Conta', html`${option('', 'Todas', accountId)}${accounts.map((account) => option(account.accountId, account.name, accountId))}`)}
${select('tag', 'Tag', html`${option('', 'Todas', tagId)}${option(NO_TAG, 'Sem tag', tagId)}${tags.map((tag) => option(tag.tagId, tag.name, tagId))}`)}
${select('budget', 'Orçamento', html`${option('', 'Todos', budgetId)}${BUDGETS.map(({ id, name }) => option(id, name, budgetId))}`)}
${select('kind', 'Tipo', html`${option('', 'Todos', kind)}${Object.entries(KIND_LABELS).map(([value, label]) => option(value, label, kind))}`)}
${amount('min', 'Valor de', min)}
${amount('max', 'Valor até', max)}
${labeled('Dia', html`<input type="date" name="day" value="${day}" ${bill ? '' : html`min="${month}-01" max="${month}-${daysIn(month)}"`} class="field">`)}
${select('order', 'Ordem', html`${Object.entries(ORDER_LABELS).map(([value, label]) => option(value === 'newest' ? '' : value, label, order === 'newest' ? '' : order))}`)}</div>
<button class="button w-full">Ver transações</button></div></dialog></form>`
}

/** O que está filtrado, em palavras. Tocar numa etiqueta tira só aquele filtro. */
function chips(data: TransactionsData) {
  const { bill, filter, accounts, tags } = data
  const { text, accountId, tagId, budgetId, kind, day, min, max } = filter
  const reais = (cents: number) => money(cents, BUDGET_CURRENCY)
  const tagName = tagId === NO_TAG ? 'Sem tag' : (tags.find((tag) => tag.tagId === tagId)?.name ?? 'Outra tag')
  const labels: Record<keyof TransactionFilter, string> = {
    text: text && `Busca: ${text}`,
    // Na fatura, o cartão já está no título, e sem ele não haveria fatura.
    accountId:
      accountId && (bill ? '' : (accounts.find((account) => account.accountId === accountId)?.name ?? 'Outra conta')),
    tagId: tagId && tagName,
    budgetId: budgetId && `Orçamento: ${budgetWith(budgetId)?.name}`,
    kind: kind && KIND_LABELS[kind],
    day: day && dayLabel(day),
    min: min === undefined ? '' : `A partir de ${reais(min)}`,
    max: max === undefined ? '' : `Até ${reais(max)}`,
  }
  const active = (Object.keys(labels) as (keyof TransactionFilter)[]).filter((key) => labels[key])
  if (!active.length) return ''
  const chip = (key: keyof TransactionFilter) =>
    html`<li class="max-w-full"><a class="filter-chip inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full border border-edge bg-panel pl-3 pr-2 text-sm hover:border-ink" href="${address({ ...data, filter: { ...filter, [key]: NO_FILTER[key] } })}"><span class="sr-only">Tirar o filtro </span><span class="truncate">${labels[key]}</span><svg viewBox="0 0 24 24" class="size-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></a></li>`
  return html`<ul id="active-filters" aria-label="Filtros ligados" class="mt-3 flex flex-wrap items-center gap-2">${active.map(chip)}<li><a id="clear-filters" class="link px-1 text-sm" href="${address({ ...data, filter: { ...NO_FILTER, accountId: bill ? accountId : '' } })}">Limpar filtros</a></li></ul>`
}

/** O título das colunas. O de data e o de valor trocam a ordem. */
function tableHeader(data: TransactionsData) {
  const { order } = data
  const sortable = (label: string, [down, up]: [Order, Order], look: string, before = '') => {
    const isActive = order === down || order === up
    const direction = order === up ? 'ascending' : 'descending'
    const arrow = order === up ? 'm7 14 5-5 5 5' : 'm7 10 5 5 5-5'
    return html`<span role="columnheader" aria-sort="${isActive ? direction : 'none'}" class="${look}">${before}<a class="inline-flex items-center gap-1 hover:text-ink ${isActive ? 'text-ink' : ''}" href="${address({ ...data, order: order === down ? up : down })}">${label}${isActive ? html`<svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="${arrow}"/></svg>` : ''}</a></span>`
  }
  const column = (label: string) => html`<span role="columnheader">${label}</span>`
  return html`<div role="rowgroup" class="max-lg:hidden"><div role="row" class="mx-4 grid items-center py-2.5 text-sm font-medium text-muted ${COLUMNS}">${sortable('Data', ['newest', 'oldest'], 'flex justify-between', 'Transação')}${column('Tag')}${column('Orçamento')}${column('Conta')}${sortable('Valor', ['largest', 'smallest'], 'text-right')}</div></div>`
}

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
  return html`<div id="list-summary" class="mt-4 flex flex-wrap gap-x-4 gap-y-1 px-4 text-sm text-muted tabular-nums"><p>${count}</p>${monthTotals(
    transactions,
  ).map(
    (total) =>
      html`<p class="flex flex-wrap gap-x-4">${amount('Entrou', total.in, total.currency, 'text-good')}${amount('Gastou', total.out - savedIn(total.currency), total.currency, 'text-bad')}${amount('Guardou', savedIn(total.currency), total.currency, 'text-saved')}</p>`,
  )}</div>`
}

/** O que a tela mostra, com as setas para o vizinho. Numa fatura, também o total, que não muda com os filtros. */
function period(data: TransactionsData) {
  const { month, bill, filter, accounts, today } = data
  const card = accounts.find(({ accountId }) => accountId === filter.accountId)
  const arrow = (delta: number, label: string, icon: string) =>
    html`<a class="button-quiet" href="${neighbor(data, delta)}" aria-label="${label}">${lineIcon(icon)}</a>`
  const title = bill ? 'Fatura de ' + monthLabel(bill.month).toLowerCase() : monthLabel(month)
  const about =
    bill &&
    card &&
    html`<p id="bill-summary" class="mt-2 text-center text-sm text-muted">${'status' in bill ? html`<strong class="text-base font-semibold text-ink tabular-nums">${money(bill.cents, card.currency)}</strong><br>${billState(bill, today)}<br>` : ''}<a class="link" href="${billsAddress(card.accountId)}">Todas as faturas de ${card.name}</a></p>`
  return html`<div class="mt-4 flex items-center justify-between gap-2">
${arrow(-1, bill ? 'Fatura anterior' : 'Mês anterior', 'm14 6-6 6 6 6')}
<h2 id="month" class="text-center">${title}</h2>
${arrow(1, bill ? 'Próxima fatura' : 'Próximo mês', 'm10 6 6 6-6 6')}</div>${about ?? ''}`
}

/** O que muda com os filtros. */
export function transactionResults(data: TransactionsData) {
  const { month, bill, filter, order, transactions, budgets } = data
  const found = filterTransactions(transactions, data, filter)
  const nothing = bill ? 'Nenhuma transação nesta fatura.' : 'Nenhuma transação neste mês.'
  const table = transactionTable(
    { ...data, transactions: sortTransactions(found, order) },
    { header: tableHeader(data), isByAmount: isByAmount(order) },
  )
  return html`<div id="transaction-results">
${chips(data)}
${period(data)}
${bill ? '' : untagged(month, transactions)}
${found.length ? html`${summary(found, budgets)}${table}` : html`<p class="mt-10 text-center text-muted">${transactions.length ? 'Nenhuma transação com esses filtros.' : nothing}</p>`}</div>`
}

export const transactionsPage = (data: TransactionsData) => html`<main id="transactions" class="${mainClass}">
<h1>Transações</h1>
${filters(data)}
${transactionResults(data)}
</main>`
