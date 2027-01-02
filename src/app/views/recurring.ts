import { html } from 'hono/html'
import { nameOf } from '../../domain/edits.ts'
import { countedCents } from '../../domain/month-count.ts'
import type { Account, Transaction } from '../../domain/projection.ts'
import { type Recurring, type RecurringLists, type RecurringTotal, recurringTotals } from '../../domain/recurring.ts'
import { money, monthLabel, movement } from '../format.ts'
import type { Fragment } from '../stream.ts'
import { accountOrigin } from './account-origin.ts'
import { commandInput, NEW_COMMAND } from './command.ts'
import { mainClass } from './layout.ts'
import { SEGMENTS } from './segment.ts'
import { bankAmount } from './transaction-list.ts'

type Tab = 'history' | 'recurring'
const TABS: { tab: Tab; href: string; label: string }[] = [
  { tab: 'history', href: '/transactions', label: 'Histórico' },
  { tab: 'recurring', href: '/transactions/recurring', label: 'Recorrentes' },
]

/** O título de Transações, com as duas abas dela. `action` é o botão da aba. */
export const transactionsHeading = (current: Tab, action: Fragment | '' = '') =>
  html`<div class="flex flex-wrap items-center justify-between gap-3"><h1>Transações</h1><nav aria-label="Abas de Transações" class="${SEGMENTS}">${TABS.map(
    ({ tab, href, label }) =>
      html`<a href="${href}" ${tab === current ? html`aria-current="page"` : ''} class="grid min-h-10 place-items-center px-3 text-sm focus-visible:-outline-offset-3 ${tab === current ? 'bg-ink font-semibold text-on-ink' : 'hover:bg-panel'}">${label}</a>`,
  )}</nav>${action}</div>`

export type RecurringData = RecurringLists & { accounts: Account[] }

/** O nome da transação. Tocar em qualquer parte do que o envolve abre a folha dela. */
const sheetButton = (transaction: Transaction) =>
  html`<button type="button" value="${transaction.transactionId}" class="block max-w-full cursor-pointer truncate text-left font-medium after:absolute after:inset-0" data-on:click="@get('/transactions/sheet?id=' + encodeURIComponent(el.value))">${nameOf(transaction)}</button>`

/** Quanto dela conta no mês, como na lista de transações. */
function chargeAmount(latest: Transaction) {
  const cents = countedCents(latest)
  return html`${bankAmount(latest, cents)}${movement(cents, latest.currency)}`
}

function statusText({ latest, status, usualDay }: Recurring) {
  if (status === 'came') return `✓ Veio no dia ${Number(latest.day.slice(8))}`
  if (status === 'expected') return `Vem no dia ${usualDay}`
  return status === 'late' ? 'Ainda não veio' : `Última em ${monthLabel(latest.day.slice(0, 7)).toLowerCase()}`
}

function row(each: Recurring, accounts: Account[]) {
  const { latest, usualDay, status, rise } = each
  const { accountId, currency } = latest
  const account = accounts.find((known) => known.accountId === accountId)
  return html`<li class="recurring relative flex items-center gap-4 border-b border-line px-4 py-3 last:border-0 hover:bg-surface" data-status="${status}"><div class="min-w-0 flex-1">${sheetButton(latest)}
<p class="truncate text-sm text-muted">Todo dia ${usualDay}, ${accountOrigin(account)}</p></div>
<div class="shrink-0 text-right"><p class="text-bad tabular-nums">${chargeAmount(latest)}</p><p class="text-sm text-muted">${statusText(each)}</p>${rise ? html`<p class="text-sm font-medium text-bad tabular-nums">Subiu ${money(rise, currency)}</p>` : ''}</div></li>`
}

function totals({ currency, all, came, missing }: RecurringTotal) {
  const part = (label: string, cents: number) =>
    html`<div><dt class="text-sm text-muted">${label}</dt><dd class="font-semibold tabular-nums">${money(cents, currency)}</dd></div>`
  return html`<dl class="flex flex-wrap items-end gap-x-8 gap-y-3"><div class="max-sm:w-full"><dt class="text-sm text-muted">Somam por mês</dt><dd class="text-3xl font-semibold text-bad tabular-nums [font-stretch:115%]">${money(all, currency)}</dd></div>${part('Já veio neste mês', came)}${part('Falta vir', missing)}</dl>`
}

/** Um gasto que parece se repetir. Só vai para a lista se o dono disser que sim. */
function suggestion({ latest, usualDay, count }: Recurring, accounts: Account[]) {
  const { transactionId, accountId } = latest
  const account = accounts.find((known) => known.accountId === accountId)
  return html`<li class="suggestion border-b border-line px-4 py-3 last:border-0"><div class="relative flex items-center gap-4"><div class="min-w-0 flex-1">${sheetButton(latest)}
<p class="truncate text-sm text-muted">${count} meses seguidos, dia ${usualDay}, ${accountOrigin(account)}</p></div><p class="shrink-0 text-bad tabular-nums">${chargeAmount(latest)}</p></div>
<form autocomplete="off" class="mt-2 flex gap-2" data-on:submit="${NEW_COMMAND}; @post('/transactions/recurring', {contentType: 'form'})">${commandInput}<input type="hidden" name="transactionId" value="${transactionId}"><input type="hidden" name="from" value="suggestions"><button name="recurring" value="1" class="button-quiet">É recorrente</button><button name="recurring" value="" class="button-quiet border-0">Não é</button></form></li>`
}

export function recurringPage({ confirmed, suggested, accounts }: RecurringData) {
  const list = confirmed.length
    ? html`<section id="recurring-totals" class="panel mt-4 space-y-4">${recurringTotals(confirmed).map(totals)}</section>
<ul id="recurring-list" aria-label="Gastos recorrentes" class="panel mt-4 overflow-hidden p-0">${confirmed.map((each) => row(each, accounts))}</ul>`
    : html`<p id="no-recurring" class="panel mt-4 text-muted">Nenhum gasto recorrente ainda. Para marcar um, abra a transação e use “Recorrente”.</p>`
  const suggestions = suggested.length
    ? html`<section id="suggestions" class="mt-8"><h2>Sugestões</h2><p class="mt-1 text-sm text-muted">Vieram uma vez por mês, com o mesmo nome. Só entram na lista e na soma se você confirmar.</p>
<ul class="panel mt-3 overflow-hidden p-0">${suggested.map((each) => suggestion(each, accounts))}</ul></section>`
    : ''
  return html`<main id="recurring" class="${mainClass}">${transactionsHeading('recurring')}
${list}
${suggestions}</main>`
}
