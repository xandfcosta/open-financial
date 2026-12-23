import { html } from 'hono/html'
import type { Account } from '../../domain/projection.ts'
import { money } from '../format.ts'
import { googleLink, waiting } from './feedback.ts'
import { mainClass } from './layout.ts'
import { type TransactionListData, transactionList } from './transaction-list.ts'

export type OverviewData = {
  accounts: Account[]
  recent: TransactionListData
  hasCredential: boolean
  hasDrive: boolean
  /** O Google não renova o acesso ao Drive sem um toque do dono. */
  needsConfirmation: boolean
  syncOnOpen: boolean
}

/** As ações da sincronização. O estado dela fica no badge do menu. */
function syncActions({ hasCredential, hasDrive, needsConfirmation, syncOnOpen }: OverviewData) {
  return html`<section id="sync-actions" aria-label="Sincronização" class="mt-4 flex flex-wrap items-center gap-2">
${needsConfirmation ? html`<p class="attention w-full text-sm">O Google pediu que você confirme o acesso ao Drive.</p>${googleLink({ id: 'confirm-drive', href: '/drive/connect?from=/', look: 'button' }, 'Confirmar acesso')}` : ''}
${hasCredential ? '' : html`<a class="button" href="/settings">Conectar ao Pluggy</a>`}
${
  hasCredential || hasDrive
    ? html`<div data-indicator:_syncing ${syncOnOpen ? html`data-init="@post('/sync')"` : ''}><button id="sync" class="button-quiet" data-on:click="@post('/sync')" data-indicator:_syncing ${waiting('_syncing', 'Sincronizar', 'Sincronizando…')}>Sincronizar</button></div>`
    : ''
}</section>`
}

/** Leva o dono ao Google, que volta sozinho ao Início. */
export const driveRenewal = () =>
  html`<section id="sync-actions" aria-label="Sincronização" class="mt-4" data-init="location.replace('/drive/connect?silent=1&amp;from=/')"><button class="button-quiet" disabled>Sincronizar</button></section>`

function totals(accounts: Account[]) {
  const byCurrency = new Map<string, number>()
  for (const { currency, balance } of accounts)
    if (balance) byCurrency.set(currency, (byCurrency.get(currency) ?? 0) + balance.cents)
  return [...byCurrency]
}

const accountRow = (
  account: Account,
) => html`<li class="border-b border-line last:border-0"><a class="flex items-baseline justify-between gap-4 py-3 hover:underline" href="/transactions?account=${encodeURIComponent(account.accountId)}">
<span class="min-w-0"><span class="block truncate">${account.name}</span><span class="block truncate text-sm text-muted">${account.institution}</span></span>
<span class="shrink-0 tabular-nums">${account.balance ? money(account.balance.cents, account.currency) : '—'}</span></a></li>`

const accountGroup = (title: string, accounts: Account[]) =>
  accounts.length
    ? html`<section class="panel"><h2>${title}</h2><ul class="mt-1">${accounts.map(accountRow)}</ul></section>`
    : ''

export const recentSection = (recent: TransactionListData) =>
  recent.transactions.length
    ? html`<section id="recent" class="mt-8"><div class="flex items-baseline justify-between"><h2>Últimas transações</h2><a class="link text-sm" href="/transactions">Ver todas</a></div>
${transactionList(recent)}</section>`
    : html`<section id="recent" hidden></section>`

export function overview(data: OverviewData) {
  const accounts = [...data.accounts].sort(
    (a, b) => a.institution.localeCompare(b.institution) || a.name.localeCompare(b.name),
  )
  const bank = accounts.filter((account) => account.kind === 'bank')
  const cards = accounts.filter((account) => account.kind === 'credit')
  return html`<main id="overview" class="${mainClass}">
<h1>Início</h1>
<section class="panel mt-4"><h2 class="text-base font-medium text-muted">Saldo em contas</h2>
${
  bank.length
    ? totals(bank).map(
        ([currency, cents]) =>
          html`<p class="total mt-1 text-4xl font-semibold tracking-tight tabular-nums [font-stretch:120%] ${cents < 0 ? 'text-bad' : 'text-good'}">${money(cents, currency)}</p>`,
      )
    : html`<p class="mt-2 text-lg">Sincronize para ver suas contas aqui.</p>`
}
</section>
${syncActions(data)}
<div class="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">${accountGroup('Contas', bank)}
${accountGroup('Cartões', cards)}</div>
${recentSection(data.recent)}
</main>`
}
