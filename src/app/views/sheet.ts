import { html } from 'hono/html'
import type { Fragment } from '../stream.ts'
import { lineIcon } from './icons.ts'

/** A folha que se abre sobre qualquer tela. Fica fora do que a conexão ao vivo redesenha, para nada se fechar sozinho. O toque fora fecha uma por vez: com um seletor aberto, só ele. */
export const sheetPlace = html`<dialog id="sheet" class="sheet" aria-labelledby="sheet-title" data-on:pointerdown="$_picker_open = Boolean(document.querySelector('.picker:popover-open'))" data-on:click="evt.target === el && !$_picker_open && el.close()" data-on:close="document.getElementById('sheet-content').replaceChildren()"><div id="sheet-content"></div></dialog>`

/** `key` diz de quem é a folha: com outra chave, ela começa do zero. Só `isOpening` a abre. */
export const sheet = ({
  key,
  title,
  isOpening,
  content,
}: {
  key: string
  title: Fragment | string
  isOpening: boolean
  content: Fragment
}) => html`<div id="sheet-content"><div id="sheet-${key}" class="space-y-4" ${isOpening ? html`data-init="document.getElementById('sheet').open || document.getElementById('sheet').showModal(); document.getElementById('sheet-title').focus()"` : ''}>
<div class="flex items-start justify-between gap-4"><h2 id="sheet-title" tabindex="-1" class="min-w-0 pt-2 break-words outline-none">${title}</h2>
<button type="button" class="button-quiet shrink-0 border-0 px-3" aria-label="Fechar" data-on:click="document.getElementById('sheet').close()">${lineIcon('m6 6 12 12M18 6 6 18')}</button></div>
${content}</div></div>`

/** `before` roda na tela antes de a folha se fechar. */
export const closedSheet = (before = '') =>
  html`<div id="sheet-content"><div id="sheet-done" data-init="${before}document.getElementById('sheet').close()"></div></div>`
