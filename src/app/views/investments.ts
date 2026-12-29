import { html } from 'hono/html'
import {
  DUE_RANGES,
  type DueRange,
  filterInvestments,
  INVESTMENT_ORDERS,
  type InvestmentFilter,
  type InvestmentOrder,
  NO_INVESTMENT_FILTER,
  sortInvestments,
} from '../../domain/investment-filter.ts'
import {
  gather,
  grossOf,
  INVESTMENT_KINDS,
  type InvestmentGroup,
  type InvestmentKind,
  type InvestmentTotals,
  investmentTotals,
  sumOfGroups,
} from '../../domain/investments.ts'
import { dateLabel, money, movement } from '../format.ts'
import type { Fragment } from '../stream.ts'
import { addressWith, column, filterChips, filterForm, option, select, sortableColumn } from './filters.ts'
import { mainClass } from './layout.ts'
import { MAX_SHARES, type Share, shareChart, shareSquare } from './share-chart.ts'
import { sheet } from './sheet.ts'

export type InvestmentsData = {
  /** Todas, ainda sem filtro. */
  groups: InvestmentGroup[]
  /** O filtro e a ordem moram no endereço. */
  filter: InvestmentFilter
  order: InvestmentOrder
  today: string
  hasBanks: boolean
  /** Os bancos que esta versão do app ainda não leu, e que podem ter investimentos. */
  unread: number
}

const KIND_NAMES: Record<InvestmentKind, string> = {
  treasury: 'Tesouro Direto',
  fixed_income: 'Renda fixa',
  equity: 'Renda variável',
  fund: 'Fundos',
  retirement: 'Previdência',
  other: 'Outros',
}
const DUE_LABELS: Record<DueRange, string> = {
  month: 'Vence em até 1 mês',
  year: 'Vence depois de 1 mês e em até 1 ano',
  later: 'Vence depois de 1 ano',
  never: 'Sem vencimento',
}
const ORDER_LABELS: Record<InvestmentOrder, string> = {
  largest: 'Maior valor',
  smallest: 'Menor valor',
  soonest: 'Vence antes',
  latest: 'Vence depois',
}
export const investmentCount = (count: number) => (count === 1 ? '1 aplicação' : `${count} aplicações`)
const fullDay = (day: string) => dateLabel(Date.parse(day + 'T12:00:00Z'))
/** "15/08/2032". */
const numericDay = (day: string) => day.split('-').reverse().join('/')
const all = (groups: InvestmentGroup[]) => groups.flatMap(({ investments }) => investments)

/** Aplicado, rendeu e próximo vencimento. Fica de fora o que o banco não informou. */
function facts({ invested, gain, unknown, nextDue }: InvestmentTotals, count: number, currency: string) {
  const fact = (label: string, value: string, look = '') =>
    html`<div class="min-w-0"><dt class="text-sm text-muted">${label}</dt><dd class="font-semibold tabular-nums ${look}">${value}</dd></div>`
  const isKnown = unknown < count
  return html`<dl class="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">${isKnown ? html`${fact('Aplicado', money(invested, currency))}${fact('Rendeu', movement(gain, currency), gain < 0 ? 'text-bad' : 'text-good')}` : ''}${nextDue ? fact('Próximo vencimento', fullDay(nextDue)) : ''}</dl>
${isKnown && unknown ? html`<p class="mt-3 text-sm text-muted">${unknown === 1 ? 'Uma aplicação fica' : `${unknown} aplicações ficam`} fora de Aplicado e Rendeu: o banco não informou quanto foi aplicado.</p>` : ''}`
}

/** O que sobra depois dos impostos. Só aparece quando há imposto. */
const netNote = ({ gross, net }: InvestmentTotals, currency: string) =>
  net === gross
    ? ''
    : html`<p class="net text-sm text-muted tabular-nums">${money(net, currency)} sem os impostos, como entra no Patrimônio</p>`

function summary(groups: InvestmentGroup[], currency: string, today: string) {
  const investments = all(groups)
  const totals = investmentTotals(investments, today)
  return html`<section class="investment-total panel mt-4"><p class="text-sm text-muted">Vale hoje</p><strong class="block text-3xl font-semibold tabular-nums text-saved [font-stretch:120%]">${money(totals.gross, currency)}</strong>${netNote(totals, currency)}
${facts(totals, investments.length, currency)}</section>`
}

type View = Pick<InvestmentsData, 'filter' | 'order'>
/** Os gráficos ficam acima da lista: sem o destino, filtrar deixaria o dono no topo, sem ver o que mudou. */
const address = ({ filter: { text, kind, connectionId, due }, order }: View) =>
  addressWith('/investments', {
    q: text,
    kind,
    bank: connectionId,
    due,
    order: order === INVESTMENT_ORDERS[0] ? '' : order,
  }) + '#investment-list'

type Bank = { connectionId: string; name: string; cents: number }
/** Do maior para o menor. */
const banksOf = (groups: InvestmentGroup[]): Bank[] =>
  gather(groups, ({ connectionId }) => connectionId)
    .map((found) => ({ connectionId: found[0].connectionId, name: found[0].institution, cents: sumOfGroups(found) }))
    .sort((a, b) => b.cents - a.cents)

/** Com mais bancos do que cores, os menores viram uma fatia só. */
function bankShares(banks: Bank[], hrefOf: (connectionId: string) => string): Share[] {
  const shown = banks.length > MAX_SHARES ? banks.slice(0, MAX_SHARES - 1) : banks
  const ids = shown.map(({ connectionId }) => connectionId).sort()
  const shares: Share[] = shown.map(({ connectionId, name, cents }) => ({
    name,
    cents,
    look: ids.indexOf(connectionId),
    href: hrefOf(connectionId),
  }))
  const others = banks.slice(shown.length)
  if (others.length)
    shares.push({
      name: 'Outros bancos',
      cents: others.reduce((sum, { cents }) => sum + cents, 0),
      look: MAX_SHARES - 1,
    })
  return shares
}

const kindSquare = (kind: InvestmentKind) => shareSquare(INVESTMENT_KINDS.indexOf(kind))

/** Sempre com tudo, sem os filtros. Tocar numa fatia da legenda filtra a lista só por ela. */
function charts(groups: InvestmentGroup[], { order }: View) {
  const { currency } = groups[0]
  const only = (filter: Partial<InvestmentFilter>) => address({ filter: { ...NO_INVESTMENT_FILTER, ...filter }, order })
  const kinds = gather(groups, ({ kind }) => kind)
    .map((found): Share => {
      const { kind } = found[0]
      return {
        name: KIND_NAMES[kind],
        cents: sumOfGroups(found),
        look: INVESTMENT_KINDS.indexOf(kind),
        href: only({ kind }),
      }
    })
    .sort((a, b) => b.cents - a.cents)
  const banks = banksOf(groups)
  return html`<div class="mt-4 grid gap-4 empty:hidden lg:grid-flow-col lg:auto-cols-fr">${shareChart({ id: 'by-kind', title: 'Por tipo', center: { count: kinds.length, label: 'tipos' }, shares: kinds, currency })}${shareChart({ id: 'by-bank', title: 'Por banco', center: { count: banks.length, label: 'bancos' }, shares: bankShares(banks, (connectionId) => only({ connectionId })), currency })}</div>`
}

function filters({ groups, filter, order }: InvestmentsData) {
  const { text, kind, connectionId, due } = filter
  const kinds = INVESTMENT_KINDS.filter((each) => groups.some((group) => group.kind === each))
  return filterForm({
    path: '/investments',
    text,
    placeholder: 'Buscar por nome',
    submit: 'Ver investimentos',
    fields: html`${select('kind', 'Tipo', html`${option('', 'Todos', kind)}${kinds.map((each) => option(each, KIND_NAMES[each], kind))}`)}
${select('bank', 'Banco', html`${option('', 'Todos', connectionId)}${banksOf(groups).map((bank) => option(bank.connectionId, bank.name, connectionId))}`)}
${select('due', 'Vencimento', html`${option('', 'Todos', due)}${DUE_RANGES.map((range) => option(range, DUE_LABELS[range], due))}`)}
${select('order', 'Ordem', html`${INVESTMENT_ORDERS.map((each, index) => option(index ? each : '', ORDER_LABELS[each], order === INVESTMENT_ORDERS[0] ? '' : order))}`)}`,
  })
}

function chips({ groups, filter, order }: InvestmentsData) {
  const { text, kind, connectionId, due } = filter
  const without = (key: keyof InvestmentFilter) => address({ filter: { ...filter, [key]: '' }, order })
  const bank = groups.find((group) => group.connectionId === connectionId)?.institution ?? 'Outro banco'
  return filterChips(
    [
      { label: text && `Busca: ${text}`, without: without('text') },
      { label: kind && KIND_NAMES[kind], without: without('kind') },
      { label: connectionId && bank, without: without('connectionId') },
      { label: due && DUE_LABELS[due], without: without('due') },
    ],
    address({ filter: NO_INVESTMENT_FILTER, order }),
  )
}

/** O que identifica a linha no endereço da folha. Com o filtro de vencimento, a folha mostra as mesmas aplicações dela. */
const groupAddress = ({ connectionId, kind, currency, name }: InvestmentGroup, due: string) =>
  new URLSearchParams({ connection: connectionId, kind, currency, name, due }).toString()
export const findGroup = (groups: InvestmentGroup[], query: Record<string, string | undefined>) =>
  groups.find(
    ({ connectionId, kind, currency, name }) =>
      connectionId === query.connection && kind === query.kind && currency === query.currency && name === query.name,
  )

/** Iguais no título e em toda linha. Sem largura para elas, a linha se dobra em duas. */
const COLUMNS = 'xl:grid-cols-[minmax(0,2.2fr)_minmax(0,1.1fr)_minmax(0,1fr)_6.5rem_7rem_7.5rem] xl:gap-x-4'

function tableHeader({ filter, order }: View) {
  const sorted = { order, address: (next: InvestmentOrder) => address({ filter, order: next }) }
  const byDue = sortableColumn<InvestmentOrder>({
    ...sorted,
    label: 'Vence em',
    first: 'soonest',
    up: 'soonest',
    down: 'latest',
    look: '',
  })
  const byValue = sortableColumn<InvestmentOrder>({
    ...sorted,
    label: 'Vale hoje',
    first: 'largest',
    down: 'largest',
    up: 'smallest',
    look: 'text-right',
  })
  return html`<div role="rowgroup" class="border-b border-line max-xl:hidden"><div role="row" class="mx-4 grid items-center py-2.5 text-sm font-medium text-muted ${COLUMNS}">${column('Investimento')}${column('Tipo')}${column('Banco')}${byDue}${column('Rendeu', 'text-right')}${byValue}</div></div>`
}

/** Um toque em qualquer parte abre a folha. Dobrada, a linha deixa o rendimento para a folha. */
function groupRow(group: InvestmentGroup, { today, filter }: InvestmentsData) {
  const { investments, institution, name, kind, currency, cents } = group
  const { nextDue, gain, unknown } = investmentTotals(investments, today)
  const count = investments.length
  const earned =
    unknown === count
      ? html`<span class="text-muted" title="O banco não informou quanto foi aplicado">—</span>`
      : html`<span class="${gain < 0 ? 'text-bad' : 'text-good'}">${movement(gain, currency)}</span>`
  return html`<div role="row" class="investment relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-b border-line px-4 py-3 last:border-0 hover:bg-surface ${COLUMNS}">
<span role="cell" class="min-w-0"><button type="button" value="${groupAddress(group, filter.due)}" class="line-clamp-2 cursor-pointer text-left font-medium break-words after:absolute after:inset-0" data-on:click="@get('/investments/sheet?' + el.value)">${name}</button>${count > 1 ? html`<span class="block text-sm text-muted">${investmentCount(count)}</span>` : ''}</span>
<span class="col-span-2 row-start-2 flex min-w-0 items-center gap-3 text-sm text-muted xl:contents"><span role="cell" class="flex shrink-0 items-center gap-1.5 xl:min-w-0 xl:text-ink">${kindSquare(kind)}<span class="truncate">${KIND_NAMES[kind]}</span></span>
<span role="cell" class="min-w-0 truncate">${institution}</span>
<span role="cell" class="shrink-0 tabular-nums max-xl:ml-auto">${nextDue ? html`<span class="xl:hidden">vence </span>${numericDay(nextDue)}` : html`<span class="max-xl:hidden">—</span>`}</span></span>
<span role="cell" class="text-right tabular-nums max-xl:hidden">${earned}</span>
<span role="cell" class="col-start-2 row-start-1 text-right font-semibold tabular-nums xl:col-start-6">${money(cents, currency)}</span></div>`
}

/** Só com filtro a soma aparece: sem ele, é a mesma do alto da tela. */
function listSummary(found: InvestmentGroup[], { filter, today }: InvestmentsData) {
  const isFiltered = Object.values(filter).some(Boolean)
  const sums = gather(found, ({ currency }) => currency).map((groups) => {
    const investments = all(groups)
    const { gross, gain, unknown } = investmentTotals(investments, today)
    const { currency } = groups[0]
    return html`<p>Vale hoje <strong class="font-semibold text-saved">${money(gross, currency)}</strong></p>${unknown < investments.length ? html`<p>Rendeu <strong class="font-semibold ${gain < 0 ? 'text-bad' : 'text-good'}">${movement(gain, currency)}</strong></p>` : ''}`
  })
  return html`<div id="list-summary" class="mt-4 flex flex-wrap gap-x-4 gap-y-1 px-4 text-sm text-muted tabular-nums"><p>${investmentCount(all(found).length)}</p>${isFiltered ? sums : ''}</div>`
}

/** O que muda com os filtros. */
export function investmentResults(data: InvestmentsData) {
  const { groups, filter, order, today } = data
  const found = sortInvestments(filterInvestments(groups, filter, today), order, today)
  return html`<div id="investment-results">${chips(data)}
${found.length ? html`${listSummary(found, data)}<div role="table" aria-label="Investimentos" class="panel mt-4 overflow-hidden p-0">${tableHeader(data)}<div role="rowgroup">${found.map((group) => groupRow(group, data))}</div></div>` : html`<p class="mt-10 text-center text-muted">Nenhum investimento com esses filtros.</p>`}</div>`
}

function empty({ hasBanks, unread }: InvestmentsData) {
  const note = (title: string, text: string, action: Fragment | '' = '') =>
    html`<section id="no-investments" class="panel mt-4"><h2>${title}</h2><p class="mt-1 text-muted">${text}</p>${action}</section>`
  if (unread)
    return note('Os investimentos ainda não foram lidos', 'Eles aparecem aqui quando a próxima sincronização terminar.')
  if (hasBanks) return note('Nenhum investimento por aqui', 'Seus bancos não informaram nenhum.')
  return note(
    'Seus investimentos aparecem aqui',
    'Conecte ao Pluggy para trazê-los.',
    html`<a class="button mt-4" href="/settings">Conectar ao Pluggy</a>`,
  )
}

export function investmentsPage(data: InvestmentsData) {
  const { groups, today, unread } = data
  const byCurrency = gather(groups, ({ currency }) => currency)
  return html`<main id="investments" class="${mainClass}"><h1>Investimentos</h1>
${groups.length ? '' : empty(data)}
${groups.length && unread ? html`<p id="some-unread" class="mt-1 text-muted">Falta ler ${unread === 1 ? 'um banco' : `${unread} bancos`}. O total pode mudar na próxima sincronização.</p>` : ''}
${byCurrency.map((found) => html`${summary(found, found[0].currency, today)}${charts(found, data)}`)}
${groups.length ? html`<section id="investment-list" class="mt-6 scroll-mt-18 md:scroll-mt-4"><h2>Lista</h2>${filters(data)}${investmentResults(data)}</section>` : ''}
</main>`
}

export function investmentSheet(group: InvestmentGroup, today: string, due: DueRange | '' = '') {
  const { name, institution, investments, currency, kind } = group
  const totals = investmentTotals(investments, today)
  const row = (investment: InvestmentGroup['investments'][number]) => {
    const { invested, dueDay } = investment
    return html`<li class="flex items-baseline justify-between gap-4 border-b border-line py-3 last:border-0"><span class="min-w-0"><span class="block">${dueDay ? `Vence em ${fullDay(dueDay)}` : 'Sem vencimento'}</span>${invested === null ? '' : html`<span class="block text-sm text-muted tabular-nums">Aplicado ${money(invested, currency)}</span>`}</span><span class="shrink-0 font-medium tabular-nums">${money(grossOf(investment), currency)}</span></li>`
  }
  return sheet({
    key: 'investment',
    title: name,
    isOpening: true,
    content: html`<p class="text-muted">${institution}, ${KIND_NAMES[kind].toLowerCase()}</p>${due ? html`<p class="text-sm text-muted">Só o que o filtro mostra: ${DUE_LABELS[due].toLowerCase()}.</p>` : ''}
<div><span class="block text-sm text-muted">Vale hoje</span><strong class="text-3xl font-semibold tabular-nums text-saved [font-stretch:120%]">${money(totals.gross, currency)}</strong>${netNote(totals, currency)}
${facts(totals, investments.length, currency)}</div>
${investments.length > 1 ? html`<section><h3 class="font-medium">${investmentCount(investments.length)}</h3><ul id="investment-parts">${investments.map(row)}</ul></section>` : ''}`,
  })
}
