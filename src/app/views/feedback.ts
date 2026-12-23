import { html } from 'hono/html'
import type { Fragment } from '../stream.ts'

const toastArea = (content: Fragment | '') =>
  html`<div id="toast" role="status" class="pointer-events-none fixed inset-x-0 bottom-24 z-20 flex justify-center px-4 md:bottom-8">${content}</div>`

/** Onde os avisos curtos aparecem. Fica em toda página. */
export const toastPlace = toastArea('')

/** Confirma o que terminou e some sozinho. O que deu errado não vem aqui: fica ao lado de quem pediu. */
export const toast = (message: string) =>
  // O ID novo recomeça a contagem quando dois avisos vêm seguidos.
  toastArea(html`<p id="toast-${crypto.randomUUID()}" class="toast">${message}</p>`)

/**
 * O texto do botão, que muda enquanto `signal` diz que o pedido está em andamento. O `_` no começo
 * do nome deixa o sinal só na tela. `isReady` é o sinal que libera o botão.
 */
export function waiting(signal: `_${string}`, label: string, busyLabel: string, isReady?: `_${string}`) {
  const disabled = isReady ? `$${signal} || !$${isReady}` : `$${signal}`
  return html`data-attr:disabled="${disabled}" data-attr:aria-busy="$${signal} ? 'true' : 'false'" data-text="$${signal} ? '${busyLabel}' : '${label}'"`
}

/** Um link que sai do app para o Google, o que pode demorar. */
export const googleLink = (attributes: { id: string; href: string; look: string }, label: string) =>
  html`<a id="${attributes.id}" class="${attributes.look}" href="${attributes.href}" data-on:click="$_opening_google = true" data-attr:aria-busy="$_opening_google ? 'true' : 'false'" data-text="$_opening_google ? 'Abrindo o Google…' : '${label}'">${label}</a>`
