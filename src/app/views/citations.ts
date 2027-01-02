import { html } from 'hono/html'
import { type Budgets, isSaved } from '../../domain/budgets.ts'
import { type CitedNames, citedName, codeOf, type NotePart, typedNote } from '../../domain/citations.ts'
import { NOTE_LIMIT, nameOf } from '../../domain/edits.ts'
import type { AnyTransaction, StoredTransaction, Transaction } from '../../domain/projection.ts'
import { shortDayLabel } from '../format.ts'
import type { Fragment } from '../stream.ts'
import { lineIcon } from './icons.ts'
import { transactionAmount } from './transaction-list.ts'

export type Citations = {
  /** A descrição desta, com as citadas pelo nome. */
  note: { parts: NotePart[]; names: CitedNames }
  /** As que citam esta, com a descrição de cada uma. */
  citing: { transaction: StoredTransaction; parts: NotePart[] }[]
}

const OPEN = "@get('/transactions/sheet?id=' + encodeURIComponent(el.value))"

/** O nome leva à ficha da citada. A que saiu da conta só diz qual era. */
const citedLink = (name: string, { transactionId, removed }: AnyTransaction) =>
  removed
    ? html`<span class="cited font-semibold">${name}</span> <span class="text-sm text-muted">(não está mais na conta)</span>`
    : html`<button type="button" value="${transactionId}" class="cited link inline cursor-pointer text-left font-semibold" data-on:click="${OPEN}">${name}</button>`

/** `typed` diz de qual busca a lista é, e `names`, os nomes que o texto já usa. */
export const citableList = (
  found: Transaction[],
  budgets: Budgets,
  { typed, names }: { typed: string; names: CitedNames },
) =>
  html`<div id="citable" role="listbox" aria-label="Transações para citar" data-typed="${typed}">${
    found.length
      ? found.map((transaction, index) => {
          const code = codeOf(transaction)
          const { text, look } = transactionAmount(transaction, isSaved(budgets, transaction))
          return html`<button type="button" role="option" id="citable-${index}" tabindex="-1" value="${code}" data-name="${citedName(transaction, code, names)}" aria-selected="${String(index === 0)}" class="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-1.5 text-left hover:bg-surface aria-selected:bg-surface"><span class="min-w-0 flex-1"><span class="block truncate font-medium">${nameOf(transaction)}</span><span class="block text-sm text-muted">${shortDayLabel(transaction.day)}</span></span><span class="shrink-0 tabular-nums ${look}">${text}</span></button>`
        })
      : html`<p class="px-3 py-2 text-sm text-muted">Nenhuma transação com esse nome ou valor.</p>`
  }</div>`

/**
 * As transações para o `#` que o dono digitou. No computador abre junto do campo e filtra pelo que se digita nele. No
 * celular é um seletor com a busca dentro, alto para a lista não ficar atrás do teclado. Quem a move é `cite-field.ts`.
 */
const citePicker = (transactionId: string) =>
  html`<div id="cite-picker" class="picker max-md:h-[80dvh]" popover role="dialog" aria-label="Citar transação" data-id="${transactionId}" data-on:cite__debounce.150ms="@get('/transactions/citable?' + new URLSearchParams({id: el.dataset.id, ...evt.detail}))">
<div class="md:hidden"><div class="flex items-center justify-between gap-4"><h3 class="font-semibold">Citar transação</h3><button type="button" class="-mr-2 min-h-11 cursor-pointer rounded-lg px-2 text-sm text-muted hover:text-ink" popovertarget="cite-picker" popovertargetaction="hide">Fechar</button></div>
<input id="cite-search" type="search" class="field mb-2 min-h-11" aria-label="Buscar por nome ou valor" placeholder="Nome ou valor" autocomplete="off" enterkeyhint="go"></div>
<div id="citable"></div>
<p class="mt-2 border-t border-line px-3 pt-3 text-sm text-muted max-md:hidden">Setas e Enter escolhem, Esc fecha.</p></div>`

/**
 * A descrição. Com alguma citada, aparece como texto, com os nomes sendo links, e um toque nela abre o campo. `formId` é o
 * formulário que a guarda.
 */
export function noteField(transactionId: string, { parts, names }: Citations['note'], formId: string) {
  const typed = typedNote(parts)
  const isRead = Object.keys(names).length > 0
  return html`<div class="rounded-xl border border-line px-4 py-3">
<div id="note-read" class="cursor-text" ${isRead ? '' : 'hidden'}><div class="flex items-center justify-between gap-4"><span class="text-muted">Descrição</span><button type="button" id="edit-note" class="-my-2 -mr-2 min-h-11 cursor-pointer rounded-lg px-2 text-sm font-medium text-muted hover:text-ink">Editar</button></div>
<p class="mt-1 break-words whitespace-pre-line">${parts.map((part) => (typeof part === 'string' ? part : citedLink(part.name, part.transaction)))}</p></div>
<div id="note-edit" ${isRead ? 'hidden' : ''}><label class="block text-muted">Descrição <textarea id="sheet-note" class="field min-h-20 py-2" name="note" form="${formId}" rows="2" maxlength="${Math.max(NOTE_LIMIT, typed.length)}" placeholder="Ex.: recebi metade em dinheiro">${typed}</textarea></label>
<input type="hidden" id="cited-names" name="citedNames" form="${formId}" value="${JSON.stringify(names)}">
<p id="note-problem" role="alert" class="text-sm font-medium text-bad"></p>
<button type="button" id="cite" class="-mb-1 flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-muted hover:text-ink"><span aria-hidden="true">#</span>Citar outra transação</button></div>
${citePicker(transactionId)}</div>`
}

/** Quem cita esta, com a frase inteira: é ela que diz por quê. */
export const citingPanel = ({ transactionId }: AnyTransaction, citing: Citations['citing']): Fragment | '' =>
  citing.length
    ? html`<section id="citing" class="overflow-hidden rounded-xl border border-line"><h3 class="px-4 pt-3 text-muted">Citada em</h3><div class="divide-y divide-line">${citing.map(
        ({ transaction, parts }) =>
          html`<button type="button" value="${transaction.transactionId}" class="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left hover:bg-surface" data-on:click="${OPEN}"><span class="min-w-0 flex-1"><span class="block font-semibold break-words">${nameOf(transaction)}</span><span class="block break-words whitespace-pre-line text-muted">“${parts.map(
            (part) => {
              if (typeof part === 'string') return part
              return part.transaction.transactionId === transactionId
                ? html`<strong class="font-semibold text-ink">${part.name}</strong>`
                : part.name
            },
          )}”</span></span><span class="-mr-1 text-muted">${lineIcon('m10 7 5 5-5 5')}</span></button>`,
      )}</div></section>`
    : ''
