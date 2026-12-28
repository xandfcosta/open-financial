import { html } from 'hono/html'
import { nameOf, TRANSACTION_NAME_LIMIT } from '../../domain/edits.ts'
import type { Account, Transaction } from '../../domain/projection.ts'
import type { Tag } from '../../domain/tags.ts'
import { amountValue, dayLabel } from '../format.ts'
import { accountMark } from './account-origin.ts'
import { commandInput, NEW_COMMAND } from './command.ts'
import { fieldPickerRow, optionLabel } from './picker.ts'
import { problemText } from './rows.ts'
import { formSegment, SEGMENTS } from './segment.ts'
import { sheet } from './sheet.ts'
import { fieldRow, ROW_DATE, rows } from './sheet-rows.ts'
import { tagOptions } from './tags.ts'
import { typedFields, typedForm } from './typed-form.ts'

export const manualProblem = (problem?: string) => problemText('manual-problem', problem)

export const MANUAL_FORM = 'manual-form'
const IN_FORM = html`form="${MANUAL_FORM}"`

/**
 * Os campos do que o dono cria ou corrige. Moram no formulário `MANUAL_FORM` mesmo fora dele, para as outras linhas da
 * ficha, que são formulários à parte, ficarem entre eles e o botão.
 */
export function manualHero({ cents = 0, description = '' }: Partial<Transaction>) {
  return html`<div class="rounded-xl border border-line p-4">
<div role="radiogroup" aria-label="Tipo" class="${SEGMENTS} w-full *:flex-1">${formSegment('flow', 'out', 'Saiu', cents <= 0, IN_FORM)}${formSegment('flow', 'in', 'Entrou', cents > 0, IN_FORM)}</div>
<input class="bare-number mt-4 w-full rounded-lg bg-transparent text-center text-3xl font-semibold tabular-nums [font-stretch:115%] placeholder:text-muted" type="number" inputmode="decimal" min="0.01" max="1000000000" step="0.01" name="amount" form="${MANUAL_FORM}" aria-label="Valor" placeholder="0,00" value="${cents ? amountValue(cents) : ''}" required>
<input class="field mt-3 min-h-11 text-center" name="description" form="${MANUAL_FORM}" aria-label="Nome" placeholder="Nome" value="${description}" maxlength="${TRANSACTION_NAME_LIMIT}" required></div>`
}
const accountName = (account: Account) => optionLabel(accountMark(account), account.name)
export const manualRows = ({ day, accountId }: Partial<Transaction>, accounts: Account[]) =>
  html`${fieldRow('Dia', html`<input class="${ROW_DATE}" type="date" name="day" form="${MANUAL_FORM}" value="${day ?? ''}" required>`)}
${fieldPickerRow({
  id: 'account-row',
  label: 'Conta ou cartão',
  name: 'accountId',
  formId: MANUAL_FORM,
  options: accounts.map((account) => ({ value: account.accountId, label: accountName(account) })),
  chosen: accountId ?? accounts[0]?.accountId ?? '',
})}`

export const newTransactionSheet = ({ accounts, tags, today }: { accounts: Account[]; tags: Tag[]; today: string }) =>
  sheet({
    key: 'new-transaction',
    title: 'Nova transação',
    isOpening: true,
    content: typedFields(
      MANUAL_FORM,
      html`${manualHero({})}
${rows(html`${manualRows({ day: today }, accounts)}${fieldPickerRow({ id: 'tag-row', label: 'Tag', name: 'tagId', formId: MANUAL_FORM, options: tagOptions(tags), chosen: '' })}`)}
<p class="text-sm text-muted">Entra no mês e no orçamento. O saldo da conta e a fatura do cartão continuam os do banco.</p>
${typedForm({ id: MANUAL_FORM, path: '/transactions/manual', label: 'Criar transação', problem: manualProblem() })}`,
    ),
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
