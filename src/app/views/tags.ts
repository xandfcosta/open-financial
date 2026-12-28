import { html } from 'hono/html'
import { BUDGETS, type Budget } from '../../domain/budgets.ts'
import { TAG_COLORS, TAG_NAME_LIMIT, type Tag, type TagColor } from '../../domain/tags.ts'
import { budgetSquare } from './budgets.ts'
import { commandInput, NEW_COMMAND } from './command.ts'
import { waiting } from './feedback.ts'
import { mainClass } from './layout.ts'
import { optionLabel, type PickerOption } from './picker.ts'
import { sheet } from './sheet.ts'

const COLORS: Record<TagColor, { label: string; look: string; bar: string }> = {
  orange: { label: 'Laranja', look: 'bg-tag-orange', bar: 'fill-tag-orange' },
  mustard: { label: 'Mostarda', look: 'bg-tag-mustard', bar: 'fill-tag-mustard' },
  brown: { label: 'Marrom', look: 'bg-tag-brown', bar: 'fill-tag-brown' },
  teal: { label: 'Petróleo', look: 'bg-tag-teal', bar: 'fill-tag-teal' },
  sky: { label: 'Azul-claro', look: 'bg-tag-sky', bar: 'fill-tag-sky' },
  blue: { label: 'Azul', look: 'bg-tag-blue', bar: 'fill-tag-blue' },
  violet: { label: 'Violeta', look: 'bg-tag-violet', bar: 'fill-tag-violet' },
  grape: { label: 'Uva', look: 'bg-tag-grape', bar: 'fill-tag-grape' },
  pink: { label: 'Rosa', look: 'bg-tag-pink', bar: 'fill-tag-pink' },
  gray: { label: 'Cinza', look: 'bg-tag-gray', bar: 'fill-tag-gray' },
}
/** A cor nunca aparece sem o nome da tag ao lado. */
export const tagDot = ({ color }: Tag) =>
  html`<span class="size-3 shrink-0 rounded-full ${COLORS[color].look}" aria-hidden="true"></span>`

/** As opções de um seletor de tag. Em branco é sem tag. */
export const tagOptions = (tags: Tag[]): PickerOption[] => [
  { value: '', label: 'Sem tag' },
  ...tags.map((tag) => ({ value: tag.tagId, label: optionLabel(tagDot(tag), tag.name) })),
]

export const tagBarColor = ({ color }: Tag) => COLORS[color].bar

const tagRow = (tag: Tag, count: number, budget: Budget | undefined) =>
  html`<li class="tag flex items-center gap-3 border-b border-line last:border-0"><a class="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2 hover:underline" href="/transactions?tag=${encodeURIComponent(tag.tagId)}">${tagDot(tag)}<span class="min-w-0 flex-1"><span class="block truncate">${tag.name}</span><span class="block text-sm text-muted tabular-nums">${count === 1 ? '1 transação' : `${count} transações`} no mês</span></span></a>
<button type="button" value="${tag.tagId}" class="tag-budget flex min-h-11 max-w-1/2 shrink-0 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm hover:bg-surface ${budget ? 'border-line' : 'border-dashed border-edge font-medium'}" aria-label="Orçamento de ${tag.name}: ${budget?.name ?? 'nenhum'}. Trocar" data-on:click="@get('/tags/budget?id=' + encodeURIComponent(el.value))">${budget ? html`${budgetSquare(budget)}<span class="min-w-0 text-left">${budget.name}</span>` : 'Dar orçamento'}</button></li>`

/** `counts` diz quantas transações do mês cada tag tem, e `budgetOf`, em que orçamento ela cai. */
export const tagsPage = (
  tags: Tag[],
  counts: Map<string, number>,
  budgetOf: (tag: Tag) => Budget | undefined,
) => html`<main id="tags" class="${mainClass}">
<div class="flex items-center justify-between gap-4"><h1>Tags</h1><button type="button" id="new-tag" class="button" data-on:click="@get('/tags/new')">Criar tag</button></div>
<ul class="panel mt-4 py-1">${tags.map((tag) => tagRow(tag, counts.get(tag.tagId) ?? 0, budgetOf(tag)))}</ul></main>`

const colorChoice = (color: TagColor, isChosen: boolean) =>
  html`<label class="cursor-pointer"><input type="radio" name="color" value="${color}" class="peer sr-only" ${isChosen ? 'checked' : ''}><span class="block size-11 rounded-full border-4 border-panel ring-line peer-checked:ring-3 peer-checked:ring-ink peer-focus-visible:outline-3 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-focus ${COLORS[color].look}"></span><span class="sr-only">${COLORS[color].label}</span></label>`

/** Diz por que a tag não foi criada. O que o dono digitou continua no campo. */
export const tagProblem = (problem = '') =>
  html`<p id="tag-problem" role="alert" class="text-sm font-medium text-bad">${problem}</p>`

/** `transactionId` é a transação de onde o dono veio, que já recebe a tag. */
export const newTagSheet = (transactionId = '') =>
  sheet({
    key: 'new-tag',
    title: 'Criar tag',
    isOpening: true,
    content: html`<form id="tag-form" class="space-y-4" autocomplete="off" data-init="$_tag_ready = el.checkValidity()" data-indicator:_creating_tag data-on:input="$_tag_ready = el.checkValidity()" data-on:submit="${NEW_COMMAND}; @post('/tags', {contentType: 'form'})">${commandInput}<input type="hidden" name="transactionId" value="${transactionId}">
<label class="block text-sm font-medium">Nome <input class="field" name="name" required maxlength="${TAG_NAME_LIMIT}"></label>
<fieldset><legend class="mb-2 text-sm font-medium">Cor</legend><div class="flex flex-wrap gap-2">${TAG_COLORS.map((color) => colorChoice(color, color === 'sky'))}</div></fieldset>
<label class="block text-sm font-medium">Orçamento <select class="field min-h-11" name="budgetId" required><option value="">Escolha um</option>${BUDGETS.map(({ id, name }) => html`<option value="${id}">${name}</option>`)}</select></label>
${tagProblem()}
<button class="button w-full" ${waiting('_creating_tag', 'Criar tag', 'Criando…', '_tag_ready')} disabled>Criar tag</button></form>`,
  })
