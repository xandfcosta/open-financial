import { html } from 'hono/html'

/** Uma das opções lado a lado. A escolhida fica no sinal `_name`. */
export const segment = (name: string, value: string, label: string, isChosen: boolean, more = html``) =>
  html`<label class="grid min-h-10 cursor-pointer place-items-center px-3 text-sm has-checked:bg-ink has-checked:font-semibold has-checked:text-on-ink has-disabled:cursor-default has-disabled:opacity-45 has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-focus"><input type="radio" class="sr-only" name="${name}" value="${value}" data-bind:_${name} ${isChosen ? 'checked' : ''} ${more}>${label}</label>`
export const SEGMENTS = 'inline-flex shrink-0 overflow-hidden rounded-lg border border-edge'
