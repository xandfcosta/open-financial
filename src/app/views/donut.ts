import { html } from 'hono/html'
import type { Slice } from '../donut-arcs.ts'
import type { Fragment } from '../stream.ts'

/**
 * O gráfico de rosca do app, com um texto no centro. A cor nunca basta: quem usa põe a legenda ao lado, na mesma
 * ordem. `current` é uma expressão do Datastar com as fatias, para o anel que muda enquanto o dono mexe na tela.
 */
export const donut = ({
  label,
  slices,
  whole = 0,
  current,
  center,
}: {
  label: string
  slices: Slice[]
  whole?: number
  current?: string
  center: Fragment
}) => html`<div class="relative"><share-donut class="block aspect-square" label="${label}" whole="${whole}" slices="${JSON.stringify(slices)}" ${current ? html`data-attr:slices="${current}"` : ''}></share-donut>
<p class="pointer-events-none absolute inset-0 grid place-content-center text-center text-muted">${center}</p></div>`
