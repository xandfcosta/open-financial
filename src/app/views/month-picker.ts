import { html } from 'hono/html'
import { shiftMonth } from '../../domain/day.ts'
import { monthLabel, shortMonthLabel } from '../format.ts'
import type { Fragment } from '../stream.ts'
import { lineIcon } from './icons.ts'
import { picker } from './picker.ts'

/** Os meses que se podem escolher, do primeiro ao último. O escolhido sempre entra. */
export type MonthChoices = { selected: string; current: string; first: string; last: string }

const CELL = 'grid min-h-11 w-full place-items-center rounded-lg text-sm capitalize'

/** O escolhido tem fundo, e o atual, contorno. */
function cellLook(month: string, { selected, current }: MonthChoices) {
  const look = month === selected ? 'bg-ink font-semibold text-on-ink' : 'cursor-pointer hover:bg-surface'
  return `${CELL} ${look} ${month === current ? 'ring-2 ring-edge ring-inset' : ''}`
}

/** Um ano por bloco, do mais novo ao mais antigo. `cell` diz o que cada mês faz: levar a ele ou guardá-lo. */
export function monthGrid(
  choices: MonthChoices,
  cell: (month: string, attributes: Fragment, label: Fragment) => Fragment,
) {
  const { selected, current } = choices
  const first = [choices.first, selected].sort()[0]
  const last = [choices.last, selected].sort()[1]
  const years: number[] = []
  for (let year = Number(last.slice(0, 4)); year >= Number(first.slice(0, 4)); year--) years.push(year)
  const isOffered = (month: string) => month >= first && month <= last
  const monthCell = (month: string) => {
    if (!isOffered(month))
      return html`<span class="${CELL} text-muted opacity-45" aria-hidden="true">${shortMonthLabel(month)}</span>`
    const marks = html`${month === selected ? html` aria-current="true"` : ''}${month === current ? html` data-now` : ''}`
    const attributes = html`class="${cellLook(month, choices)}" aria-label="${monthLabel(month)}${month === current ? ', o atual' : ''}"${marks}`
    return cell(month, attributes, html`${shortMonthLabel(month)}`)
  }
  // De quatro em quatro. A linha sem nenhum mês para escolher não aparece.
  const lines = (year: number) =>
    [0, 4, 8]
      .map((start) => [0, 1, 2, 3].map((index) => shiftMonth(year + '-01', start + index)))
      .filter((months) => months.some(isOffered))
  return html`<div class="space-y-4">${years.map(
    (year) =>
      html`<section><h3 class="text-sm font-medium text-muted tabular-nums">${year}</h3><div class="mt-1 grid grid-cols-4 gap-1">${lines(year).flat().map(monthCell)}</div></section>`,
  )}</div>`
}

/** Troca o mês da tela: as setas vão de um em um, e o nome abre o seletor com todos. `hrefOf` é o endereço de cada mês. */
export function monthPicker({
  choices,
  hrefOf,
  title = monthLabel(choices.selected),
  noun = 'mês',
}: {
  choices: MonthChoices
  hrefOf: (month: string) => string
  title?: string
  noun?: 'mês' | 'fatura'
}) {
  const { selected, current, last } = choices
  const arrow = (delta: number, label: string, icon: string) =>
    html`<a class="button-quiet border-0 px-3" href="${hrefOf(shiftMonth(selected, delta))}" aria-label="${label}">${lineIcon(icon)}</a>`
  const labels = noun === 'mês' ? ['Mês anterior', 'Próximo mês'] : ['Fatura anterior', 'Próxima fatura']
  return html`<div class="-mx-3 flex items-center justify-between md:mx-0">${arrow(-1, labels[0], 'm14 6-6 6 6 6')}
<h2 id="month" class="text-base font-medium [font-stretch:100%]"><button type="button" class="flex min-h-11 min-w-40 cursor-pointer items-center justify-center gap-1 rounded-lg px-2 hover:bg-surface" popovertarget="month-list" aria-haspopup="dialog">${title}<span class="text-muted">${lineIcon('m8 10 4 4 4-4')}</span></button></h2>
${selected < last ? arrow(1, labels[1], 'm10 6 6 6-6 6') : html`<span class="w-11"></span>`}
${picker({
  id: 'month-list',
  title: noun === 'mês' ? 'Mês' : 'Fatura',
  content: html`${monthGrid(choices, (month, attributes, label) => html`<a href="${hrefOf(month)}" ${attributes}>${label}</a>`)}
${selected === current ? '' : html`<a id="current-month" class="button-quiet mt-4 w-full" href="${hrefOf(current)}">Ir para o mês atual</a>`}`,
})}</div>`
}
