import { html } from 'hono/html'
import { money } from '../format.ts'
import { donut } from './donut.ts'

// A ordem importa: cores vizinhas se distinguem também por quem não vê todas elas.
const LOOKS = [
  { square: 'bg-share-1', arc: 'stroke-share-1' },
  { square: 'bg-share-2', arc: 'stroke-share-2' },
  { square: 'bg-share-3', arc: 'stroke-share-3' },
  { square: 'bg-share-4', arc: 'stroke-share-4' },
  { square: 'bg-share-5', arc: 'stroke-share-5' },
  { square: 'bg-share-6', arc: 'stroke-share-6' },
]
export const MAX_SHARES = LOOKS.length

/** `look` é o lugar da cor, de 0 a 5. Ela é da coisa, e não do tamanho: não muda quando outra fatia some. */
export type Share = { name: string; cents: number; look: number; href?: string }

/** A cor nunca aparece sem o nome ao lado. */
export const shareSquare = (look: number) =>
  html`<span class="size-3 shrink-0 rounded-[3px] ${LOOKS[look].square}" aria-hidden="true"></span>`

const percent = (part: number) => part.toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 })

/** Como um todo se divide. A legenda traz os valores, e tocar nela leva a `href`. Uma fatia só não diz nada. */
export function shareChart({
  id,
  title,
  center,
  shares,
  currency,
}: {
  id: string
  title: string
  center: { count: number; label: string }
  shares: Share[]
  currency: string
}) {
  const total = shares.reduce((sum, { cents }) => sum + cents, 0)
  if (shares.length < 2 || total <= 0) return ''
  const slices = shares.map(({ name, cents, look }) => ({
    title: `${name}: ${money(cents, currency)}, ${percent(cents / total)}`,
    value: cents,
    look: LOOKS[look].arc,
  }))
  const row = ({ name, cents, look, href }: Share) => {
    const content = html`${shareSquare(look)}<span class="min-w-0 flex-1"><span class="block truncate">${name}</span><span class="block text-sm text-muted tabular-nums">${money(cents, currency)}</span></span><strong class="font-semibold tabular-nums">${percent(cents / total)}</strong>`
    const shape = 'flex min-h-11 items-center gap-2 rounded-lg px-2 py-1'
    return html`<li>${href ? html`<a class="${shape} hover:bg-surface" href="${href}">${content}</a>` : html`<span class="${shape}">${content}</span>`}</li>`
  }
  return html`<section id="${id}" class="share-chart panel"><h2>${title}</h2><div class="mt-3 flex items-center gap-3">
<div class="w-28 shrink-0 text-sm sm:w-36">${donut({ label: `${title}, na ordem da lista ao lado, a partir do topo`, slices, center: html`<strong class="block text-2xl font-semibold text-ink tabular-nums">${center.count}</strong>${center.label}` })}</div>
<ul class="min-w-0 max-w-md flex-1">${shares.map(row)}</ul></div></section>`
}
