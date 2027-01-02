import { html } from 'hono/html'
import type { MonthSummary, NetWorth } from '../../domain/month-summary.ts'
import type { Account } from '../../domain/projection.ts'
import { money, monthLabel } from '../format.ts'
import { type BudgetData, foreignNote, monthNav, monthResult, type ShownMonth, unassignedPanel } from './budgets.ts'
import { mainClass } from './layout.ts'
import { budgetPanel, historyPanel, spendingCalendar, type TagPanelData, tagPanel } from './month-panels.ts'
import { type TransactionListData, transactionTable } from './transaction-list.ts'

export type OverviewData = BudgetData &
  ShownMonth & {
    accounts: Account[]
    worth: NetWorth[]
    /** Falso no mês em que o banco não mostrou nenhuma transação. */
    hasTransactions: boolean
    byDay: Map<string, number>
    byTag: Pick<TagPanelData, 'spent' | 'income' | 'untagged'>
    history: MonthSummary[]
    recent: TransactionListData
    hasBanks: boolean
    syncOnOpen: boolean
  }

/** Sincroniza ao abrir, se estiver na hora. O resto da sincronização mora no badge do menu. */
const openingSync = ({ syncOnOpen }: OverviewData) =>
  html`<div id="opening-sync" ${syncOnOpen ? html`data-init="@post('/sync' + location.search)"` : ''}></div>`

/** Leva o dono ao Google, que volta sozinho ao Início. */
export const driveRenewal = () =>
  html`<div id="opening-sync" data-init="location.replace('/drive/connect?silent=1&amp;from=/')"></div>`

/** `name` é a classe que diz qual total é este. */
const signedTotal = (cents: number, currency: string, name: string) =>
  html`<p class="${name} font-semibold tabular-nums ${cents < 0 ? 'text-bad' : 'text-good'}">${money(cents, currency)}</p>`

const WORTH_LINES = [
  { part: 'bank', label: 'Saldo em contas', name: 'total', href: '/accounts' },
  { part: 'invested', label: 'Saldo em investimentos', name: 'invested', href: '/investments' },
  { part: 'credit', label: 'O que eu devo', name: 'debt', href: '/accounts' },
] as const

/** O que há agora, seja qual for o mês na tela. As contas, os cartões e os investimentos têm telas próprias. */
function worthPanel(worth: NetWorth[]) {
  const line = ({ part, label, name, href }: (typeof WORTH_LINES)[number]) => {
    // Uma moeda que não existe nesta parte não ganha um zero ao lado das outras.
    const present = worth.filter((sum) => sum[part])
    const shown = present.length ? present : worth.slice(0, 1)
    return html`<li class="border-b border-line last:border-0"><a class="flex min-h-12 items-center justify-between gap-4 py-2 hover:underline" href="${href}"><span>${label}</span><span class="shrink-0 text-right">${shown.length ? shown.map((sum) => signedTotal(sum[part], sum.currency, name)) : '—'}</span></a></li>`
  }
  return html`<section id="net-worth" class="panel mt-4"><div class="flex items-start justify-between gap-4"><div><h2>Patrimônio</h2><p class="text-sm text-muted">Agora, em todas as contas.</p></div><div class="shrink-0 text-right text-lg">${worth.map(({ total, currency }) => signedTotal(total, currency, 'worth'))}</div></div>
<ul class="mt-2">${WORTH_LINES.map(line)}</ul></section>`
}

export const recentSection = (recent: TransactionListData) =>
  recent.transactions.length
    ? html`<section id="recent" class="mt-8"><div class="flex items-baseline justify-between"><h2>Últimas transações</h2><a class="link text-sm" href="/transactions">Ver todas</a></div>
${transactionTable(recent)}</section>`
    : html`<section id="recent" hidden></section>`

function monthSections(data: OverviewData) {
  const { month, today, budget, recent, byDay, byTag } = data
  return html`${monthResult(data)}
${unassignedPanel(budget)}
<div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">${spendingCalendar({ month, today, spent: byDay })}${tagPanel({ month, tags: recent.tags, ...byTag })}</div>
${budgetPanel(month, budget.lines)}
${foreignNote(budget.foreign)}`
}

/** No lugar das somas, que seriam todas zero. Do mês anterior, ainda pode haver sobra. */
function emptyMonth(data: OverviewData) {
  const { month, accounts, hasBanks } = data
  const next = hasBanks
    ? 'Sincronize para buscar o que há de novo, ou escolha outro mês.'
    : 'Conecte ao Pluggy para trazer suas contas e transações.'
  const title = accounts.length
    ? `Nenhuma transação em ${monthLabel(month).toLowerCase()}`
    : 'Suas contas aparecem aqui'
  return html`${data.carry?.cents ? monthResult(data) : ''}<section id="empty-month" class="panel mt-4"><h2>${title}</h2><p class="mt-1 text-muted">${next}</p>${hasBanks ? '' : html`<a class="button mt-4" href="/settings">Conectar ao Pluggy</a>`}</section>`
}

export function overview(data: OverviewData) {
  const { accounts, worth, history, recent, hasTransactions } = data
  return html`<main id="overview" class="${mainClass}">
<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><h1>Início</h1>${accounts.length ? monthNav('/', data) : ''}</div>
${hasTransactions ? monthSections(data) : emptyMonth(data)}
${historyPanel(history)}
${accounts.length || worth.length ? worthPanel(worth) : ''}
${recentSection(recent)}
${openingSync(data)}
</main>`
}
