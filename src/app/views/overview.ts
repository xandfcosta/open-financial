import { html } from 'hono/html'
import { gather, type InvestmentGroup, sumOfGroups } from '../../domain/investments.ts'
import type { MonthSummary, NetWorth, TagSpent } from '../../domain/month-summary.ts'
import type { Account } from '../../domain/projection.ts'
import { money, monthLabel } from '../format.ts'
import type { Fragment } from '../stream.ts'
import { type BudgetData, foreignNote, monthNav, monthResult, outsidePanels, type ShownMonth } from './budgets.ts'
import { investmentCount } from './investments.ts'
import { mainClass } from './layout.ts'
import { budgetPanel, historyPanel, spendingCalendar, tagPanel } from './month-panels.ts'
import { type TransactionListData, transactionTable } from './transaction-list.ts'

export type OverviewData = BudgetData &
  ShownMonth & {
    accounts: Account[]
    investments: InvestmentGroup[]
    worth: NetWorth[]
    /** Falso no mês em que o banco não mostrou nenhuma transação. */
    hasTransactions: boolean
    byDay: Map<string, number>
    byTag: TagSpent[]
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

const accountRow = (
  account: Account,
) => html`<li class="border-b border-line last:border-0"><a class="flex items-baseline justify-between gap-4 py-3 hover:underline" href="/transactions?account=${encodeURIComponent(account.accountId)}">
<span class="min-w-0"><span class="block truncate">${account.name}</span><span class="block truncate text-sm text-muted">${account.institution}</span></span>
<span class="shrink-0 tabular-nums">${account.balance ? money(account.balance.cents, account.currency) : '—'}</span></a></li>`

/** `name` é a classe que diz qual total é este. */
const signedTotal = (cents: number, currency: string, name: string) =>
  html`<p class="${name} font-semibold tabular-nums ${cents < 0 ? 'text-bad' : 'text-good'}">${money(cents, currency)}</p>`

const accountGroup = (title: string, accounts: Account[], totals: Fragment[]) =>
  accounts.length
    ? html`<section><div class="flex items-baseline justify-between gap-4 border-b border-line pb-2"><h3 class="font-medium">${title}</h3><div class="text-right">${totals}</div></div><ul>${accounts.map(accountRow)}</ul></section>`
    : ''

/** Uma linha por banco e moeda: a lista inteira está na tela de investimentos. */
function investmentGroup(groups: InvestmentGroup[], worth: NetWorth[]) {
  if (!groups.length) return ''
  const banks = gather(groups, ({ connectionId, currency }) => connectionId + ' ' + currency)
  const row = (found: InvestmentGroup[]) => {
    const [{ institution, currency }] = found
    const count = found.reduce((sum, { investments }) => sum + investments.length, 0)
    const cents = sumOfGroups(found)
    return html`<li class="border-b border-line last:border-0"><a class="flex items-baseline justify-between gap-4 py-3 hover:underline" href="/investments"><span class="min-w-0"><span class="block truncate">${institution}</span><span class="block truncate text-sm text-muted">${investmentCount(count)}</span></span><span class="shrink-0 tabular-nums">${money(cents, currency)}</span></a></li>`
  }
  const totals = worth
    .filter(({ invested }) => invested)
    .map(
      ({ invested, currency }) =>
        html`<p class="invested font-semibold tabular-nums text-saved">${money(invested, currency)}</p>`,
    )
  return html`<section><div class="flex items-baseline justify-between gap-4 border-b border-line pb-2"><h3 class="font-medium">Investimentos</h3><div class="text-right">${totals}</div></div><ul>${banks.map(row)}</ul></section>`
}

/** O que há agora, seja qual for o mês na tela. */
function worthPanel({ accounts: unsorted, investments, worth }: OverviewData) {
  const accounts = [...unsorted].sort(
    (a, b) => a.institution.localeCompare(b.institution) || a.name.localeCompare(b.name),
  )
  const ofKind = (kind: Account['kind']) => accounts.filter((account) => account.kind === kind)
  const totalsOf = (kind: Account['kind']) =>
    worth
      .filter(({ currency }) => ofKind(kind).some((account) => account.currency === currency))
      .map((sum) => signedTotal(sum[kind], sum.currency, kind === 'bank' ? 'total' : 'debt'))
  return html`<section id="net-worth" class="panel mt-4"><div class="flex items-start justify-between gap-4"><div><h2>Patrimônio</h2><p class="text-sm text-muted">${investments.length ? 'Contas e investimentos menos cartões' : 'Contas menos cartões'}, agora.</p></div><div class="shrink-0 text-right text-lg">${worth.map(({ total, currency }) => signedTotal(total, currency, 'worth'))}</div></div>
<a class="link mt-2 inline-block text-sm" href="/accounts">Ver contas e cartões</a>
<div class="mt-4 grid grid-cols-1 items-start gap-x-8 gap-y-6 md:grid-cols-2">${accountGroup('Contas', ofKind('bank'), totalsOf('bank'))}${accountGroup('Cartões', ofKind('credit'), totalsOf('credit'))}${investmentGroup(investments, worth)}</div></section>`
}

export const recentSection = (recent: TransactionListData) =>
  recent.transactions.length
    ? html`<section id="recent" class="mt-8"><div class="flex items-baseline justify-between"><h2>Últimas transações</h2><a class="link text-sm" href="/transactions">Ver todas</a></div>
${transactionTable(recent)}</section>`
    : html`<section id="recent" hidden></section>`

function monthSections(data: OverviewData) {
  const { month, today, budget, recent, byDay, byTag } = data
  return html`${monthResult(data)}
${outsidePanels(budget, month)}
<div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">${spendingCalendar({ month, today, spent: byDay })}${tagPanel({ month, tags: recent.tags, spent: byTag })}</div>
${budgetPanel(month, budget.lines)}
${foreignNote(budget.foreign)}`
}

/** No lugar das somas, que seriam todas zero. */
function emptyMonth(data: OverviewData) {
  const { month, accounts, hasBanks } = data
  const next = hasBanks
    ? 'Sincronize para buscar o que há de novo, ou escolha outro mês.'
    : 'Conecte ao Pluggy para trazer suas contas e transações.'
  const title = accounts.length
    ? `Nenhuma transação em ${monthLabel(month).toLowerCase()}`
    : 'Suas contas aparecem aqui'
  return html`<section id="empty-month" class="panel mt-4"><h2>${title}</h2><p class="mt-1 text-muted">${next}</p>${hasBanks ? '' : html`<a class="button mt-4" href="/settings">Conectar ao Pluggy</a>`}</section>`
}

export function overview(data: OverviewData) {
  const { accounts, investments, history, recent, hasTransactions } = data
  return html`<main id="overview" class="${mainClass}">
<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><h1>Início</h1>${accounts.length ? monthNav('/', data) : ''}</div>
${hasTransactions ? monthSections(data) : emptyMonth(data)}
${historyPanel(history)}
${accounts.length || investments.length ? worthPanel(data) : ''}
${recentSection(recent)}
${openingSync(data)}
</main>`
}
