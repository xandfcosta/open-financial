import { html } from 'hono/html'
import type { Fragment } from '../stream.ts'

/** As linhas de uma ficha, num quadro só. */
export const rows = (content: Fragment) =>
  html`<div class="divide-y divide-line rounded-xl border border-line">${content}</div>`

/** Uma linha com o campo nela mesma. O campo usa `ROW_FIELD`. */
export const fieldRow = (label: string, field: Fragment) =>
  html`<label class="sheet-row"><span class="shrink-0 text-muted">${label}</span>${field}</label>`
export const ROW_FIELD =
  'min-h-11 min-w-0 flex-1 rounded-lg bg-transparent text-right font-medium placeholder:font-normal placeholder:text-muted'
export const ROW_DATE = 'min-h-11 min-w-0 rounded-lg bg-transparent font-medium ml-auto'
