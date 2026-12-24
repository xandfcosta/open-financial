import { html } from 'hono/html'
import {
  BUDGETS,
  type Budget,
  type BudgetId,
  DEFAULT_PLAN,
  type MonthPlan,
  type Shares,
  WHOLE,
} from '../../domain/budgets.ts'
import { monthLabel } from '../format.ts'
import { budgetSquare, monthNav, percent, reais } from './budgets.ts'
import { commandInput, NEW_COMMAND } from './command.ts'
import { waiting } from './feedback.ts'
import { mainClass } from './layout.ts'
import { problemText } from './rows.ts'

export type PlanData = { month: string; currentMonth: string; plan: MonthPlan; income: number }

const LOOKS: Record<BudgetId, { arc: string; range: string }> = {
  fixed: { arc: 'stroke-budget-fixed', range: 'text-budget-fixed' },
  comfort: { arc: 'stroke-budget-comfort', range: 'text-budget-comfort' },
  fun: { arc: 'stroke-budget-fun', range: 'text-budget-fun' },
  goals: { arc: 'stroke-budget-goals', range: 'text-budget-goals' },
  knowledge: { arc: 'stroke-budget-knowledge', range: 'text-budget-knowledge' },
  freedom: { arc: 'stroke-budget-freedom', range: 'text-budget-freedom' },
}

// Os sinais da tela. `$_share` tem as fatias em centésimos de por cento, como no domínio, em % ou em R$.
const share = (id: BudgetId) => `$_share.${id}`
const ALL_SHARES = BUDGETS.map(({ id }) => share(id))
const amountText = ({ base }: MonthPlan) => (base === null ? '' : String(base / 100))
const baseKind = ({ base }: MonthPlan) => (base === null ? 'income' : 'fixed')
const setShares = (shares: Shares) => BUDGETS.map(({ id }) => `${share(id)} = ${shares[id]}`).join('; ')
const areShares = (shares: Shares) => BUDGETS.map(({ id }) => `${share(id)} === ${shares[id]}`).join(' && ')
const undo = (plan: MonthPlan) =>
  `${setShares(plan.shares)}; $_base = '${baseKind(plan)}'; $_amount = '${amountText(plan)}'`

/** O ajuste ainda não salvo mora na aba, por mês: trocar de mês ou de tela não o perde. */
const draftKey = (month: string) => `'plan-${month}'`
function signals({ month, plan }: PlanData) {
  const saved = JSON.stringify({ _share: plan.shares, _base: baseKind(plan), _amount: amountText(plan) })
  return `{...(JSON.parse(sessionStorage.getItem(${draftKey(month)})) ?? ${saved}), _unit: 'percent'}`
}
const keepDraft = (month: string) =>
  `$_plan_changed ? sessionStorage.setItem(${draftKey(month)}, JSON.stringify({_share: {${BUDGETS.map(({ id }) => `${id}: ${share(id)}`)}}, _base: $_base, _amount: $_amount})) : sessionStorage.removeItem(${draftKey(month)})`

const changed = (plan: MonthPlan) =>
  `!(${areShares(plan.shares)}) || $_base !== '${baseKind(plan)}' || ($_base === 'fixed' && Math.round($_amount * 100) !== ${plan.base ?? 0})`

const LEFT = "(Math.abs($_plan_left) / 100).toLocaleString('pt-BR')"
const PLAN_STATUS = [
  "!$_plan_has_base ? 'Informe um valor maior que zero'",
  `$_plan_left > 0 ? 'Faltam ' + ${LEFT} + '% para distribuir'`,
  `$_plan_left < 0 ? 'Passou ' + ${LEFT} + '% do total'`,
  "$_plan_changed ? '✓ Tudo distribuído' : 'Nada mudou desde que você salvou'",
].join(' : ')

const segment = (name: string, value: string, label: string, isChosen: boolean, more = html``) =>
  html`<label class="grid min-h-10 cursor-pointer place-items-center px-3 text-sm has-checked:bg-ink has-checked:font-semibold has-checked:text-on-ink has-disabled:cursor-default has-disabled:opacity-45 has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-focus"><input type="radio" class="sr-only" name="${name}" value="${value}" data-bind:_${name} ${isChosen ? 'checked' : ''} ${more}>${label}</label>`
const SEGMENTS = 'inline-flex shrink-0 overflow-hidden rounded-lg border border-edge'

const basePanel = ({ month, plan, income }: PlanData) =>
  html`<section class="panel mt-4 space-y-3"><h2 id="base-title">Base do orçamento</h2>
<div class="flex flex-wrap items-center gap-x-5 gap-y-3"><div role="radiogroup" aria-labelledby="base-title" class="${SEGMENTS}">${segment('base', 'income', 'O que entrou no mês', plan.base === null)}${segment('base', 'fixed', 'Valor fixo', plan.base !== null)}</div>
<strong id="plan-income" class="text-xl font-semibold text-good tabular-nums" data-show="$_base === 'income'">${reais(income)}</strong>
<label class="flex items-center gap-2" data-show="$_base === 'fixed'">R$ <input class="field mt-0 w-36 text-right tabular-nums" type="number" inputmode="decimal" name="amount" aria-label="Valor fixo por mês, em reais" data-bind:_amount data-attr:disabled="$_base !== 'fixed'" min="0" max="1000000000" step="0.01" value="${amountText(plan)}"></label></div>
<p class="text-sm text-muted" data-text="$_base === 'fixed' ? 'Só serve para planejar. Não cria entrada nem muda o saldo.' : 'Tudo o que entrou em ${monthLabel(month).toLowerCase()}. Os limites mudam se entrar mais.'"></p></section>`

/** Uma volta tem 100. Se as fatias passam disso, todas encolhem para caber. */
function donut({ shares }: MonthPlan) {
  const scale = 'Math.max(100, $_plan_total / 100)'
  const arcs = BUDGETS.map(({ id }, index) => {
    const before = BUDGETS.slice(0, index)
    const start = before.reduce((sum, each) => sum + shares[each.id], 0) / 100
    const startNow = ['0', ...before.map((each) => share(each.id))].join(' + ')
    const size = Math.max(0, shares[id] / 100 - 0.6)
    return html`<circle cx="21" cy="21" r="16" pathLength="100" stroke-width="6" class="${LOOKS[id].arc}" stroke-dasharray="${size} 100" stroke-dashoffset="${-start}" data-attr:stroke-dasharray="Math.max(0, ${share(id)} / ${scale} - 0.6) + ' 100'" data-attr:stroke-dashoffset="-(${startNow}) / ${scale}"/>`
  })
  return html`<div class="relative mx-auto my-4 max-w-60"><svg viewBox="0 0 42 42" class="w-full -rotate-90" fill="none" role="img" aria-label="Divisão do orçamento, na ordem da lista abaixo, a partir do topo">${arcs}</svg>
<p class="absolute inset-0 grid place-content-center text-center text-muted"><strong id="plan-total" class="block text-3xl font-semibold text-ink tabular-nums [font-stretch:115%]" data-class:text-bad="$_plan_left !== 0" data-text="($_plan_total / 100).toLocaleString('pt-BR') + '%'"></strong>distribuído</p></div>`
}

const divisionPanel = (plan: MonthPlan) =>
  html`<section class="panel order-last md:order-none"><h2>Divisão</h2>${donut(plan)}
<ul class="space-y-2">${BUDGETS.map((budget) => html`<li class="flex items-center gap-2">${budgetSquare(budget)}<span class="min-w-0 flex-1">${budget.name}</span><span class="tabular-nums" data-text="(${share(budget.id)} / 100).toLocaleString('pt-BR') + '%'">${percent(plan.shares[budget.id])}</span></li>`)}</ul>
<button type="button" id="restore-plan" class="button-quiet mt-4 w-full" data-on:click="${setShares(DEFAULT_PLAN.shares)}" data-attr:disabled="${areShares(DEFAULT_PLAN.shares)}">Restaurar valores padrão</button></section>`

/**
 * Uma fatia em R$ vira a porcentagem mais próxima. Seis arredondamentos podem deixar até 0,03% de fora, e
 * a última digitada fica com essa sobra: senão, quem distribui o valor inteiro nunca chegaria a 100%.
 */
const typeShare = (id: BudgetId) =>
  `${share(id)} = Math.max(0, Math.round($_unit === 'amount' ? el.value * 1000000 / $_plan_base : el.value * 100)); $_unit === 'amount' && Math.abs($_plan_left) <= 3 && (${share(id)} = Math.max(0, ${share(id)} + $_plan_left))`
// Só muda o campo que não está em uso: reescrever o que se digita apagaria a vírgula ainda sem casas.
const showShare = (id: BudgetId) =>
  `el.dataset.shown = $_unit === 'amount' ? (${share(id)} * $_plan_base / 1000000).toFixed(2) : ${share(id)} / 100; el === document.activeElement || (el.value = el.dataset.shown)`

function shareRow(budget: Budget, initial: number) {
  const { id, name } = budget
  return html`<li class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-t border-line py-3">
<label for="share-${id}" class="flex min-w-0 items-center gap-2">${budgetSquare(budget)}${name}</label>
<span class="flex items-center gap-2"><span class="text-muted" data-show="$_unit === 'amount'">R$</span><input id="share-${id}" class="field mt-0 w-28 text-right tabular-nums" type="number" inputmode="decimal" min="0" step="0.01" value="${initial / 100}" data-effect="${showShare(id)}" data-on:input="${typeShare(id)}" data-on:blur="el.value = el.dataset.shown"><span class="w-4 text-muted" data-text="$_unit === 'amount' ? '' : '%'">%</span></span>
<input type="range" min="0" max="100" aria-label="${name}, em %" class="slider col-span-2 ${LOOKS[id].range}" value="${Math.round(initial / 100)}" data-effect="el.value = ${share(id)} / 100; el.style.setProperty('--share', el.value / 100)" data-on:input="${share(id)} = el.value * 100">
<p class="col-span-2 text-sm text-muted tabular-nums" data-text="$_unit === 'amount' ? (${share(id)} / 100).toLocaleString('pt-BR') + '% da base' : Math.round(${share(id)} * $_plan_base / 1000000).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL', maximumFractionDigits: 0}) + ' no mês'"></p>
<input type="hidden" name="share-${id}" value="${initial / 100}" data-attr:value="${share(id)} / 100"></li>`
}

const sharesPanel = (plan: MonthPlan) =>
  html`<section class="panel pb-0"><div class="flex flex-wrap items-center justify-between gap-3 pb-3"><h2 id="shares-title">Fatias</h2><div role="radiogroup" aria-labelledby="shares-title" class="${SEGMENTS}">${segment('unit', 'percent', 'Em %', true)}${segment('unit', 'amount', 'Em R$', false, html`data-attr:disabled="!$_plan_base"`)}</div></div>
<ul>${BUDGETS.map((budget) => shareRow(budget, plan.shares[budget.id]))}</ul>
<div class="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] -mx-4 flex flex-wrap items-center justify-between gap-3 rounded-b-xl border-t border-line bg-panel px-4 py-3 md:bottom-0"><div><p id="plan-status" role="status" class="font-medium tabular-nums" data-class:text-bad="$_plan_left !== 0 || !$_plan_has_base" data-text="${PLAN_STATUS}"></p>${planProblem()}</div>
<div class="flex gap-2"><button type="button" id="undo-plan" class="button-quiet" data-show="$_plan_changed" data-on:click="${undo(plan)}">Desfazer</button><button id="save-plan" class="button" ${waiting('_saving_plan', 'Salvar divisão', 'Salvando…', '_plan_ready')} disabled>Salvar divisão</button></div></div></section>`

/** Diz por que a divisão não foi salva. O que o dono digitou continua nos campos. */
export const planProblem = (problem?: string) => problemText('plan-problem', problem)

export function planPage(data: PlanData) {
  const { month, currentMonth, plan, income } = data
  const name = monthLabel(month).toLowerCase()
  const reach =
    month < currentMonth ? `Vale só para ${name}.` : `Vale de ${name} em diante. Os meses anteriores ficam como estão.`
  return html`<main id="plan" class="${mainClass}">
<p><a id="back-to-budget" class="link" href="/budget?month=${month}">Voltar ao orçamento</a></p>
<div class="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><h1>Ajustar orçamento</h1>${monthNav('/budget/plan', month, currentMonth)}</div>
<form id="plan-form" autocomplete="off" data-signals="${signals(data)}" data-computed:_plan_total="${ALL_SHARES.join(' + ')}" data-computed:_plan_left="${WHOLE} - $_plan_total" data-computed:_plan_base="$_base === 'fixed' ? Math.round($_amount * 100) : ${income}" data-computed:_plan_has_base="$_base !== 'fixed' || $_plan_base > 0" data-computed:_plan_changed="${changed(plan)}" data-computed:_plan_ready="$_plan_changed && $_plan_has_base && $_plan_left === 0" data-effect="${keepDraft(month)}; $_plan_base || ($_unit = 'percent')" data-indicator:_saving_plan data-on:submit="${NEW_COMMAND}; @post('/budget', {contentType: 'form'})">${commandInput}<input type="hidden" name="month" value="${month}">
${basePanel(data)}
<div class="mt-4 grid items-start gap-4 md:grid-cols-[1fr_1.35fr]">${divisionPanel(plan)}${sharesPanel(plan)}</div></form>
<p class="mt-4 px-4 text-sm text-muted">${reach}</p>
</main>`
}
