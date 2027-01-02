import { html } from 'hono/html'
import {
  BUDGET_CURRENCY,
  BUDGETS,
  type Budget,
  type BudgetId,
  type BudgetLine,
  type BudgetState,
  type MonthBudget,
  stateOf,
  WHOLE,
} from '../../domain/budgets.ts'
import { daysIn } from '../../domain/day.ts'
import { type Carry, CLOSING_DAY, surplusOf } from '../../domain/month-summary.ts'
import type { Tag } from '../../domain/tags.ts'
import { money, monthLabel, monthName, movement } from '../format.ts'
import type { Fragment } from '../stream.ts'
import { commandInput, NEW_COMMAND } from './command.ts'
import { mainClass } from './layout.ts'
import { monthPicker } from './month-picker.ts'
import { sheet } from './sheet.ts'

const LOOKS: Record<BudgetId, { square: string; bar: string }> = {
  fixed: { square: 'bg-budget-fixed', bar: 'fill-budget-fixed' },
  comfort: { square: 'bg-budget-comfort', bar: 'fill-budget-comfort' },
  fun: { square: 'bg-budget-fun', bar: 'fill-budget-fun' },
  goals: { square: 'bg-budget-goals', bar: 'fill-budget-goals' },
  knowledge: { square: 'bg-budget-knowledge', bar: 'fill-budget-knowledge' },
  freedom: { square: 'bg-budget-freedom', bar: 'fill-budget-freedom' },
}
/** Quadrado, para não parecer uma tag. A cor nunca aparece sem o nome do orçamento ao lado. */
export const budgetSquare = ({ id }: Budget) =>
  html`<span class="size-3 shrink-0 rounded-[3px] ${LOOKS[id].square}" aria-hidden="true"></span>`

export const reais = (cents: number) => money(cents, BUDGET_CURRENCY)
export const percent = (share: number) => (share / 100).toLocaleString('pt-BR') + '%'

/** `firstMonth` é o primeiro com transações. */
export type ShownMonth = { month: string; firstMonth: string; currentMonth: string }
/** O seletor das telas que só vão até o mês atual: o orçamento de um que não começou ainda não existe. */
export const monthNav = (path: string, { month, firstMonth, currentMonth }: ShownMonth) =>
  monthPicker({
    choices: { selected: month, current: currentMonth, first: firstMonth, last: currentMonth },
    hrefOf: (each) => `${path}?month=${each}`,
  })

function resultLabel(left: number, month: string, today: string) {
  if (today.startsWith(month)) return `${left < 0 ? 'Faltam' : 'Sobram'} até o dia ${daysIn(month)}`
  return left < 0 ? 'Faltaram' : 'Sobraram'
}

/** O que o dono só escondeu: não aparece em "Entrou" nem em "Gastou", mas muda o que sobra. */
const hiddenNote = (cents: number, month: string) =>
  cents
    ? html`<p id="hidden-total" class="mt-2 px-4 text-sm text-muted tabular-nums"><a class="link" href="/transactions?month=${month}&kind=hidden">Escondidas</a>: ${movement(cents, BUDGET_CURRENCY)}, só no que sobra.</p>`
    : ''

/** Por que a sobra que já está na conta ainda pode mudar. */
function carryWarning({ carry, unreadBanks = 0 }: BudgetData) {
  if (!carry) return ''
  const reasons = [
    carry.isOpen ? `os bancos ainda mandam transações atrasadas até o dia ${CLOSING_DAY}` : '',
    unreadBanks ? `falta ler ${unreadBanks === 1 ? 'um banco' : `${unreadBanks} bancos`} desde a virada do mês` : '',
  ].filter(Boolean)
  if (!reasons.length) return ''
  const name = carry.cents < 0 ? 'falta' : 'sobra'
  return html`<p id="carry-warning" class="mt-2 px-4 text-sm text-muted">A ${name} de ${monthName(carry.from)} ainda pode mudar: ${reasons.join(', e ')}.</p>`
}

/** O resultado do mês em destaque, e de onde ele vem. A sobra soma no que entrou, e a falta, no que se gastou. */
export function monthResult(data: BudgetData) {
  const { month, today, budget, carry } = data
  const carried = carry?.cents ?? 0
  const surplus = surplusOf(carry)
  const shortfall = Math.max(0, -carried)
  const left = budget.left + carried
  const total = (id: string, label: string, value: number, look: string, note?: Fragment | '') =>
    html`<div><dt class="text-sm text-muted">${label}</dt><dd id="${id}" class="text-[0.9375rem] font-semibold break-words tabular-nums md:text-xl ${look}">${reais(value)}</dd>${note ?? ''}</div>`
  const origin = carry?.isOpening ? ' no começo' : ''
  const carriedNote = (cents: number, name: string) =>
    cents
      ? html`<dd id="carry" class="text-xs text-muted tabular-nums md:text-sm">${reais(cents)} de ${name}${origin}</dd>`
      : ''
  return html`<dl class="panel mt-4 grid grid-cols-3 gap-x-2 gap-y-3 md:grid-cols-[repeat(3,auto)_1fr] md:gap-x-10">
<div class="col-span-full md:order-last md:col-span-1 md:text-right"><dt class="text-sm text-muted">${resultLabel(left, month, today)}</dt><dd id="left" class="text-3xl font-semibold tabular-nums [font-stretch:115%] ${left < 0 ? 'text-bad' : 'text-good'}">${reais(Math.abs(left))}</dd></div>
${total('income', 'Entrou', budget.income + surplus, 'text-good', carriedNote(surplus, 'sobra'))}${total('spent', 'Gastou', budget.spent + shortfall, 'text-bad', carriedNote(shortfall, 'falta'))}${total('saved', 'Guardou', budget.saved, 'text-saved')}</dl>
${hiddenNote(budget.hidden, month)}${carryWarning(data)}`
}

type ChartSize = { width: number; height: number; look: string }
const CHART_SIZES: ChartSize[] = [
  { width: 340, height: 170, look: 'md:hidden' },
  { width: 900, height: 200, look: 'hidden md:block' },
]
const OVER_SPACE = 30
const NUMBER_SPACE = 22

/** Largura é a fatia, altura é o uso. O número embaixo da barra é o do cartão: a cor não é a única pista. */
function chart(lines: BudgetLine[], elapsed: number | undefined, { width, height, look }: ChartSize) {
  const bottom = OVER_SPACE + height
  let x = 0
  const bars = lines.map((line, index) => {
    const { id, share, used, limit, name } = line
    const slot = (width * share) / WHOLE
    const at = x
    x += slot
    if (!share) return ''
    const barWidth = Math.max(2, slot - 3)
    const usage = limit ? used / limit : Number(used > 0) * 2
    const filled = height * Math.min(1, usage)
    const state = stateOf(line)
    const extra = Math.min(OVER_SPACE - 6, Math.max(4, height * (usage - 1)))
    const top = (size: number, color: string) =>
      html`<rect x="${at}" y="${OVER_SPACE - 2 - size}" width="${barWidth}" height="${size}" class="${color}"/>`
    return html`<g><title>${name}: ${reais(used)} de ${reais(limit)}</title><rect x="${at}" y="${OVER_SPACE}" width="${barWidth}" height="${height}" class="fill-surface stroke-line"/>
<rect x="${at}" y="${bottom - filled}" width="${barWidth}" height="${filled}" class="${LOOKS[id].bar}"/>${state === 'over' ? top(extra, 'fill-bad') : ''}${state === 'met' ? top(8, 'fill-good') : ''}
<text x="${at + barWidth / 2}" y="${bottom + 17}" text-anchor="middle" class="fill-muted text-[13px]">${index + 1}</text></g>`
  })
  const line = elapsed === undefined ? '' : todayLine({ width, y: bottom - height * elapsed })
  return html`<svg viewBox="0 0 ${width} ${bottom + NUMBER_SPACE}" class="mt-2 w-full ${look}" role="img" aria-label="Uso de cada orçamento. Os valores estão nos cartões abaixo.">${bars}${line}</svg>`
}
const todayLine = ({ width, y }: { width: number; y: number }) =>
  html`<path d="M0 ${y}H${width}" class="stroke-ink" stroke-width="1.5" stroke-dasharray="2 4"/><rect x="${width - 50}" y="${y - 20}" width="46" height="18" rx="3" class="fill-ink"/><text x="${width - 27}" y="${y - 7}" text-anchor="middle" class="fill-on-ink text-[12.5px] font-semibold">hoje</text>`

const STATES: Record<BudgetState, { card: string; box: string; pill: string }> = {
  fine: { card: '', box: 'bg-surface', pill: 'border-edge' },
  near: { card: 'border-ink', box: 'bg-surface', pill: 'border-ink font-semibold' },
  saving: { card: '', box: 'bg-surface', pill: 'border-edge' },
  over: { card: 'border-bad bg-bad-soft', box: 'bg-panel', pill: 'border-bad bg-bad font-semibold text-panel' },
  met: { card: 'border-good bg-good-soft', box: 'bg-panel', pill: 'border-good bg-good font-semibold text-panel' },
}

function stateLabel(state: BudgetState, usage: string) {
  if (state === 'over') return 'Passou do limite'
  if (state === 'met') return '✓ Meta batida'
  if (state === 'near') return 'Perto do limite'
  return state === 'saving' ? `${usage} guardado` : `${usage} usado`
}
function distance(state: BudgetState, left: number) {
  if (state === 'over') return html`<span class="font-semibold text-bad">Passou ${reais(-left)}</span>`
  if (state === 'met')
    return html`<span class="font-semibold text-good">${left < 0 ? `${reais(-left)} além da meta` : 'Nada a guardar'}</span>`
  return html`<span>${state === 'saving' ? 'Falta guardar' : 'Restam'} ${reais(Math.max(0, left))}</span>`
}

/** A barra inteira é o limite ou, quando ele passou, tudo o que foi gasto. */
function track({ id, used, limit }: BudgetLine, state: BudgetState) {
  const whole = Math.max(used, limit)
  const inside = whole ? (Math.min(used, limit) / whole) * 100 : 0
  return html`<svg viewBox="0 0 100 4" preserveAspectRatio="none" class="h-2 w-full overflow-hidden rounded-full bg-line" aria-hidden="true">${state === 'over' ? html`<rect width="100" height="4" class="fill-bad"/>` : ''}<rect width="${state === 'met' ? 100 : inside}" height="4" class="${LOOKS[id].bar}"/></svg>`
}

const usageText = ({ used, limit }: BudgetLine) => (limit ? Math.round((used / limit) * 100) : 0) + '%'

/** O orçamento em poucas linhas, para o Início. */
export function budgetSummary(line: BudgetLine) {
  const { id, name, share, limit, used } = line
  const state = stateOf(line)
  return html`<li id="budget-${id}" data-state="${state}" class="budget space-y-1.5"><p class="flex items-center gap-2">${budgetSquare(line)}<span class="min-w-0 flex-1 truncate">${name} <span class="text-sm text-muted">${percent(share)}</span></span><span class="tabular-nums">${usageText(line)}</span></p>
${track(line, state)}
<p class="flex flex-wrap justify-between gap-x-4 text-sm text-muted tabular-nums"><span>${reais(used)} de ${reais(limit)}</span>${distance(state, limit - used)}</p></li>`
}

function budgetCard(line: BudgetLine, index: number) {
  const { id, name, isSaving, share, limit, used, count } = line
  const state = stateOf(line)
  const { card, box, pill } = STATES[state]
  const usage = usageText(line)
  const amount = (label: string, value: number, look = '') =>
    html`<div class="min-w-0 rounded-lg px-3 py-2 ${box}"><dt class="text-sm text-muted">${label}</dt><dd class="font-semibold break-words tabular-nums ${look}">${reais(value)}</dd></div>`
  return html`<li id="budget-${id}" data-state="${state}" class="budget panel space-y-3 ${card}">
<div class="flex items-start justify-between gap-2"><h3 class="flex min-w-0 items-center gap-2 font-semibold">${budgetSquare(line)}<span><span class="font-normal text-muted">${index + 1}.</span> ${name}</span></h3><span class="shrink-0 rounded-full border px-2.5 py-0.5 text-sm tabular-nums ${pill}">${stateLabel(state, usage)}</span></div>
${track(line, state)}
<dl class="grid grid-cols-2 gap-2">${amount(isSaving ? 'Guardado' : 'Gasto', used, isSaving ? 'text-saved' : '')}${amount(`${isSaving ? 'Meta' : 'Limite'}, ${percent(share)}`, limit)}</dl>
<p class="flex flex-wrap justify-between gap-x-4 text-sm text-muted tabular-nums">${distance(state, limit - used)}<span>${count === 1 ? '1 transação' : `${count} transações`}</span></p></li>`
}

const purchases = (count: number) => (count === 1 ? '1 gasto' : `${count} gastos`)

/** Gastos cuja tag não tem orçamento. O que está sem tag só é lembrado no Início, no cartão "Por tag". */
export const unassignedPanel = ({ unassigned: { count, cents } }: MonthBudget) =>
  count
    ? html`<section id="budget-unassigned" class="panel mt-4 flex items-center justify-between gap-4 py-3"><p><strong class="font-semibold">Tag sem orçamento</strong><span class="block text-sm text-muted tabular-nums">${purchases(count)}, ${reais(cents)} fora dos orçamentos</span></p>
<a class="button-quiet shrink-0" href="/tags">Escolher</a></section>`
    : ''

/** `today` é o dia em Brasília: diz se o mês ainda corre e quanto dele já passou. */
export type BudgetData = {
  month: string
  today: string
  budget: MonthBudget
  /** O que veio dos meses anteriores. A sobra já está na base de `budget`. */
  carry?: Carry
  /** Quantos bancos ainda não foram lidos desde que o mês atual começou. Só na tela dele. */
  unreadBanks?: number
}

function baseText({ month, today, budget, carry }: BudgetData) {
  const { plan, base } = budget
  if (plan.base !== null) return `Divide um valor fixo: ${reais(base)}.`
  if (base) return `Divide o que entrou no mês${surplusOf(carry) ? ', com a sobra' : ''}: ${reais(base)}.`
  return `Nada entrou ${today.startsWith(month) ? 'neste mês ainda' : 'neste mês'}, então os limites estão em zero. Em "Ajustar" dá para usar um valor fixo.`
}

export const foreignNote = (count: number) =>
  count
    ? html`<p class="mt-4 px-4 text-sm text-muted">${count === 1 ? '1 transação em outra moeda fica' : `${count} transações em outra moeda ficam`} fora desta conta.</p>`
    : ''

export function budgetPage(data: BudgetData & ShownMonth) {
  const { month, today, budget } = data
  const { lines, foreign } = budget
  const elapsed = today.startsWith(month) ? Number(today.slice(8)) / daysIn(month) : undefined
  return html`<main id="budget" class="${mainClass}">
<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><h1>Orçamento</h1>${monthNav('/budget', data)}</div>
${monthResult(data)}
${unassignedPanel(budget)}
<section class="panel mt-4"><div class="flex items-center justify-between gap-4"><h2>Uso dos orçamentos</h2><a id="adjust-budget" class="button-quiet" href="/budget/plan?month=${month}">Ajustar</a></div>
<p id="budget-base" class="mt-1 text-sm text-muted tabular-nums">${baseText(data)}</p>
${CHART_SIZES.map((size) => chart(lines, elapsed, size))}
<p class="mt-2 text-sm text-muted">Largura: a fatia de cada orçamento. Altura: quanto já foi usado. ${elapsed === undefined ? '' : 'Linha pontilhada: quanto do mês já passou. '}No topo, vermelho é o que passou do limite, e verde é meta batida.</p></section>
<h2 class="mt-6">Orçamentos</h2>
<ul class="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">${lines.map(budgetCard)}</ul>
${foreignNote(foreign)}
</main>`
}

const budgetButton = (budget: Budget, isChosen: boolean) =>
  html`<button name="budgetId" value="${budget.id}" aria-pressed="${String(isChosen)}" class="flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-lg border px-3 text-left ${isChosen ? 'border-ink bg-surface font-semibold ring-1 ring-ink' : 'border-edge hover:border-ink'}">${budgetSquare(budget)}${budget.name}</button>`

export const tagBudgetSheet = ({ tag, budget, month }: { tag: Tag; budget: Budget | undefined; month: string }) =>
  sheet({
    key: 'tag-budget',
    title: `Orçamento de ${tag.name}`,
    isOpening: true,
    content: html`<p class="text-muted">Vale de ${monthLabel(month).toLowerCase()} em diante. Os meses anteriores ficam como estão.</p>
<form id="tag-budget" class="space-y-2" autocomplete="off" data-on:submit="${NEW_COMMAND}; @post('/tags/budget', {contentType: 'form'})">${commandInput}<input type="hidden" name="tagId" value="${tag.tagId}">
${BUDGETS.map((each) => budgetButton(each, each.id === budget?.id))}</form>`,
  })
