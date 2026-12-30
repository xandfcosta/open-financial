import { html } from 'hono/html'
import { countedCents } from '../../domain/month-count.ts'
import type { Transaction } from '../../domain/projection.ts'
import { splitOf } from '../../domain/split.ts'
import type { Tag } from '../../domain/tags.ts'
import { amountValue, money } from '../format.ts'
import { optionLabel, savedRow } from './picker.ts'
import { ROW_FIELD } from './sheet-rows.ts'
import { tagDot } from './tags.ts'

/** O campo de cada tag no formulário começa assim, seguido do ID dela. */
export const PART_FIELD = 'part:'

const OVER = 'As partes passam do valor'

/** Refaz a cada tecla quanto fica na tag da transação. A divisão só se guarda se sobrar algo para ela. */
const SHOW_OWN = `const fields = [...el.querySelectorAll('input')]; const left = fields.reduce((sum, field) => sum - Math.round(Number(field.value) * 100), Number(el.dataset.whole)); document.getElementById('split-own').textContent = left > 0 ? (left / 100).toLocaleString('pt-BR', {style: 'currency', currency: el.dataset.currency}) : '${OVER}'; document.getElementById('split-save').disabled = left <= 0 || fields.some((field) => !field.validity.valid)`

/** Divide o valor entre a tag da transação e outras. Ela precisa ter uma tag, que fica com o resto. */
export function splitRow(transaction: Transaction, tags: Tag[]) {
  const { transactionId, currency, tagId, split = [] } = transaction
  const main = tags.find((tag) => tag.tagId === tagId)
  if (!main) return ''
  const whole = Math.abs(countedCents(transaction))
  const valid = splitOf(transaction)
  const amounts = new Map(split.map((part) => [part.tagId, part.cents]))
  // As que já têm uma parte vêm primeiro: são as que o dono vai querer corrigir.
  const others = tags
    .filter((tag) => tag !== main)
    .sort((a, b) => Number(amounts.has(b.tagId)) - Number(amounts.has(a.tagId)))
  const field = (tag: Tag) =>
    html`<label class="flex min-h-12 items-center gap-3 px-3"><span class="flex min-w-0 items-center gap-2">${optionLabel(tagDot(tag), tag.name)}</span><input class="${ROW_FIELD} bare-number tabular-nums" type="number" inputmode="decimal" min="0.01" step="0.01" name="${PART_FIELD}${tag.tagId}" placeholder="0,00" value="${amounts.has(tag.tagId) ? amountValue(amounts.get(tag.tagId) ?? 0) : ''}"></label>`
  const [first] = others
  const shown = split.length === 1 && first ? optionLabel(tagDot(first), first.name) : `${split.length} outras tags`
  const active = valid ? shown : 'Não cabe mais'
  const own = valid?.own ?? (split.length ? 0 : whole)
  return savedRow({
    id: 'split-row',
    label: 'Dividir entre tags',
    value: split.length ? active : 'Não',
    form: { id: 'split-choice', path: '/transactions/split', transactionId },
    content: html`<p class="px-3 pb-2 text-sm text-muted">Diga quanto vai para cada tag. O resto fica em ${main.name}.</p>
<div data-whole="${whole}" data-currency="${currency}" data-on:input="${SHOW_OWN}">${others.map(field)}</div>
<div class="sticky bottom-0 space-y-3 border-t border-line bg-panel pt-3 pb-1"><p class="flex items-center justify-between gap-3 px-3 font-semibold"><span class="flex min-w-0 items-center gap-2">${optionLabel(tagDot(main), main.name)}</span><span id="split-own" class="shrink-0 text-right tabular-nums" role="status">${own > 0 ? money(own, currency) : OVER}</span></p>
<button id="split-save" class="button w-full" disabled>Guardar divisão</button>
${split.length ? html`<button name="undo" value="1" class="button-quiet w-full" formnovalidate>Desfazer divisão</button>` : ''}</div>`,
  })
}

/** O valor diminuiu depois da divisão, e as partes não cabem mais nele. */
export function splitProblem(transaction: Transaction, tags: Tag[]) {
  const main = tags.find(({ tagId }) => tagId === transaction.tagId)
  if (!main || !transaction.split || splitOf(transaction)) return ''
  return html`<div id="split-problem" class="space-y-1 rounded-lg bg-surface p-3"><p class="font-medium">A divisão entre tags não vale mais.</p><p class="text-sm text-muted">As partes passam do que a transação conta agora, e tudo conta em ${main.name}. Corrija ou desfaça em "Dividir entre tags".</p></div>`
}
