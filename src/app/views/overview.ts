import { html } from 'hono/html'
import type { DriveReport, SyncReport } from '../../domain/ports.ts'
import type { Account, Transaction } from '../../domain/projection.ts'
import type { Tag } from '../../domain/tags.ts'
import type { ConnectedDrive } from '../drive.ts'
import { instantLabel, money } from '../format.ts'
import { driveOverview } from './drive.ts'
import { mainClass } from './layout.ts'
import { liveAttributes } from './live.ts'
import { transactionList } from './transaction-list.ts'

export type OverviewData = {
  accounts: Account[]
  recent: Transaction[]
  tags: Tag[]
  report?: SyncReport
  hasCredential: boolean
  /** Ausente quando este aparelho não está conectado ao Drive. */
  drive?: { status: ConnectedDrive; report: DriveReport }
  syncOnOpen: boolean
  /** Ausente quando não há outros aparelhos para acompanhar. */
  revision?: number
}

export const syncProgress = (text: string) =>
  html`<p id="sync-progress" role="status" class="text-sm text-muted">${text}</p>`

function syncAction({ hasCredential, drive, syncOnOpen }: OverviewData) {
  const connect = hasCredential ? '' : html`<a class="button" href="/settings">Conectar ao Pluggy</a>`
  if (!hasCredential && !drive) return connect
  return html`${connect}<div data-indicator:syncing ${syncOnOpen ? html`data-init="@post('/sync')"` : ''}>
<button id="sync" class="button-quiet" data-on:click="@post('/sync')" data-indicator:syncing data-attr:disabled="$syncing">Sincronizar</button></div>`
}

function syncPanel(data: OverviewData) {
  const { report, hasCredential, drive } = data
  const never = !hasCredential && drive ? 'Nenhum banco conectado neste aparelho' : 'Ainda não sincronizado'
  return html`<section id="sync-panel" aria-label="Sincronização" class="mt-4 space-y-3 rounded-xl border border-line bg-panel p-4">
${syncProgress(report?.finishedAt ? `Atualizado em ${instantLabel(report.finishedAt)}` : never)}
${(report?.problems ?? []).map((problem) => html`<p class="problem text-sm font-medium text-warning">${problem}</p>`)}
${drive ? driveOverview(drive.status, drive.report) : ''}
${syncAction(data)}</section>`
}

function totals(accounts: Account[]) {
  const byCurrency = new Map<string, number>()
  for (const { currency, balance } of accounts)
    if (balance) byCurrency.set(currency, (byCurrency.get(currency) ?? 0) + balance.cents)
  return [...byCurrency]
}

const accountRow = (
  account: Account,
) => html`<li class="border-b border-line last:border-0"><a class="flex items-baseline justify-between gap-4 py-3 hover:text-accent" href="/transactions?account=${encodeURIComponent(account.accountId)}">
<span class="min-w-0"><span class="block truncate">${account.name}</span><span class="block truncate text-sm text-muted">${account.institution}</span></span>
<span class="shrink-0 tabular-nums">${account.balance ? money(account.balance.cents, account.currency) : '—'}</span></a></li>`

const accountGroup = (title: string, accounts: Account[]) =>
  accounts.length
    ? html`<section class="mt-8"><h2 class="font-semibold">${title}</h2><ul class="mt-2">${accounts.map(accountRow)}</ul></section>`
    : ''

const recentSection = (recent: Transaction[], accounts: Account[], tags: Tag[]) =>
  recent.length
    ? html`<section class="mt-8"><div class="flex items-baseline justify-between"><h2 class="font-semibold">Últimas transações</h2><a class="text-sm font-medium text-accent hover:underline" href="/transactions">Ver todas</a></div>
${transactionList(recent, accounts, tags)}</section>`
    : ''

export function overview(data: OverviewData) {
  const accounts = [...data.accounts].sort(
    (a, b) => a.institution.localeCompare(b.institution) || a.name.localeCompare(b.name),
  )
  const bank = accounts.filter((account) => account.kind === 'bank')
  const cards = accounts.filter((account) => account.kind === 'credit')
  return html`<main id="overview" class="${mainClass}" ${liveAttributes(data.revision)}>
<header class="rounded-2xl bg-brand p-6 text-white">
<h1 class="text-sm font-medium text-white/80">Saldo em contas</h1>
${
  bank.length
    ? totals(bank).map(
        ([currency, cents]) =>
          html`<p class="total mt-1 text-4xl font-semibold tracking-tight tabular-nums">${money(cents, currency)}</p>`,
      )
    : html`<p class="mt-2 text-lg">Sincronize para ver suas contas aqui.</p>`
}
</header>
${syncPanel(data)}
${accountGroup('Contas', bank)}
${accountGroup('Cartões', cards)}
${recentSection(data.recent, accounts, data.tags)}
</main>`
}
