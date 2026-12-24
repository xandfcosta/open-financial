import { html } from 'hono/html'
import {
  type Amount,
  BUDGET_CURRENCY,
  BUDGETS,
  type Budget,
  type BudgetId,
  type BudgetLine,
  DEFAULT_PLAN,
  type MonthBudget,
  type MonthPlan,
  WHOLE,
} from '../../domain/budgets.ts'
import { shiftMonth } from '../../domain/day.ts'
import type { Tag } from '../../domain/tags.ts'
import { money, monthLabel } from '../format.ts'
import type { Fragment } from '../stream.ts'
import { commandInput, NEW_COMMAND } from './command.ts'
import { waiting } from './feedback.ts'
import { lineIcon } from './icons.ts'
import { mainClass } from './layout.ts'
import { problemText } from './rows.ts'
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

const reais = (cents: number) => money(cents, BUDGET_CURRENCY)
const percent = (share: number) => (share / 100).toLocaleString('pt-BR') + '%'

function situation({ isSaving, used, limit }: BudgetLine) {
  const left = limit - used
  if (isSaving && left <= 0 && used > 0) return html`<span class="font-semibold text-good">✓ Meta batida</span>`
  if (isSaving) return html`<span>Falta guardar ${reais(Math.max(0, left))}</span>`
  if (left < 0) return html`<span class="font-semibold text-bad">Passou ${reais(-left)}</span>`
  return html`<span>Restam ${reais(left)}</span>`
}

function budgetRow(line: BudgetLine) {
  const { id, name, isSaving, share, limit, used } = line
  const isOver = !isSaving && used > limit
  const width = limit ? Math.min(100, (used / limit) * 100) : Number(used > 0) * 100
  return html`<li id="budget-${id}" class="budget border-b border-line py-3 last:border-0">
<p class="flex items-center gap-2">${budgetSquare(line)}<span class="min-w-0 flex-1 truncate font-medium">${name}</span><span class="text-sm text-muted tabular-nums">${percent(share)}</span></p>
<svg viewBox="0 0 100 4" preserveAspectRatio="none" class="my-2 h-2 w-full overflow-hidden rounded-full bg-line" aria-hidden="true"><rect width="${width}" height="4" class="${isOver ? 'fill-bad' : LOOKS[id].bar}"/></svg>
<p class="flex flex-wrap justify-between gap-x-4 text-sm text-muted tabular-nums"><span><strong class="font-semibold ${isSaving ? 'text-saved' : 'text-ink'}">${reais(used)}</strong> ${isSaving ? 'guardados' : 'gastos'} de ${reais(limit)}</span>${situation(line)}</p></li>`
}

const total = (id: string, label: string, value: string, look: string) =>
  html`<div><dt class="text-sm text-muted">${label}</dt><dd id="${id}" class="text-lg font-semibold tabular-nums ${look}">${value}</dd></div>`

const purchases = (count: number) => (count === 1 ? '1 gasto' : `${count} gastos`)

const outsidePanel = (id: string, title: string, { count, cents }: Amount, action: Fragment) =>
  html`<section id="${id}" class="panel mt-4 flex items-center justify-between gap-4 py-3"><p><strong class="font-semibold">${title}</strong><span class="block text-sm text-muted tabular-nums">${purchases(count)}, ${reais(cents)} fora dos orçamentos</span></p>
${action}</section>`

function outsidePanels({ untagged, unassigned }: MonthBudget, month: string) {
  const giveTags = html`<button type="button" class="button shrink-0" data-on:click="@get('/transactions/sheet?triage=${month}')">Dar tags</button>`
  const chooseBudget = html`<a class="button-quiet shrink-0" href="/tags">Escolher</a>`
  return html`${untagged.count ? outsidePanel('budget-untagged', 'Sem tag', untagged, giveTags) : ''}${unassigned.count ? outsidePanel('budget-unassigned', 'Tag sem orçamento', unassigned, chooseBudget) : ''}`
}

export type BudgetData = { month: string; currentMonth: string; budget: MonthBudget }

function baseText({ month, currentMonth, budget }: BudgetData) {
  const { plan, base } = budget
  if (plan.base !== null) return `Divide um valor fixo: ${reais(base)}.`
  if (base) return `Divide o que entrou no mês: ${reais(base)}.`
  return `Nada entrou ${month === currentMonth ? 'neste mês ainda' : 'neste mês'}, então os limites estão em zero. Em "Ajustar" dá para usar um valor fixo.`
}

export function budgetPage(data: BudgetData) {
  const { month, currentMonth, budget } = data
  const { income, spent, saved, left, lines, foreign } = budget
  const next = html`<a class="button-quiet" href="/budget?month=${shiftMonth(month, 1)}" aria-label="Próximo mês">${lineIcon('m10 6 6 6-6 6')}</a>`
  return html`<main id="budget" class="${mainClass}">
<div class="flex items-center justify-between gap-4"><h1>Orçamento</h1><button type="button" id="adjust-budget" class="button-quiet" data-on:click="@get('/budget/sheet?month=${month}')">Ajustar</button></div>
<div class="mt-4 flex items-center justify-between">
<a class="button-quiet" href="/budget?month=${shiftMonth(month, -1)}" aria-label="Mês anterior">${lineIcon('m14 6-6 6 6 6')}</a>
<h2 id="month">${monthLabel(month)}</h2>
${month < currentMonth ? next : html`<span class="w-13"></span>`}</div>
<dl class="panel mt-4 grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-4">${total('income', 'Entrou', reais(income), 'text-good')}${total('spent', 'Gastou', reais(spent), 'text-bad')}${total('saved', 'Guardou', reais(saved), 'text-saved')}${total('left', left < 0 ? 'Faltam' : 'Sobram', reais(Math.abs(left)), left < 0 ? 'text-bad' : 'text-good')}</dl>
${outsidePanels(budget, month)}
<section class="panel mt-4 pb-1"><p id="budget-base" class="text-sm text-muted tabular-nums">${baseText(data)}</p>
<ul class="mt-1">${lines.map(budgetRow)}</ul></section>
${foreign ? html`<p class="mt-4 px-4 text-sm text-muted">${foreign === 1 ? '1 transação em outra moeda fica' : `${foreign} transações em outra moeda ficam`} fora desta conta.</p>` : ''}
</main>`
}

// O mesmo texto que a tela monta com os campos: comparar os dois diz se algo mudou.
const sharesKey = ({ shares }: MonthPlan) => BUDGETS.map(({ id }) => shares[id]).join()
const checkPlan = (plan: MonthPlan) =>
  [
    "$_plan_shares = [...el.querySelectorAll('[name^=share-]')].map((field) => Math.round(field.value * 100)).join()",
    `$_plan_left = ${WHOLE} - $_plan_shares.split(',').reduce((sum, share) => sum + Number(share), 0)`,
    "$_plan_fixed = el.elements.base.value === 'fixed'",
    `$_plan_changed = $_plan_shares !== '${sharesKey(plan)}' || $_plan_fixed !== ${plan.base !== null} || ($_plan_fixed && Math.round(el.elements.amount.value * 100) !== ${plan.base ?? 0})`,
    '$_plan_has_base = !$_plan_fixed || el.elements.amount.value > 0',
    "$_plan_ready = $_plan_changed && $_plan_has_base && $_plan_left === 0 && !el.querySelector('[name^=share-]:invalid')",
  ].join('; ')
const LEFT = "(Math.abs($_plan_left) / 100).toLocaleString('pt-BR')"
const PLAN_STATUS = [
  "!$_plan_has_base ? 'Informe um valor maior que zero'",
  `$_plan_left > 0 ? 'Faltam ' + ${LEFT} + '% para distribuir'`,
  `$_plan_left < 0 ? 'Passou ' + ${LEFT} + '% do total'`,
  "$_plan_changed ? '✓ Tudo distribuído' : 'Nada mudou desde que você salvou'",
].join(' : ')
const RESTORE = `${BUDGETS.map(({ id }) => `el.form.elements['share-${id}'].value = ${DEFAULT_PLAN.shares[id] / 100}`).join('; ')}; el.form.dispatchEvent(new Event('input'))`

const shareField = (budget: Budget, share: number) =>
  html`<label class="flex min-h-12 items-center gap-2">${budgetSquare(budget)}<span class="min-w-0 flex-1">${budget.name}</span><input class="field mt-0 w-24 text-right tabular-nums" type="number" inputmode="decimal" name="share-${budget.id}" min="0" max="100" step="0.01" required value="${share / 100}"><span class="text-muted">%</span></label>`

const baseChoice = (value: string, label: string, isChosen: boolean) =>
  html`<label class="flex min-h-11 cursor-pointer items-center gap-3"><input type="radio" name="base" value="${value}" class="size-5 accent-ink" ${isChosen ? 'checked' : ''}>${label}</label>`

/** Diz por que a divisão não foi salva. O que o dono digitou continua nos campos. */
export const planProblem = (problem?: string) => problemText('plan-problem', problem)

/** `isPast`: o mês já acabou, e mudá-lo não altera os seguintes. */
export const planSheet = ({ month, plan, isPast }: { month: string; plan: MonthPlan; isPast: boolean }) =>
  sheet({
    key: 'plan-' + month,
    title: 'Ajustar orçamento',
    isOpening: true,
    content: html`<p class="text-muted">${isPast ? `Vale só para ${monthLabel(month).toLowerCase()}.` : `Vale de ${monthLabel(month).toLowerCase()} em diante. Os meses anteriores ficam como estão.`}</p>
<form id="plan-form" class="space-y-4" autocomplete="off" data-init="${checkPlan(plan)}" data-on:input="${checkPlan(plan)}" data-indicator:_saving_plan data-on:submit="${NEW_COMMAND}; @post('/budget', {contentType: 'form'})">${commandInput}<input type="hidden" name="month" value="${month}">
<fieldset><legend class="text-sm font-medium">O que dividir</legend>${baseChoice('income', 'O que entrou no mês', plan.base === null)}${baseChoice('fixed', 'Um valor fixo', plan.base !== null)}
<label class="block pl-8 text-sm" data-show="$_plan_fixed">Valor, em reais <input class="field tabular-nums" type="number" inputmode="decimal" name="amount" data-attr:disabled="!$_plan_fixed" min="0" max="1000000000" step="0.01" value="${plan.base === null ? '' : plan.base / 100}"></label></fieldset>
<fieldset><legend class="text-sm font-medium">Fatia de cada orçamento</legend>${BUDGETS.map((budget) => shareField(budget, plan.shares[budget.id]))}</fieldset>
<button type="button" id="restore-plan" class="button-quiet w-full" data-on:click="${RESTORE}" data-attr:disabled="$_plan_shares === '${sharesKey(DEFAULT_PLAN)}'">Restaurar valores padrão</button>
<p id="plan-status" role="status" class="font-medium tabular-nums" data-class:text-bad="$_plan_left !== 0 || !$_plan_has_base" data-text="${PLAN_STATUS}"></p>
${planProblem()}
<button class="button w-full" ${waiting('_saving_plan', 'Salvar', 'Salvando…', '_plan_ready')} disabled>Salvar</button></form>`,
  })

const budgetButton = (budget: Budget, isChosen: boolean) =>
  html`<button name="budgetId" value="${budget.id}" aria-pressed="${isChosen}" class="flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-lg border px-3 text-left ${isChosen ? 'border-ink bg-surface font-semibold ring-1 ring-ink' : 'border-edge hover:border-ink'}">${budgetSquare(budget)}${budget.name}</button>`

export const tagBudgetSheet = ({ tag, budget, month }: { tag: Tag; budget: Budget | undefined; month: string }) =>
  sheet({
    key: 'tag-budget',
    title: `Orçamento de ${tag.name}`,
    isOpening: true,
    content: html`<p class="text-muted">Vale de ${monthLabel(month).toLowerCase()} em diante. Os meses anteriores ficam como estão.</p>
<form id="tag-budget" class="space-y-2" autocomplete="off" data-on:submit="${NEW_COMMAND}; @post('/tags/budget', {contentType: 'form'})">${commandInput}<input type="hidden" name="tagId" value="${tag.tagId}">
${BUDGETS.map((each) => budgetButton(each, each.id === budget?.id))}</form>`,
  })
