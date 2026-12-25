import { html, raw } from 'hono/html'
import type { Fragment } from '../stream.ts'
import { lineIcon } from './icons.ts'

const CLOSE_FILTERS = "document.getElementById('filter-dialog').close()"

export const option = (value: string, name: string, chosen: string) =>
  html`<option value="${value}" ${value === chosen ? 'selected' : ''}>${name}</option>`
export const labeled = (label: string, field: Fragment) =>
  html`<label class="block min-w-0 text-sm font-medium">${label}${field}</label>`
export const select = (name: string, label: string, options: Fragment) =>
  labeled(label, html`<select name="${name}" class="field">${options}</select>`)

/** O endereço com o que não está vazio. */
export const addressWith = (path: string, fields: Record<string, string>) => {
  const search = new URLSearchParams(Object.entries(fields).filter(([, value]) => value)).toString()
  return search ? path + '?' + search : path
}

/**
 * Os filtros moram no endereço, e a conexão ao vivo recomeça com eles. O Datastar não mexe no
 * formulário depois de aberto: uma atualização não apaga o que está sendo digitado nem fecha a folha.
 * `path` é a tela, e `path` com `/list` devolve só o que muda com os filtros.
 */
export const filterForm = ({
  path,
  text,
  placeholder,
  fields,
  submit,
  hidden = html``,
}: {
  path: string
  text: string
  placeholder: string
  fields: Fragment
  submit: string
  hidden?: Fragment
}) => html`<form id="filters" data-ignore-morph role="search" autocomplete="off" class="mt-4 flex gap-2" data-on:submit="document.activeElement.blur(); ${raw(CLOSE_FILTERS)}" data-on:input__debounce.150ms="history.replaceState(null, '', '${path}?' + new URLSearchParams([...new FormData(el)].filter(([, value]) => value))); @get('${path}/list' + location.search); document.getElementById('live').dispatchEvent(new CustomEvent('live'))">
${hidden}
<input type="search" name="q" value="${text}" placeholder="${placeholder}" aria-label="${placeholder}" class="field mt-0 min-h-11 min-w-0 flex-1">
<button type="button" id="open-filters" class="button-quiet shrink-0" aria-haspopup="dialog" data-on:click="document.getElementById('filter-dialog').showModal()">${lineIcon('M4 7h16M7 12h10M10 17h4')}Filtros</button>
<dialog id="filter-dialog" class="sheet" aria-labelledby="filter-title" data-on:click="evt.target === el && el.close()"><div class="space-y-4">
<div class="flex items-start justify-between gap-4"><h2 id="filter-title" tabindex="-1" autofocus class="pt-2 outline-none">Filtros</h2>
<button type="button" class="button-quiet shrink-0 border-0 px-3" aria-label="Fechar" data-on:click="${raw(CLOSE_FILTERS)}">${lineIcon('m6 6 12 12M18 6 6 18')}</button></div>
<div class="grid grid-cols-2 gap-x-3 gap-y-4">
${fields}</div>
<button class="button w-full">${submit}</button></div></dialog></form>`

/** O que está filtrado, em palavras. Tocar numa etiqueta tira só aquele filtro. Rótulo vazio não aparece. */
export function filterChips(chips: { label: string; without: string }[], clear: string) {
  const active = chips.filter(({ label }) => label)
  if (!active.length) return ''
  const chip = ({ label, without }: (typeof chips)[number]) =>
    html`<li class="max-w-full"><a class="filter-chip inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full border border-edge bg-panel pl-3 pr-2 text-sm hover:border-ink" href="${without}"><span class="sr-only">Tirar o filtro </span><span class="truncate">${label}</span><svg viewBox="0 0 24 24" class="size-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></a></li>`
  return html`<ul id="active-filters" aria-label="Filtros ligados" class="mt-3 flex flex-wrap items-center gap-2">${active.map(chip)}<li><a id="clear-filters" class="link px-1 text-sm" href="${clear}">Limpar filtros</a></li></ul>`
}

/** O título de uma coluna que não ordena. */
export const column = (label: string, look = '') => html`<span role="columnheader" class="${look}">${label}</span>`

/** O título de uma coluna que ordena. Tocar de novo inverte: `first` é a ordem do primeiro toque. */
export function sortableColumn<Order extends string>({
  label,
  order,
  first,
  up,
  down,
  address,
  look,
  before = '',
}: {
  label: string
  order: Order
  first: Order
  up: Order
  down: Order
  address: (order: Order) => string
  look: string
  before?: string
}) {
  const isActive = order === up || order === down
  const direction = order === up ? 'ascending' : 'descending'
  const arrow = order === up ? 'm7 14 5-5 5 5' : 'm7 10 5 5 5-5'
  const next = order === first ? (first === up ? down : up) : first
  return html`<span role="columnheader" aria-sort="${isActive ? direction : 'none'}" class="${look}">${before}<a class="inline-flex items-center gap-1 hover:text-ink ${isActive ? 'text-ink' : ''}" href="${address(next)}">${label}${isActive ? html`<svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="${arrow}"/></svg>` : ''}</a></span>`
}
