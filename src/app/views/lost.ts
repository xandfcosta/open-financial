import { html } from 'hono/html'
import { nameOf } from '../../domain/edits.ts'
import type { AnyTransaction, StoredTransaction } from '../../domain/projection.ts'
import type { LostTransaction } from '../../domain/relinks.ts'
import type { Tag } from '../../domain/tags.ts'
import { dayLabel, money } from '../format.ts'
import { commandInput, NEW_COMMAND } from './command.ts'
import { sheet } from './sheet.ts'

/** Avisa que o banco apagou transações em que o dono tinha mexido. */
export function lostNotice(count: number) {
  if (!count) return ''
  const title = count === 1 ? '1 transação sumiu' : `${count} transações sumiram`
  return html`<section id="lost" class="panel mt-4 flex items-center justify-between gap-4 py-3"><p><strong class="font-semibold">${title}</strong> do banco, com escolhas suas</p>
<button type="button" class="button-quiet shrink-0" data-on:click="@get('/transactions/lost')">Conferir</button></section>`
}

const about = ({ day, cents, currency }: AnyTransaction) => `${dayLabel(day)}, ${money(cents, currency)}`

function lostForm({ transaction, candidates }: LostTransaction, tags: Tag[]) {
  const tag = tags.find(({ tagId }) => tagId === transaction.tagId)
  const candidate = (each: StoredTransaction) =>
    html`<button name="nextId" value="${each.transactionId}" class="candidate block w-full rounded-lg border border-edge px-3 py-2 text-left hover:border-ink"><span class="block font-medium break-words">${nameOf(each)}</span><span class="block text-sm text-muted tabular-nums">${about(each)}</span></button>`
  return html`<form class="lost space-y-3 rounded-lg bg-surface p-3" autocomplete="off" data-on:submit="${NEW_COMMAND}; @post('/transactions/lost', {contentType: 'form'})">${commandInput}<input type="hidden" name="transactionId" value="${transaction.transactionId}">
<div><h3 class="font-semibold break-words">${nameOf(transaction)}</h3><p class="text-sm text-muted tabular-nums">${about(transaction)}</p>${tag ? html`<p class="text-sm text-muted">Tag: ${tag.name}</p>` : ''}</div>
${candidates.length ? html`<p class="text-sm">É alguma destas?</p>${candidates.map(candidate)}` : html`<p class="text-sm">Ainda não chegou nenhuma parecida.</p>`}
<button name="nextId" value="" class="button-quiet w-full">Ela não voltou</button></form>`
}

/** O dono diz qual é a nova de cada uma que o banco apagou. */
export const lostSheet = (lost: LostTransaction[], tags: Tag[]) =>
  sheet({
    key: 'lost',
    title: 'Sumiram do banco',
    isOpening: true,
    content: html`<p class="text-sm text-muted">Às vezes o banco apaga uma transação e a manda de novo, com outra identificação. Escolha qual é a nova, e ela recebe a tag, o nome e o resto que você tinha posto.</p>
${lost.map((each) => lostForm(each, tags))}`,
  })
