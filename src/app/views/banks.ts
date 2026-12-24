import { html } from 'hono/html'
import { BANK_NAME_LIMIT } from '../../domain/bank-name.ts'
import type { ConnectionReport } from '../../domain/ports.ts'
import type { Account } from '../../domain/projection.ts'
import { capitalize, dateLabel, instantLabel } from '../format.ts'
import { commandInput, NEW_COMMAND } from './command.ts'
import { waiting } from './feedback.ts'
import { chevron, infoRow, initials, problemText } from './rows.ts'
import { sheet } from './sheet.ts'

export type BankConnection = {
  itemId: string
  /** O que o dono escolheu. */
  chosenName?: string
  accounts: Account[]
  report?: ConnectionReport
}
export type BanksData = {
  /** A chave do Pluggy está guardada? */
  hasKey: boolean
  connections: BankConnection[]
  hasDevCredential: boolean
  problem?: string
}

const passportLink = html`<a id="pluggy-passport" class="button-quiet" href="https://passport.pluggy.ai/" target="_blank" rel="noopener noreferrer">Abrir o Pluggy Passport</a>`

const automaticName = ({ accounts }: BankConnection) => accounts[0]?.institution ?? 'Banco novo'
const bankName = (bank: BankConnection) => bank.chosenName ?? automaticName(bank)

function contents({ accounts, report }: BankConnection) {
  const cards = accounts.filter(({ kind }) => kind === 'credit').length
  const count = (amount: number, one: string, many: string) =>
    amount ? [`${amount} ${amount === 1 ? one : many}`] : []
  const found = [...count(accounts.length - cards, 'conta', 'contas'), ...count(cards, 'cartão', 'cartões')]
  if (found.length) return found.join(', ')
  return report?.readAt ? 'Nenhuma conta' : 'A primeira leitura pode levar um minuto'
}

const lastRead = ({ report }: BankConnection) => (report?.readAt ? instantLabel(report.readAt) : 'Ainda não')

const bankRow = (bank: BankConnection) => html`<li class="border-b border-line last:border-0">
<form autocomplete="off" data-on:submit="@post('/banks/sheet', {contentType: 'form'})"><input type="hidden" name="itemId" value="${bank.itemId}">
<button class="bank flex min-h-16 w-full cursor-pointer items-center gap-3 py-2 text-left hover:underline">${initials(bankName(bank))}
<span class="min-w-0 flex-1"><span class="block truncate">${bankName(bank)}</span><span class="block text-sm text-muted">${contents(bank)}</span>${bank.report?.readAt ? html`<span class="block text-sm text-muted">Lido em ${instantLabel(bank.report.readAt)}</span>` : ''}</span>
${bank.report?.problem ? html`<span class="rounded-sm bg-attention px-1 text-sm font-medium text-on-attention">Aviso</span>` : ''}${chevron}</button></form></li>`

export const bankSettings = ({ hasKey, connections, hasDevCredential, problem }: BanksData) => {
  const devButton = hasDevCredential
    ? html`<button type="button" id="dev-credential" class="button-quiet" data-on:click="@post('/dev/credential')">Usar o .env</button>`
    : ''
  return html`<section id="banks" class="panel space-y-3"><div class="flex items-center justify-between gap-4"><h2>Bancos</h2>
<p class="text-sm ${hasKey ? 'font-medium text-good' : 'text-muted'}">${hasKey ? '✓ Pluggy conectado' : 'Desconectado'}</p></div>
${hasKey ? '' : html`<p class="text-sm text-muted">O Pluggy lê seus bancos para o app. Você conecta os bancos no site dele e traz a chave para cá.</p>`}
${connections.length ? html`<ul>${connections.map(bankRow)}</ul>` : ''}
${hasKey && !connections.length ? html`<p>Nenhum banco ainda. Adicione o primeiro para ver suas contas.</p>` : ''}
${problem ? problemText('banks-problem', problem) : ''}
<div class="flex flex-wrap gap-2">${
    hasKey
      ? html`<button type="button" id="add-bank" class="button" data-on:click="@get('/banks/new')">Adicionar banco</button>
<button type="button" id="change-key" class="button-quiet" data-on:click="@get('/credential')">Trocar chave do Pluggy</button>`
      : html`<button type="button" id="connect-pluggy" class="button" data-on:click="@get('/credential')">Conectar ao Pluggy</button>`
  }${devButton}</div>
<p class="text-sm text-muted">A chave fica cifrada só neste aparelho e nunca vai ao Drive.</p></section>`
}

export const keyProblem = (problem?: string) => problemText('key-problem', problem)

/** A chave vai no corpo do formulário, e nunca num sinal do Datastar. */
export const keySheet = (hasKey: boolean) =>
  sheet({
    key: 'pluggy-key',
    title: hasKey ? 'Trocar chave do Pluggy' : 'Conectar ao Pluggy',
    isOpening: true,
    content: html`<p class="text-muted">Os dois campos estão no Pluggy Passport.${hasKey ? ' Os bancos já adicionados continuam.' : ''}</p>
${passportLink}
<form id="key-form" class="space-y-4" data-init="$_key_ready = el.checkValidity()" data-indicator:_checking_key data-on:input="$_key_ready = el.checkValidity()" data-on:submit="@post('/credential', {contentType: 'form'})">
<label class="block text-sm font-medium">Client ID <input class="field" name="clientId" required autocomplete="off" spellcheck="false"></label>
<label class="block text-sm font-medium">Client Secret <input class="field" type="password" name="clientSecret" required autocomplete="off"></label>
${keyProblem()}
<button class="button w-full" ${waiting('_checking_key', 'Conferir e guardar', 'Conferindo no Pluggy…', '_key_ready')} disabled>Conferir e guardar</button></form>
${
  hasKey
    ? html`<div class="space-y-2 border-t border-line pt-4"><p class="text-sm text-muted">Desconectar apaga a chave e a lista de bancos deste aparelho. Suas contas e transações continuam aqui.</p>
<button type="button" id="disconnect" class="button-quiet" data-on:click="@post('/credential/forget')">Desconectar do Pluggy</button></div>`
    : ''
}`,
  })

export const bankProblem = (problem?: string) => problemText('bank-problem', problem)

export const newBankSheet = () =>
  sheet({
    key: 'new-bank',
    title: 'Adicionar banco',
    isOpening: true,
    content: html`<ol class="list-decimal space-y-1 pl-5"><li>Conecte o banco no Pluggy Passport.</li><li>Copie o Item ID da conexão nova.</li><li>Cole aqui.</li></ol>
${passportLink}
<form id="bank-form" class="space-y-4" data-init="$_bank_ready = el.checkValidity()" data-indicator:_checking_bank data-on:input="$_bank_ready = el.checkValidity()" data-on:submit="@post('/banks', {contentType: 'form'})">
<label class="block text-sm font-medium">Item ID <input class="field" name="itemId" required autocomplete="off" spellcheck="false"></label>
${bankProblem()}
<button class="button w-full" ${waiting('_checking_bank', 'Conferir e adicionar', 'Conferindo no Pluggy…', '_bank_ready')} disabled>Conferir e adicionar</button></form>`,
  })

/** O botão só libera quando o nome muda. Em branco, volta o automático. */
const nameForm = (bank: BankConnection) =>
  html`<form id="bank-name" class="flex items-end gap-2" autocomplete="off" data-on:input="$_bank_renamed = el.bankName.value.trim() !== el.bankName.defaultValue" data-init="$_bank_renamed = false" data-indicator:_naming_bank data-on:submit="${NEW_COMMAND}; @post('/banks/name', {contentType: 'form'})">${commandInput}<input type="hidden" name="itemId" value="${bank.itemId}">
<label class="min-w-0 flex-1 text-sm font-medium">Nome <input class="field" name="bankName" value="${bank.chosenName ?? ''}" placeholder="${automaticName(bank)}" maxlength="${BANK_NAME_LIMIT}"></label>
<button class="button-quiet" ${waiting('_naming_bank', 'Guardar', 'Guardando…', '_bank_renamed')} disabled>Guardar</button></form>`

export const bankSheet = (bank: BankConnection) => {
  const { itemId, accounts, report } = bank
  return sheet({
    key: 'bank-' + itemId,
    title: bankName(bank),
    isOpening: true,
    content: html`<p class="text-muted">${accounts.length ? accounts.map(({ name }) => name).join(', ') : contents(bank)}</p>
${nameForm(bank)}
${report?.problem ? html`<p class="attention break-words">${capitalize(report.problem)}.</p>` : ''}
<ul>${infoRow('bank-read', { label: 'Última leitura', value: lastRead(bank) })}
${report?.authorizedUntil ? infoRow('bank-authorization', { label: 'Autorização', hint: 'Renove no Pluggy Passport antes desta data', value: 'até ' + dateLabel(report.authorizedUntil) }) : ''}
${infoRow('bank-item', { label: 'Item ID', value: '…' + itemId.slice(-4) })}</ul>
${passportLink}
<form autocomplete="off" class="space-y-2 border-t border-line pt-4" data-on:submit="@post('/banks/remove', {contentType: 'form'})"><input type="hidden" name="itemId" value="${itemId}">
<p class="text-sm text-muted">Remover para as leituras. As transações que já vieram continuam aqui.</p>
<button id="remove-bank" class="button-quiet">Remover do app</button></form>`,
  })
}
