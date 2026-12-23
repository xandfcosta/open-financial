import { html } from 'hono/html'
import type { Account, Transaction } from '../../domain/projection.ts'
import type { Tag } from '../../domain/tags.ts'
import { dayLabel, movement } from '../format.ts'
import { sheet } from './sheet.ts'
import { commandInput, NEW_COMMAND, tagDot } from './tags.ts'

/** A passagem pelas transações sem tag de um mês, uma após a outra. */
export type Triage = { month: string; left: number }

const tagButton = (tag: Tag, isChosen: boolean) =>
  html`<button name="tagId" value="${tag.tagId}" aria-pressed="${isChosen}" class="flex min-h-12 min-w-0 cursor-pointer items-center gap-2 rounded-lg border px-3 text-left ${isChosen ? 'border-ink bg-surface font-semibold ring-1 ring-ink' : 'border-edge hover:border-ink'}">${tagDot(tag)}<span class="truncate">${tag.name}</span></button>`

const tagForm = ({ transactionId, tagId }: Transaction, tags: Tag[], triage: Triage | undefined) =>
  html`<form id="tag-choice" autocomplete="off" data-on:submit="${NEW_COMMAND}; @post('/transactions/tag', {contentType: 'form'})">${commandInput}
<input type="hidden" name="transactionId" value="${transactionId}"><input type="hidden" name="triage" value="${triage?.month ?? ''}">
<div class="grid grid-cols-2 gap-2">${tags.map((tag) => tagButton(tag, tag.tagId === tagId))}</div>
${tagId ? html`<button name="tagId" value="" class="button-quiet mt-3">Tirar a tag</button>` : ''}</form>`

const countForm = ({ transactionId, excluded }: Transaction) =>
  html`<form id="month-count" autocomplete="off" data-on:change="${NEW_COMMAND}; @post('/transactions/month-count', {contentType: 'form'})">${commandInput}
<input type="hidden" name="transactionId" value="${transactionId}">
<label class="flex min-h-11 cursor-pointer items-center gap-3"><input type="checkbox" name="excluded" value="1" class="size-5 accent-ink" ${excluded ? 'checked' : ''}>Não contar no mês</label></form>`

const triageBar = ({ month, left }: Triage, transactionId: string) =>
  html`<div class="flex items-center justify-between gap-4"><p id="triage-left" class="text-muted">${left === 1 ? 'Falta 1' : `Faltam ${left}`}</p>
<button type="button" id="skip" class="button-quiet" value="${transactionId}" data-on:click="@get('/transactions/sheet?triage=${month}&after=' + encodeURIComponent(el.value))" ${left < 2 ? 'disabled' : ''}>Pular</button></div>`

export function transactionSheet({
  transaction,
  account,
  tags,
  isOpening,
  triage,
}: {
  transaction: Transaction
  account: Account | undefined
  tags: Tag[]
  isOpening: boolean
  triage?: Triage
}) {
  const { transactionId, description, cents, currency, day, excluded } = transaction
  return sheet({
    key: transactionId,
    title: description,
    isOpening,
    content: html`<p class="text-muted"><strong class="font-semibold tabular-nums ${cents > 0 ? 'text-good' : 'text-bad'}">${movement(cents, currency)}</strong>, ${account?.name ?? 'Conta'}, ${dayLabel(day)}</p>
${excluded ? '' : tagForm(transaction, tags, triage)}
${triage ? triageBar(triage, transactionId) : countForm(transaction)}`,
  })
}
