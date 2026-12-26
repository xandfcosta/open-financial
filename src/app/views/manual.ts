import { html } from 'hono/html'
import { nameOf, TRANSACTION_NAME_LIMIT } from '../../domain/edits.ts'
import type { Account, Transaction } from '../../domain/projection.ts'
import type { Tag } from '../../domain/tags.ts'
import { dayLabel } from '../format.ts'
import type { Fragment } from '../stream.ts'
import { commandInput, NEW_COMMAND } from './command.ts'
import { waiting } from './feedback.ts'
import { option } from './filters.ts'
import { problemText } from './rows.ts'
import { formSegment, SEGMENTS } from './segment.ts'
import { sheet } from './sheet.ts'

export const manualProblem = (problem?: string) => problemText('manual-problem', problem)

// O botão só libera com tudo preenchido e, na correção, com algo diferente do que está salvo.
const FORM_STATE = 'String(new URLSearchParams(new FormData(el)))'

/** O mesmo formulário cria e corrige. `more` são os campos que só existem ao criar. */
export function manualForm({
  transaction,
  accounts,
  today = '',
  more = html``,
}: {
  transaction?: Transaction
  accounts: Account[]
  /** O dia já preenchido ao criar. */
  today?: string
  more?: Fragment
}) {
  const { transactionId = '', cents = 0, day = today, description = '', accountId = '' } = transaction ?? {}
  const label = transaction ? 'Guardar' : 'Criar transação'
  return html`<form id="manual-form" class="space-y-4" autocomplete="off" data-init="$_entry_saved = ${FORM_STATE}; $_entry_ready = false" data-indicator:_saving_entry data-on:input="$_entry_ready = el.checkValidity() && ${FORM_STATE} !== $_entry_saved" data-on:submit="${NEW_COMMAND}; @post('/transactions/manual', {contentType: 'form'})">${commandInput}
<input type="hidden" name="transactionId" value="${transactionId}">
<div role="radiogroup" aria-label="Tipo" class="${SEGMENTS} w-full *:flex-1">${formSegment('flow', 'out', 'Saiu', cents <= 0)}${formSegment('flow', 'in', 'Entrou', cents > 0)}</div>
<div class="grid grid-cols-2 gap-3"><label class="block text-sm font-medium">Valor <input class="field min-h-11 tabular-nums" type="number" inputmode="decimal" name="amount" min="0.01" max="1000000000" step="0.01" placeholder="0,00" value="${cents ? String(Math.abs(cents) / 100) : ''}" required></label>
<label class="block text-sm font-medium">Dia <input class="field min-h-11" type="date" name="day" value="${day}" required></label></div>
<label class="block text-sm font-medium">Nome <input class="field min-h-11" name="description" value="${description}" maxlength="${TRANSACTION_NAME_LIMIT}" required></label>
<label class="block text-sm font-medium">Conta ou cartão <select class="field min-h-11" name="accountId">${accounts.map((account) => option(account.accountId, account.name, accountId))}</select></label>
${more}
${manualProblem()}
<button class="${transaction ? 'button-quiet' : 'button'} w-full" ${waiting('_saving_entry', label, 'Guardando…', '_entry_ready')} disabled>${label}</button></form>`
}

export const newTransactionSheet = ({ accounts, tags, today }: { accounts: Account[]; tags: Tag[]; today: string }) =>
  sheet({
    key: 'new-transaction',
    title: 'Nova transação',
    isOpening: true,
    content: html`${manualForm({
      accounts,
      today,
      more: html`<label class="block text-sm font-medium">Tag <select class="field min-h-11" name="tagId">${option('', 'Sem tag', '')}${tags.map((tag) => option(tag.tagId, tag.name, ''))}</select></label>`,
    })}
<p class="text-sm text-muted">Entra no mês e no orçamento. O saldo da conta e a fatura do cartão continuam os do banco.</p>`,
  })

/** Apagar não tem volta, então pede um segundo toque. */
export const deleteForm = ({ transactionId }: Transaction) =>
  html`<details id="delete-transaction"><summary class="button-quiet w-full list-none">Apagar transação</summary>
<form class="mt-3 space-y-3" autocomplete="off" data-on:submit="${NEW_COMMAND}; @post('/transactions/manual/delete', {contentType: 'form'})">${commandInput}<input type="hidden" name="transactionId" value="${transactionId}">
<p class="text-sm text-muted">Ela sai de todos os seus aparelhos e não volta.</p>
<button class="button w-full">Apagar de vez</button></form></details>`

/** A do dono e a do banco parecem a mesma. Só ele sabe se são. */
export function twinPanel(transaction: Transaction) {
  const { twin } = transaction
  if (!twin) return ''
  const [manual, fromBank] = transaction.manual ? [transaction, twin] : [twin, transaction]
  const source = twin.manual ? 'Você criou' : 'O banco mandou'
  return html`<form id="twin" class="space-y-3 rounded-lg bg-surface p-3" autocomplete="off" data-on:submit="${NEW_COMMAND}; @post('/transactions/twin', {contentType: 'form'})">${commandInput}
<input type="hidden" name="transactionId" value="${manual.transactionId}"><input type="hidden" name="otherTransactionId" value="${fromBank.transactionId}">
<div class="space-y-1"><p class="font-medium">Parece repetida</p><p class="text-sm break-words text-muted">${source} “${nameOf(twin)}”, ${dayLabel(twin.day).toLowerCase()}, com o mesmo valor. Até você decidir, as duas contam.</p>
<p class="text-sm text-muted">Se juntar, fica a do banco, com a sua tag, o seu nome e o seu mês.</p></div>
<div class="flex flex-wrap gap-2"><button name="choice" value="merge" class="button">Juntar as duas</button><button name="choice" value="keep" class="button-quiet">São diferentes</button></div></form>`
}
