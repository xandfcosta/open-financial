import { html } from 'hono/html'
import { NAME_LIMIT } from '../../domain/chosen-names.ts'
import type { Account } from '../../domain/projection.ts'
import type { Fragment } from '../stream.ts'
import { commandInput, NEW_COMMAND } from './command.ts'
import { waiting } from './feedback.ts'

export type NamedBank = {
  itemId: string
  /** O que o dono escolheu para o banco. */
  chosenName?: string
  /** As que têm campo no formulário, com o nome que veio do banco. */
  accounts: Account[]
}

export const automaticName = ({ accounts }: NamedBank) => accounts[0]?.institution ?? 'Banco novo'

export const accountNameField = ({ accountId }: Account) => 'account:' + accountId

/** O campo já traz o nome em uso, seja o do dono ou o que veio do banco. */
const nameField = (field: string, texts: { label: string; chosenName?: string; automatic: string }) =>
  html`<label class="block text-sm font-medium">${texts.label} <input class="field font-semibold" name="${field}" value="${texts.chosenName ?? texts.automatic}" placeholder="${texts.automatic}" maxlength="${NAME_LIMIT}">${texts.chosenName ? html`<span class="mt-1 block font-normal text-muted">No banco: ${texts.automatic}</span>` : ''}</label>`

const bankField = (bank: NamedBank) =>
  nameField('bankName', { label: 'Banco', chosenName: bank.chosenName, automatic: automaticName(bank) })
const accountField = (account: Account, label: string) =>
  nameField(accountNameField(account), { label, chosenName: account.chosenName, automatic: account.name })

export function accountLabel({ kind, detail }: Account) {
  if (kind === 'bank') return 'Conta'
  return detail?.lastDigits ? 'Cartão final ' + detail.lastDigits : 'Cartão'
}

/** O botão só libera quando algum nome muda. Em branco, volta o que veio do banco. */
const namesForm = (itemId: string, fields: Fragment) =>
  html`<form id="bank-names" class="space-y-4" autocomplete="off" data-on:input="$_bank_renamed = [...el.querySelectorAll('.field')].some((field) => field.value.trim() !== field.defaultValue)" data-init="$_bank_renamed = false" data-indicator:_naming_bank data-on:submit="${NEW_COMMAND}; @post('/banks/names', {contentType: 'form'})">${commandInput}<input type="hidden" name="itemId" value="${itemId}">
${fields}
<button class="button-quiet" ${waiting('_naming_bank', 'Guardar nomes', 'Guardando…', '_bank_renamed')} disabled>Guardar nomes</button></form>`

export const bankNamesForm = (bank: NamedBank) =>
  namesForm(
    bank.itemId,
    html`${bankField(bank)}${bank.accounts.map((account) => accountField(account, accountLabel(account)))}`,
  )

/** Só os nomes de uma conta e do banco dela, com o logo ao lado. */
export const accountNamesForm = (bank: NamedBank, account: Account, logo: Fragment) =>
  namesForm(
    bank.itemId,
    html`${accountField(account, 'Nome')}<div class="flex items-start gap-3"><div class="pt-6">${logo}</div><div class="min-w-0 flex-1">${bankField(bank)}</div></div>`,
  )
