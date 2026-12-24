import { html } from 'hono/html'
import type { Fragment } from '../stream.ts'
import { lineIcon } from './icons.ts'

type RowText = { label: string; hint?: string; value: Fragment | string }

const rowText = ({ label, hint, value }: RowText) =>
  html`<span class="min-w-0 flex-1">${label}${hint ? html`<span class="block text-sm text-muted">${hint}</span>` : ''}</span><span class="shrink-0 text-right text-muted">${value}</span>`

/** Uma linha de "nome e valor", para ler. */
export const infoRow = (id: string, text: RowText) =>
  html`<li id="${id}" class="flex min-h-12 items-center gap-4 border-b border-line py-2 last:border-0">${rowText(text)}</li>`

/** O sinal de que tocar na linha abre algo. */
export const chevron = html`<span class="text-muted">${lineIcon('m9 6 6 6-6 6')}</span>`

/** O texto que diz por que algo pedido numa folha não aconteceu. O que o dono digitou continua nos campos. */
export const problemText = (id: string, problem = '') =>
  html`<p id="${id}" role="alert" class="text-sm font-medium text-bad">${problem}</p>`

/** As iniciais ficam no lugar de foto ou logotipo, que viriam de outro site e não abririam sem rede. */
export function initials(name: string) {
  const [first = '', second = ''] = name.split(/[\s@._-]+/).filter(Boolean)
  return html`<span class="grid size-10 shrink-0 place-items-center rounded-full bg-surface text-sm font-semibold uppercase" aria-hidden="true">${first.charAt(0)}${second.charAt(0)}</span>`
}
