import { html } from 'hono/html'
import { BUDGET_CURRENCY, type BudgetLine } from '../../domain/budgets.ts'
import { daysIn } from '../../domain/day.ts'
import type { MonthSummary, TagSpent } from '../../domain/month-summary.ts'
import type { Tag } from '../../domain/tags.ts'
import { NO_TAG } from '../../domain/transaction-filter.ts'
import { compactReais, dayLabel, monthLabel, movement, scaleMarks, shortMonthLabel } from '../format.ts'
import { budgetSummary, reais } from './budgets.ts'
import { SEGMENTS, segment } from './segment.ts'
import { tagBarColor, tagDot } from './tags.ts'

const WEEK = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const FIRST_COLUMN = ['', 'col-start-2', 'col-start-3', 'col-start-4', 'col-start-5', 'col-start-6', 'col-start-7']
const CELL =
  'flex h-12 flex-col justify-center overflow-hidden rounded-md px-1 text-xs tabular-nums sm:px-1.5 sm:text-[0.8125rem]'

/** Acima de dez mil o valor inteiro não cabe na casa do dia. */
const shortAmount = (cents: number) =>
  cents < 1_000_000 ? Math.max(1, Math.round(cents / 100)).toLocaleString('pt-BR') : compactReais(cents)

/** Mais forte no dia que passa da média dos dias com gasto. */
function strength(cents: number, average: number) {
  if (cents > average * 2) return 'bg-bad text-panel'
  return cents > average ? 'bg-bad-medium' : 'bg-bad-soft'
}

export function spendingCalendar({
  month,
  today,
  spent,
}: {
  month: string
  today: string
  spent: Map<string, number>
}) {
  const total = (amounts: number[]) => amounts.reduce((sum, cents) => sum + cents, 0)
  const inside = [...spent].flatMap(([day, cents]) => (day.startsWith(month) ? [cents] : []))
  const average = total(inside) / (inside.length || 1)
  const fromOthers = total([...spent.values()]) - total(inside)
  const firstColumn = FIRST_COLUMN[new Date(month + '-01T00:00:00Z').getUTCDay()]
  const days = Array.from({ length: daysIn(month) }, (_, index) => {
    const day = `${month}-${String(index + 1).padStart(2, '0')}`
    const cents = spent.get(day)
    const ring = day === today ? 'ring-2 ring-ink' : ''
    const content = cents
      ? html`<a class="${CELL} ${ring} ${strength(cents, average)} hover:underline" href="/transactions?month=${month}&day=${day}" aria-label="${dayLabel(day)}: ${reais(cents)}"><span>${index + 1}</span><strong class="font-semibold">${shortAmount(cents)}</strong></a>`
      : html`<span class="${CELL} ${ring} bg-surface text-muted">${index + 1}</span>`
    return html`<li class="${index ? '' : firstColumn}">${content}</li>`
  })
  return html`<section id="spent-by-day" class="panel"><div class="flex items-baseline justify-between gap-4"><h2>Gastos por dia</h2><span class="text-sm text-muted">em reais</span></div>
<div class="mt-3 grid grid-cols-7 gap-1 text-center text-sm text-muted" aria-hidden="true">${WEEK.map((name) => html`<span>${name}</span>`)}</div>
<ol class="mt-1 grid grid-cols-7 gap-1">${days}</ol>${fromOthers ? html`<p id="spent-from-others" class="mt-3 text-sm text-muted tabular-nums">Mais ${reais(fromOthers)} de dias de outros meses, que contam neste.</p>` : ''}</section>`
}

export function tagPanel({ month, tags, spent }: { month: string; tags: Tag[]; spent: TagSpent[] }) {
  const largest = Math.max(...spent.map(({ cents }) => cents))
  const rows = spent.map(({ tagId, cents }) => {
    const tag = tags.find((known) => known.tagId === tagId)
    const name = tag?.name ?? (tagId ? 'Outra tag' : 'Sem tag')
    const dot = tag
      ? tagDot(tag)
      : html`<span class="size-3 shrink-0 rounded-full border border-dashed border-edge"></span>`
    return html`<li><a class="spent-tag grid min-h-10 grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] items-center gap-3 hover:underline" href="/transactions?month=${month}&tag=${encodeURIComponent(tagId ?? NO_TAG)}"><span class="flex min-w-0 items-center gap-2">${dot}<span class="truncate">${name}</span></span>
<svg viewBox="0 0 100 4" preserveAspectRatio="none" class="h-2 w-full overflow-hidden rounded-full bg-surface" aria-hidden="true"><rect width="${(cents / largest) * 100}" height="4" class="${tag ? tagBarColor(tag) : 'fill-edge'}"/></svg><span class="min-w-22 text-right tabular-nums">${reais(cents)}</span></a></li>`
  })
  return html`<section id="spent-by-tag" class="panel"><div class="flex items-baseline justify-between gap-4"><h2>Gastos por tag</h2><a class="link text-sm" href="/tags">Ver tags</a></div>
${rows.length ? html`<ul class="mt-2">${rows}</ul>` : html`<p class="mt-3 text-muted">Nenhum gasto neste mês.</p>`}</section>`
}

export const budgetPanel = (month: string, lines: BudgetLine[]) =>
  html`<section id="budgets" class="panel mt-4"><div class="flex items-baseline justify-between gap-4"><h2>Orçamentos</h2><a class="link text-sm" href="/budget?month=${month}">Abrir orçamento</a></div>
<ul class="mt-4 grid gap-x-6 gap-y-5 md:grid-cols-2">${lines.map(budgetSummary)}</ul></section>`

const PERIODS = [
  { count: 3, label: '3 meses' },
  { count: 6, label: '6 meses' },
  { count: 12, label: '1 ano' },
]
const FIRST_PERIOD = 6
export const HISTORY_MONTHS = 12

/** Linhas da escala, do topo ao zero, sempre à mesma distância. */
const gridLines = (marks: number[]) =>
  html`<div class="pointer-events-none absolute inset-x-0 top-0 flex h-40 flex-col justify-between" aria-hidden="true">${[...marks].reverse().map((cents) => html`<div class="relative h-0 border-t border-line"><span class="absolute bottom-0.5 left-0 text-xs text-muted">${compactReais(cents)}</span></div>`)}</div>`

/** Entrou de um lado; do outro, guardou em cima do que gastou. */
function bars({ income, spent, saved }: MonthSummary, scale: number) {
  const bar = (x: number, bottom: number, cents: number, look: string) => {
    const height = (cents / scale) * 100
    return html`<rect x="${x}" y="${100 - bottom - height}" width="11" height="${height}" class="${look}"/>`
  }
  return html`<svg viewBox="0 0 24 100" preserveAspectRatio="none" class="mx-auto h-40 w-3/5 max-w-14" aria-hidden="true">${bar(0, 0, income, 'fill-good')}${bar(13, 0, spent, 'fill-bad')}${bar(13, (spent / scale) * 100, saved, 'fill-saved')}</svg>`
}

const swatch = (look: string) => html`<span class="size-3 shrink-0 rounded-[3px] ${look}" aria-hidden="true"></span>`
const resultLabel = (left: number) => (left < 0 ? 'Faltou' : 'Sobrou')

/** À parte das barras: a mesma sobra passa por todos os meses seguintes. */
function carryNote({ carry }: MonthSummary) {
  if (!carry?.cents) return ''
  const text = carry.cents < 0 ? `Menos ${reais(-carry.cents)} de falta` : `Mais ${reais(carry.cents)} de sobra`
  return html`<p class="carry-note mt-2 text-sm text-muted tabular-nums">${text} ${carry.isOpening ? 'no começo' : 'do mês anterior'}.</p>`
}

/** O que o dono só escondeu muda o resultado sem estar nas barras. */
const hiddenNote = ({ hidden }: MonthSummary) =>
  hidden
    ? html`<p class="mt-2 text-sm text-muted tabular-nums">Escondidas: ${movement(hidden, BUDGET_CURRENCY)}.</p>`
    : ''

/** Os valores do mês escolhido no gráfico, que também servem de legenda. */
function monthDetails(summary: MonthSummary, isShown: boolean) {
  const { month, income, spent, saved, left } = summary
  const value = (label: string, cents: number, look: string, mark: ReturnType<typeof swatch> | '' = '') =>
    html`<div><dt class="flex items-center gap-1.5 text-sm text-muted">${mark}${label}</dt><dd class="font-semibold tabular-nums ${look}">${reais(cents)}</dd></div>`
  return html`<div class="month-details" data-attr:hidden="$_shown_month !== '${month}'" ${isShown ? '' : 'hidden'}><h3 class="font-medium">${monthLabel(month)}</h3>
<dl class="mt-1 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">${value('Entrou', income, 'text-good', swatch('bg-good'))}${value('Gastou', spent, 'text-bad', swatch('bg-bad'))}${value('Guardou', saved, 'text-saved', swatch('bg-saved'))}${value(resultLabel(left) + ' no mês', Math.abs(left), left < 0 ? 'text-bad' : 'text-good')}</dl>${hiddenNote(summary)}${carryNote(summary)}</div>`
}

/** Cada mês é um botão: os valores aparecem ao tocar, ao passar o mouse e ao chegar pelo teclado. */
export function historyPanel(history: MonthSummary[]) {
  const latest = history.at(-1)
  if (!latest) return ''
  const marks = scaleMarks(Math.max(...history.flatMap(({ income, spent, saved }) => [income, spent + saved])))
  const months = history.map((each, index) => {
    const { month, income, spent, saved, left } = each
    const fromEnd = history.length - index
    const show = `$_shown_month = '${month}'`
    const values = `entrou ${reais(income)}, gastou ${reais(spent)}, guardou ${reais(saved)}, ${resultLabel(left).toLowerCase()} ${reais(Math.abs(left))}`
    return html`<li class="min-w-0 flex-1" data-attr:hidden="${fromEnd} > $_period" ${fromEnd > FIRST_PERIOD ? 'hidden' : ''}><button type="button" value="${month}" class="history-month w-full cursor-pointer rounded-md aria-[current=true]:bg-surface" data-attr:aria-current="$_shown_month === '${month}' ? 'true' : 'false'" aria-label="${monthLabel(month)}: ${values}" data-on:mouseenter="${show}" data-on:focus="${show}" data-on:click="${show}">${bars(each, marks.at(-1) ?? 1)}<span class="block py-1 text-center text-xs text-muted sm:text-sm">${shortMonthLabel(month)}</span></button></li>`
  })
  return html`<section id="history" class="panel mt-4" data-signals__ifmissing="{_shown_month: '${latest.month}', _period: '${FIRST_PERIOD}'}"><div class="flex flex-wrap items-center justify-between gap-3"><h2 id="history-title">Mês a mês</h2>
${history.length > 3 ? html`<div role="radiogroup" aria-label="Período" class="${SEGMENTS}" data-on:change="$_shown_month = '${latest.month}'">${PERIODS.map(({ count, label }) => segment('period', String(count), label, count === FIRST_PERIOD))}</div>` : ''}</div>
<div class="relative mt-8"><ul class="ml-10 flex gap-1" aria-labelledby="history-title">${months}</ul>
${gridLines(marks)}</div>
<div class="mt-3 border-t border-line pt-3">${history.map((each) => monthDetails(each, each === latest))}</div></section>`
}
