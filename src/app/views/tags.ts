import { html } from 'hono/html'
import { TAG_COLORS, TAG_NAME_LIMIT, type Tag, type TagColor } from '../../domain/tags.ts'
import { waiting } from './feedback.ts'
import { mainClass } from './layout.ts'
import { sheet } from './sheet.ts'

// O ID nasce no toque, e a repetição automática leva o mesmo. Se nascesse com o HTML, uma
// segunda escolha feita antes da resposta pareceria repetição e se perderia.
export const NEW_COMMAND = 'el.commandId.value = crypto.randomUUID()'
export const commandInput = html`<input type="hidden" name="commandId">`

const COLORS: Record<TagColor, { label: string; look: string }> = {
  orange: { label: 'Laranja', look: 'bg-tag-orange' },
  mustard: { label: 'Mostarda', look: 'bg-tag-mustard' },
  brown: { label: 'Marrom', look: 'bg-tag-brown' },
  teal: { label: 'Petróleo', look: 'bg-tag-teal' },
  sky: { label: 'Azul-claro', look: 'bg-tag-sky' },
  blue: { label: 'Azul', look: 'bg-tag-blue' },
  violet: { label: 'Violeta', look: 'bg-tag-violet' },
  grape: { label: 'Uva', look: 'bg-tag-grape' },
  pink: { label: 'Rosa', look: 'bg-tag-pink' },
  gray: { label: 'Cinza', look: 'bg-tag-gray' },
}
/** A cor nunca aparece sem o nome da tag ao lado. */
export const tagDot = ({ color }: Tag) =>
  html`<span class="size-3 shrink-0 rounded-full ${COLORS[color].look}" aria-hidden="true"></span>`

const tagRow = (tag: Tag, count: number) =>
  html`<li class="border-b border-line last:border-0"><a class="tag flex min-h-14 items-center gap-3 py-2 hover:underline" href="/transactions?tag=${encodeURIComponent(tag.tagId)}">${tagDot(tag)}<span class="min-w-0 flex-1 truncate">${tag.name}</span>
<span class="shrink-0 text-sm text-muted tabular-nums">${count === 1 ? '1 transação' : `${count} transações`} no mês</span></a></li>`

/** `counts` diz quantas transações do mês cada tag tem. */
export const tagsPage = (tags: Tag[], counts: Map<string, number>) => html`<main id="tags" class="${mainClass}">
<div class="flex items-center justify-between gap-4"><h1>Tags</h1><button type="button" id="new-tag" class="button" data-on:click="@get('/tags/new')">Criar tag</button></div>
<ul class="panel mt-4 py-1">${tags.map((tag) => tagRow(tag, counts.get(tag.tagId) ?? 0))}</ul></main>`

const colorChoice = (color: TagColor, isChosen: boolean) =>
  html`<label class="cursor-pointer"><input type="radio" name="color" value="${color}" class="peer sr-only" ${isChosen ? 'checked' : ''}><span class="block size-11 rounded-full border-4 border-panel ring-line peer-checked:ring-3 peer-checked:ring-ink peer-focus-visible:outline-3 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-focus ${COLORS[color].look}"></span><span class="sr-only">${COLORS[color].label}</span></label>`

/** Diz por que a tag não foi criada. O que o dono digitou continua no campo. */
export const tagProblem = (problem = '') =>
  html`<p id="tag-problem" role="alert" class="text-sm font-medium text-bad">${problem}</p>`

export const newTagSheet = () =>
  sheet({
    key: 'new-tag',
    title: 'Criar tag',
    isOpening: true,
    content: html`<form id="tag-form" class="space-y-4" autocomplete="off" data-init="$_tag_ready = el.checkValidity()" data-indicator:_creating_tag data-on:input="$_tag_ready = el.checkValidity()" data-on:submit="${NEW_COMMAND}; @post('/tags', {contentType: 'form'})">${commandInput}
<label class="block text-sm font-medium">Nome <input class="field" name="name" required maxlength="${TAG_NAME_LIMIT}"></label>
<fieldset><legend class="mb-2 text-sm font-medium">Cor</legend><div class="flex flex-wrap gap-2">${TAG_COLORS.map((color) => colorChoice(color, color === 'sky'))}</div></fieldset>
${tagProblem()}
<button class="button w-full" ${waiting('_creating_tag', 'Criar tag', 'Criando…', '_tag_ready')} disabled>Criar tag</button></form>`,
  })
