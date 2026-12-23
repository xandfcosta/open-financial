import { html } from 'hono/html'
import type { Transaction } from '../../domain/projection.ts'
import { TAG_NAME_LIMIT, type Tag } from '../../domain/tags.ts'

// O ID nasce no toque, e a repetição automática leva o mesmo. Se nascesse com o HTML, uma
// segunda escolha feita antes da resposta pareceria repetição e se perderia.
const NEW_COMMAND = 'el.commandId.value = crypto.randomUUID()'
const commandInput = html`<input type="hidden" name="commandId">`

/** A tag de uma transação. Sem `autocomplete`, o Firefox mostraria a escolha antiga ao recarregar. */
export function tagPicker({ transactionId, tagId, description }: Transaction, tags: Tag[]) {
  const option = (value: string, name: string) =>
    html`<option value="${value}" ${value === (tagId ?? '') ? 'selected' : ''}>${name}</option>`
  return html`<form id="tag-${transactionId}" class="tag-picker" autocomplete="off" data-on:change="${NEW_COMMAND}; @post('/transactions/tag', {contentType: 'form'})">
${commandInput}<input type="hidden" name="transactionId" value="${transactionId}">
<select name="tagId" aria-label="Tag de ${description}" class="mt-1 min-h-9 max-w-36 cursor-pointer rounded-lg border border-line bg-panel px-2 text-sm ${tagId ? 'text-ink' : 'text-muted'}">${option('', 'Sem tag')}${tags.map((tag) => option(tag.tagId, tag.name))}</select></form>`
}

export const tagSettings = (tags: Tag[], message?: string) => html`<div id="tag-settings" class="space-y-3">
<ul class="flex flex-wrap gap-2">${tags.map(({ name }) => html`<li class="tag max-w-full truncate rounded-full border border-line px-3 py-1 text-sm">${name}</li>`)}</ul>
<form class="flex items-end gap-2" autocomplete="off" data-on:submit="${NEW_COMMAND}; @post('/tags', {contentType: 'form'})">${commandInput}
${
  // O ID muda quando a lista muda: assim o campo volta vazio depois de criar.
  html`<label class="block min-w-0 flex-1 text-sm font-medium">Nova tag <input id="tag-name-${tags.length}" class="field" name="name" required maxlength="${TAG_NAME_LIMIT}"></label>`
}
<button class="button">Criar</button></form>
${message ? html`<p role="status" class="text-sm font-medium text-accent">${message}</p>` : ''}</div>`
