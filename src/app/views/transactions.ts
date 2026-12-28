import { html } from 'hono/html'
import { BUDGET_CURRENCY, BUDGETS, type Budgets, budgetWith, isSaved } from '../../domain/budgets.ts'
import type { CardBill } from '../../domain/card-bills.ts'
import { daysIn, shiftMonth } from '../../domain/day.ts'
import type { IgnoreSuggestion } from '../../domain/ignored-names.ts'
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
import { billState, billsAddress } from './bills.ts'
import { commandInput, NEW_COMMAND } from './command.ts'
import { addressWith, column, filterChips, filterForm, labeled, option, select, sortableColumn } from './filters.ts'
import { lineIcon } from './icons.ts'
import { mainClass } from './layout.ts'
import { transactionsHeading } from './recurring.ts'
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
export type TransactionsData = TransactionListData &
  TransactionsView & {
    today: string
    /** De todos os meses: é uma pergunta por conta, e ela some depois de respondida. */
    suggestions: IgnoreSuggestion[]
  }

const KIND_LABELS: Record<Kind, string> = {
  income: 'Entrou',
  spent: 'Gastou',
  saved: 'Guardou',
  hidden: 'Só escondidas',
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
  const { text, accountId, tagId, budgetId, kind, day, min, max, showOutside } = filter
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
    outside: showOutside && !bill ? 'show' : '',
    order: order === 'newest' ? '' : order,
  }
  return addressWith('/transactions', fields)
}
/** O mês ou a fatura vizinha. O dia escolhido é de um só, e não segue para outro. */
const neighbor = ({ month, bill, filter, order }: TransactionsView, delta: number) =>
  address({
    month: shiftMonth(month, delta),
    bill: bill && { month: shiftMonth(bill.month, delta) },
    filter: { ...filter, day: '' },
    order,
  })

/** A caixa desmarcada não vai no formulário. Quem leva a escolha é o campo escondido, ligado só sem ela. */
const hideOutsideField = (showOutside: boolean) =>
  html`<label class="col-span-2 flex min-h-11 cursor-pointer items-center gap-3"><input type="hidden" name="outside" value="show" ${showOutside ? '' : 'disabled'}><input type="checkbox" id="hide-outside" class="size-5 shrink-0 accent-ink" ${showOutside ? '' : 'checked'} data-on:input="el.previousElementSibling.disabled = el.checked">Deixar fora da lista as que não contam e as escondidas</label>`

function filters({ month, bill, filter, order, accounts, tags }: TransactionsData) {
  const { text, accountId, tagId, budgetId, kind, day, min, max, showOutside } = filter
  const amount = (name: string, label: string, cents: number | undefined) =>
    labeled(
      label,
      html`<input type="number" inputmode="decimal" min="0" step="0.01" name="${name}" value="${amountField(cents)}" placeholder="0,00" class="field">`,
    )
  return filterForm({
    path: '/transactions',
    text,
    placeholder: 'Buscar por nome ou tag',
    submit: 'Ver transações',
    hidden: bill
      ? html`<input type="hidden" name="bill" value="${bill.month}">`
      : html`<input type="hidden" name="month" value="${month}">`,
    fields: html`${select('account', 'Conta', html`${option('', 'Todas', accountId)}${accounts.map((account) => option(account.accountId, account.name, accountId))}`)}
${select('tag', 'Tag', html`${option('', 'Todas', tagId)}${option(NO_TAG, 'Sem tag', tagId)}${tags.map((tag) => option(tag.tagId, tag.name, tagId))}`)}
${select('budget', 'Orçamento', html`${option('', 'Todos', budgetId)}${BUDGETS.map(({ id, name }) => option(id, name, budgetId))}`)}
${select('kind', 'Tipo', html`${option('', 'Todos', kind)}${Object.entries(KIND_LABELS).map(([value, label]) => option(value, label, kind))}`)}
${amount('min', 'Valor de', min)}
${amount('max', 'Valor até', max)}
${labeled('Dia', html`<input type="date" name="day" value="${day}" ${bill ? '' : html`min="${month}-01" max="${month}-${daysIn(month)}"`} class="field">`)}
${select('order', 'Ordem', html`${Object.entries(ORDER_LABELS).map(([value, label]) => option(value === 'newest' ? '' : value, label, order === 'newest' ? '' : order))}`)}
${bill ? '' : hideOutsideField(showOutside)}`,
  })
}

function chips(data: TransactionsData) {
  const { bill, filter, accounts, tags } = data
  const { text, accountId, tagId, budgetId, kind, day, min, max, showOutside } = filter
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
    showOutside: showOutside && !bill ? 'Com as de fora da lista' : '',
  }
  return filterChips(
    (Object.keys(labels) as (keyof TransactionFilter)[]).map((key) => ({
      label: labels[key],
      without: address({ ...data, filter: { ...filter, [key]: NO_FILTER[key] } }),
    })),
    address({ ...data, filter: { ...NO_FILTER, accountId: bill ? accountId : '' } }),
  )
}

/** O título das colunas. O de data e o de valor trocam a ordem. */
function tableHeader(data: TransactionsData) {
  const { order } = data
  const sorted = { order, address: (next: Order) => address({ ...data, order: next }) }
  const byDay = sortableColumn<Order>({
    ...sorted,
    label: 'Data',
    first: 'newest',
    down: 'newest',
    up: 'oldest',
    look: 'flex justify-between',
    before: 'Transação',
  })
  const byAmount = sortableColumn<Order>({
    ...sorted,
    label: 'Valor',
    first: 'largest',
    down: 'largest',
    up: 'smallest',
    look: 'text-right',
  })
  return html`<div role="rowgroup" class="max-lg:hidden"><div role="row" class="mx-4 grid items-center py-2.5 text-sm font-medium text-muted ${COLUMNS}">${byDay}${column('Tag')}${column('Orçamento')}${column('Conta')}${byAmount}</div></div>`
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

/** Quantas o dono criou e o banco parece ter mandado também. */
function repeated(transactions: Transaction[]) {
  const found = transactions.filter(({ twin }) => twin)
  const [first] = found
  if (!first) return ''
  // As duas do par podem estar no mesmo mês: contam como uma dúvida só.
  const pairs = new Set(found.map(({ manual, transactionId, twin }) => (manual ? transactionId : twin?.transactionId)))
  const title = pairs.size === 1 ? '1 parece repetida' : `${pairs.size} parecem repetidas`
  return html`<section id="repeated" class="panel mt-4 flex items-center justify-between gap-4 py-3"><p><strong class="font-semibold">${title}</strong>, uma sua e uma do banco</p>
<button type="button" class="button-quiet shrink-0" value="${first.transactionId}" data-on:click="@get('/transactions/sheet?id=' + encodeURIComponent(el.value))">Conferir</button></section>`
}

/** Pergunta uma vez por conta se o que o banco aplica e resgata sozinho deve ficar escondido. */
function automatic({ suggestions, accounts }: TransactionsData) {
  return suggestions.map(({ accountId, descriptions, count }) => {
    const name = accounts.find((account) => account.accountId === accountId)?.name ?? 'Esta conta'
    const what = count === 1 ? '1 transação parece' : `${count} transações parecem`
    return html`<form class="automatic panel mt-4 py-3" data-on:submit="${NEW_COMMAND}; @post('/transactions/ignore-suggestion', {contentType: 'form'})">${commandInput}<input type="hidden" name="accountId" value="${accountId}">
<p><strong class="font-semibold">O banco aplica sozinho o dinheiro parado?</strong> ${what} aplicação ou resgate automático em ${name}. Contar esse vaivém aumenta o que entrou e o que saiu. Escondidas, elas só pesam no que sobra.</p>
<ul class="mt-1 text-sm text-muted">${descriptions.map((description) => html`<li class="break-words">${description}</li>`)}</ul>
<div class="mt-3 flex flex-wrap gap-2"><button class="button" name="choice" value="hide">Só esconder</button><button class="button-quiet" name="choice" value="count">Continuar contando</button></div></form>`
  })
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

/** Quantas ficaram fora da lista, por não contarem no mês ou por escolha do dono, com o caminho para vê-las. */
function hidden(data: TransactionsData, shown: number) {
  const filter = { ...data.filter, showOutside: true }
  const count = filterTransactions(data.transactions, data, filter).length - shown
  if (!count) return ''
  const text = count === 1 ? '1 transação está fora da lista' : `${count} transações estão fora da lista`
  return html`<p id="hidden-transactions" class="mt-3 px-4 text-sm text-muted">${text}. <a class="link" href="${address({ ...data, filter })}">Mostrar</a></p>`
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
${bill ? '' : html`${automatic(data)}${repeated(transactions)}${untagged(month, transactions)}`}
${found.length ? html`${summary(found, budgets)}${table}` : html`<p class="mt-10 text-center text-muted">${transactions.length ? 'Nenhuma transação com esses filtros.' : nothing}</p>`}
${hidden(data, found.length)}</div>`
}

const newTransactionButton = html`<button type="button" id="new-transaction" class="button" data-on:click="@get('/transactions/new')">Nova transação</button>`

export const transactionsPage = (data: TransactionsData) => html`<main id="transactions" class="${mainClass}">
${transactionsHeading('history', data.accounts.length ? newTransactionButton : '')}
${filters(data)}
${transactionResults(data)}
</main>`
