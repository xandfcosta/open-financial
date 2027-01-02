import { html } from 'hono/html'
import { type Budgets, isSaved } from '../../domain/budgets.ts'
import { nameOf } from '../../domain/edits.ts'
import { type GroupTotal, groupTotals, type LinkedGroup } from '../../domain/linked-groups.ts'
import type { Transaction } from '../../domain/projection.ts'
import type { Tag } from '../../domain/tags.ts'
import { money, shortDayLabel } from '../format.ts'
import { lineIcon } from './icons.ts'
import { sheet } from './sheet.ts'
import { LINK_PATH, OPEN_GROUP, transactionAmount, transactionLabel } from './transaction-list.ts'

/** A linha da ficha que leva ao grupo. */
export const linkedRow = (transactionId: string, group: LinkedGroup | undefined) =>
  group
    ? html`<button type="button" id="linked-row" value="${transactionId}" class="sheet-row w-full cursor-pointer rounded-xl border border-line text-left hover:bg-surface" data-on:click="${OPEN_GROUP}"><span class="text-muted">${lineIcon(LINK_PATH)}</span><span class="font-medium">Ver as ${group.transactions.length} ligadas</span><span class="-mr-1 ml-auto text-muted">${lineIcon('m10 7 5 5-5 5')}</span></button>`
    : ''

const amount = (label: string, cents: number, currency: string, look: string) =>
  html`<div><dt class="text-sm text-muted">${label}</dt><dd class="text-lg font-semibold tabular-nums ${look}">${money(cents, currency)}</dd></div>`

/** Só com entrada e saída há o que comparar. */
function totalPanel({ currency, received, paid }: GroupTotal) {
  const left = received - paid
  return html`<div class="group-total rounded-xl border border-line px-4 py-3"><dl class="grid grid-cols-2 gap-4">${received ? amount('Entrou', received, currency, 'text-good') : ''}${paid ? amount('Saiu', paid, currency, 'text-bad') : ''}</dl>${
    received && paid
      ? html`<p class="mt-2 flex items-baseline justify-between gap-4 border-t border-line pt-2 font-semibold"><span>${left < 0 ? 'Faltou' : 'Sobrou'}</span><span class="text-lg tabular-nums ${left < 0 ? 'text-bad' : 'text-good'}">${money(Math.abs(left), currency)}</span></p>`
      : ''
  }</div>`
}

/** O grupo inteiro, com a conta dele no alto. As dele vêm marcadas. `transactionId` é a de onde o dono veio. */
export function linkedGroupSheet(
  group: Omit<LinkedGroup, 'transactions'> & { transactions: Transaction[] },
  { transactionId, tags, budgets }: { transactionId: string; tags: Tag[]; budgets: Budgets },
) {
  const { transactions, gone } = group
  // Dentro de um ano só, o ano não diz nada.
  const isOneYear = new Set(transactions.map(({ day }) => day.slice(0, 4))).size === 1
  const row = (transaction: Transaction) => {
    const { text, look } = transactionAmount(transaction, isSaved(budgets, transaction))
    const isCurrent = transaction.transactionId === transactionId
    return html`<li><button type="button" value="${transaction.transactionId}" ${isCurrent ? html`aria-current="true"` : ''} class="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left hover:bg-surface aria-[current=true]:bg-surface" data-on:click="@get('/transactions/sheet?id=' + encodeURIComponent(el.value))"><span class="min-w-0 flex-1"><span class="block font-semibold break-words">${nameOf(transaction)}</span><span class="flex min-w-0 items-center gap-2 text-sm text-muted"><span class="shrink-0">${shortDayLabel(transaction.day)}${isOneYear ? '' : ' ' + transaction.day.slice(0, 4)}</span>${transactionLabel(transaction, tags)}</span></span><span class="shrink-0 tabular-nums ${look}">${text}</span><span class="-mr-1 text-muted">${lineIcon('m10 7 5 5-5 5')}</span></button></li>`
  }
  const goneNames = gone.map(nameOf).join(', ')
  return sheet({
    key: 'linked-' + transactionId,
    title: `${transactions.length} ligadas`,
    isOpening: true,
    content: html`${groupTotals(group).map(totalPanel)}
<ul id="linked-group" class="divide-y divide-line overflow-hidden rounded-xl border border-line">${transactions.map(row)}</ul>
${gone.length ? html`<p id="linked-gone" class="text-sm break-words text-muted">Não ${gone.length === 1 ? 'está' : 'estão'} mais na conta: ${goneNames}.</p>` : ''}
<p class="text-sm text-muted">Esta conta é só do grupo, com o valor cheio de cada uma. Ela não muda os totais do mês.</p>`,
  })
}
