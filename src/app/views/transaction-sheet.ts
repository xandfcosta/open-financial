import { html } from 'hono/html'
import { BUDGETS, type Budgets, budgetOf, isSaved } from '../../domain/budgets.ts'
import { shiftMonth } from '../../domain/day.ts'
import { NOTE_LIMIT, nameOf, TRANSACTION_NAME_LIMIT, usualMonth } from '../../domain/edits.ts'
import { choiceForName } from '../../domain/ignored-names.ts'
import { countedCents, MONTH_CHOICES, type MonthChoice, monthChoiceOf } from '../../domain/month-count.ts'
import type { Account, Transaction } from '../../domain/projection.ts'
import { canRecur } from '../../domain/recurring.ts'
import type { Tag } from '../../domain/tags.ts'
import { dayLabel, money, monthLabel } from '../format.ts'
import { accountOrigin } from './account-origin.ts'
import { commandInput, NEW_COMMAND } from './command.ts'
import { waiting } from './feedback.ts'
import { option } from './filters.ts'
import { deleteForm, manualForm, twinPanel } from './manual.ts'
import { sheet } from './sheet.ts'
import { tagDot } from './tags.ts'
import { transactionAmount } from './transaction-list.ts'

/** A passagem pelas transações sem tag de um mês, uma após a outra. */
export type Triage = { month: string; left: number }

const tagButton = (tag: Tag, isChosen: boolean) =>
  html`<button name="tagId" value="${tag.tagId}" aria-pressed="${String(isChosen)}" class="flex min-h-12 min-w-0 cursor-pointer items-center gap-2 rounded-lg border px-3 text-left ${isChosen ? 'border-ink bg-surface font-semibold ring-1 ring-ink' : 'border-edge hover:border-ink'}">${tagDot(tag)}<span class="truncate">${tag.name}</span></button>`

const tagForm = ({ transactionId, tagId }: Transaction, tags: Tag[], triage: Triage | undefined) =>
  html`<form id="tag-choice" autocomplete="off" data-on:submit="${NEW_COMMAND}; @post('/transactions/tag', {contentType: 'form'})">${commandInput}
<input type="hidden" name="transactionId" value="${transactionId}"><input type="hidden" name="triage" value="${triage?.month ?? ''}">
<div class="grid grid-cols-2 gap-2">${tags.map((tag) => tagButton(tag, tag.tagId === tagId))}</div>
${tagId ? html`<button name="tagId" value="" class="button-quiet mt-3">Tirar a tag</button>` : ''}</form>`

/** Troca o orçamento só desta transação. A tag continua a mesma. */
function budgetForm(transaction: Transaction, budgets: Budgets) {
  const { transactionId, budgetId } = transaction
  const fromTag = budgetOf(budgets, { ...transaction, budgetId: undefined })
  return html`<form id="budget-choice" autocomplete="off" data-on:change="${NEW_COMMAND}; @post('/transactions/budget', {contentType: 'form'})">${commandInput}
<input type="hidden" name="transactionId" value="${transactionId}">
<label class="block text-sm font-medium">Orçamento só desta transação <select class="field min-h-11" name="budgetId"><option value="">${fromTag ? `O da tag: ${fromTag.name}` : 'Nenhum'}</option>${BUDGETS.map(({ id, name }) => html`<option value="${id}" ${id === budgetId ? 'selected' : ''}>${name}</option>`)}</select></label></form>`
}

/** Por que o app deixou a transação fora do mês sozinho, para o dono poder discordar. */
function movementReason({ ownMovement, cents }: Transaction, otherAccount: Account | undefined) {
  if (!ownMovement) return ''
  const { kind, other } = ownMovement
  const what =
    kind === 'bill'
      ? 'Parece o pagamento da fatura. As compras do cartão já contam uma a uma.'
      : 'Parece uma transferência entre suas contas.'
  const why = other
    ? `O mesmo valor ${cents < 0 ? 'entrou em' : 'saiu de'} ${otherAccount?.name ?? 'outra conta'}, ${dayLabel(other.day).toLowerCase()}.`
    : 'O texto do cartão diz que é um pagamento.'
  const fix = other
    ? 'Se não for isso, escolha "Contar" abaixo: a outra ponta também volta a contar, a menos que combine com outra transação.'
    : 'Se não for isso, escolha "Contar" abaixo.'
  return html`<div id="movement-reason" class="space-y-1 rounded-lg bg-surface p-3"><p class="font-medium">${what}</p><p class="text-sm text-muted">${why} ${fix}</p></div>`
}

const CHOICES: Record<MonthChoice, { label: string; effect: string }> = {
  count: { label: 'Contar', effect: 'Entra nas somas do mês e nos orçamentos.' },
  hide: { label: 'Só esconder', effect: 'Sai da lista e dos orçamentos, mas pesa no que sobra.' },
  ignore: { label: 'Não contar', effect: 'Não entra em conta nenhuma.' },
}

const countForm = (transaction: Transaction) =>
  html`<form id="month-count" autocomplete="off" data-on:change="${NEW_COMMAND}; @post('/transactions/month-count', {contentType: 'form'})">${commandInput}
<input type="hidden" name="transactionId" value="${transaction.transactionId}">
<fieldset><legend class="text-sm font-medium">No mês</legend>${MONTH_CHOICES.map(
    (choice) =>
      html`<label class="flex min-h-11 cursor-pointer items-center gap-3 py-1"><input type="radio" name="choice" value="${choice}" class="size-5 shrink-0 accent-ink" ${choice === monthChoiceOf(transaction) ? 'checked' : ''}><span>${CHOICES[choice].label}<span class="block text-sm text-muted">${CHOICES[choice].effect}</span></span></label>`,
  )}</fieldset></form>`

/** `similar` é quantas da conta têm o nome desta, com ela. */
const ignoredNameForm = ({ transactionId }: Transaction, choice: MonthChoice, similar: number) =>
  html`<form id="ignored-name" autocomplete="off" data-on:change="${NEW_COMMAND}; @post('/transactions/ignored-name', {contentType: 'form'})">${commandInput}
<input type="hidden" name="transactionId" value="${transactionId}">
<label class="block text-sm font-medium">Todas as parecidas <select class="field min-h-11" name="choice">${option('count', 'Contar', choice)}${option('hide', 'Só esconder', choice)}${option('ignore', 'Nunca contar', choice)}</select></label>
<p class="mt-1 text-sm text-muted">${similar === 1 ? 'Esta' : `As ${similar}`} e as próximas com este nome, nesta conta. O que você escolher em uma só vale mais.</p></form>`

const recurringForm = ({ transactionId }: Transaction, isRecurring: boolean) =>
  html`<form id="recurring-choice" autocomplete="off" data-on:change="${NEW_COMMAND}; @post('/transactions/recurring', {contentType: 'form'})">${commandInput}
<input type="hidden" name="transactionId" value="${transactionId}">
<label class="flex min-h-11 cursor-pointer items-center gap-3"><input type="checkbox" name="recurring" value="1" class="size-5 accent-ink" ${isRecurring ? 'checked' : ''}><span>Recorrente<span class="block text-sm text-muted">Vem todo mês. Vale para todas com este nome.</span></span></label></form>`

/** O botão só libera quando o nome muda. */
const nameForm = (transaction: Transaction) =>
  html`<form id="name-choice" autocomplete="off" data-init="$_renamed = false" data-indicator:_renaming data-on:input="$_renamed = el.transactionName.value.trim() !== el.transactionName.defaultValue" data-on:submit="${NEW_COMMAND}; @post('/transactions/name', {contentType: 'form'}); $_renamed = false">${commandInput}
<input type="hidden" name="transactionId" value="${transaction.transactionId}">
<div class="flex items-end gap-2"><label class="min-w-0 flex-1 text-sm font-medium">Nome <input class="field" name="transactionName" value="${nameOf(transaction)}" maxlength="${TRANSACTION_NAME_LIMIT}"></label>
<button class="button-quiet" ${waiting('_renaming', 'Guardar', 'Guardando…', '_renamed')} disabled>Guardar</button></div>
${transaction.name ? html`<button name="transactionName" value="" class="link mt-2 cursor-pointer text-sm">Voltar ao nome do banco</button>` : ''}</form>`

/** Quanto conta e por quê, num formulário só: a descrição costuma explicar a diferença. */
function detailsForm(transaction: Transaction) {
  const { transactionId, cents, currency, excluded, note = '' } = transaction
  const counted = countedCents(transaction)
  const amount = html`<label class="block text-sm font-medium">Valor que conta no mês <input class="field min-h-11 tabular-nums" type="number" inputmode="decimal" name="amount" min="0.01" max="${Math.abs(cents) / 100}" step="0.01" placeholder="O valor todo" value="${counted === cents ? '' : String(Math.abs(counted) / 100)}"></label>
<p class="text-sm text-muted">De ${money(Math.abs(cents), currency)}. Em branco, conta o valor todo.</p>`
  return html`<form id="details-choice" class="space-y-2" autocomplete="off" data-init="$_details_changed = false" data-indicator:_saving_details data-on:input="$_details_changed = el.checkValidity() && [el.amount, el.note].some((field) => field && field.value.trim() !== field.defaultValue)" data-on:submit="${NEW_COMMAND}; @post('/transactions/details', {contentType: 'form'}); $_details_changed = false">${commandInput}
<input type="hidden" name="transactionId" value="${transactionId}">
${excluded ? '' : amount}
<label class="block text-sm font-medium">Descrição <textarea class="field min-h-20 py-2" name="note" rows="2" maxlength="${NOTE_LIMIT}" placeholder="Ex.: recebi metade em dinheiro">${note}</textarea></label>
<button class="button-quiet w-full" ${waiting('_saving_details', 'Guardar', 'Guardando…', '_details_changed')} disabled>Guardar</button></form>`
}

const MONTHS_AROUND = 6

/** Troca o mês em que a transação conta. O dia dela não muda. */
function monthForm(transaction: Transaction) {
  const { transactionId, closingMonth, referenceMonth } = transaction
  const ownMonth = usualMonth(transaction)
  const chosen = !referenceMonth || referenceMonth === ownMonth ? '' : referenceMonth
  const around = Array.from({ length: MONTHS_AROUND * 2 + 1 }, (_, index) =>
    shiftMonth(ownMonth, index - MONTHS_AROUND),
  )
  const months = [...new Set([...around, chosen || ownMonth])].sort()
  return html`<form id="reference-month" autocomplete="off" data-on:change="${NEW_COMMAND}; @post('/transactions/reference-month', {contentType: 'form'})">${commandInput}
<input type="hidden" name="transactionId" value="${transactionId}">
<label class="block text-sm font-medium">Mês em que conta <select class="field min-h-11" name="month">${months.map(
    (month) =>
      month === ownMonth
        ? option('', `${monthLabel(month)}, ${closingMonth ? 'o da fatura' : 'o do dia'}`, chosen)
        : option(month, monthLabel(month), chosen),
  )}</select></label></form>`
}

const triageBar = ({ month, left }: Triage, transactionId: string) =>
  html`<div class="flex items-center justify-between gap-4"><p id="triage-left" class="text-muted">${left === 1 ? 'Falta 1' : `Faltam ${left}`}</p>
<button type="button" id="skip" class="button-quiet" value="${transactionId}" data-on:click="@get('/transactions/sheet?triage=${month}&after=' + encodeURIComponent(el.value))" ${left < 2 ? 'disabled' : ''}>Pular</button></div>`

export function transactionSheet({
  transaction,
  accounts,
  tags,
  budgets,
  isRecurring,
  similar,
  isOpening,
  triage,
}: {
  transaction: Transaction
  accounts: Account[]
  tags: Tag[]
  budgets: Budgets
  isRecurring: boolean
  /** Quantas da conta têm o nome desta, com ela. */
  similar: number
  isOpening: boolean
  triage?: Triage
}) {
  const { transactionId, description, cents, day, excluded, hidden, name, manual } = transaction
  const accountWith = (id: string | undefined) => accounts.find(({ accountId }) => accountId === id)
  const account = accountWith(transaction.accountId)
  const { text, look } = transactionAmount(transaction, isSaved(budgets, transaction))
  return sheet({
    key: transactionId,
    title: nameOf(transaction),
    isOpening,
    content: html`<p class="text-muted"><strong class="font-semibold tabular-nums ${look}">${text}</strong>, ${accountOrigin(account)}, ${dayLabel(day)}${manual ? ', criada por você' : ''}</p>
${name ? html`<p id="bank-description" class="text-sm break-words text-muted">No banco: ${description}</p>` : ''}
${triage ? '' : html`${twinPanel(transaction)}${manual ? manualForm({ transaction, accounts }) : nameForm(transaction)}`}
${movementReason(transaction, accountWith(transaction.ownMovement?.other?.accountId))}
${excluded ? '' : tagForm(transaction, tags, triage)}
${excluded || triage || cents >= 0 ? '' : budgetForm(transaction, budgets)}
${(excluded && !hidden) || triage ? '' : monthForm(transaction)}
${triage ? '' : detailsForm(transaction)}
${!triage && canRecur(budgets, transaction) ? recurringForm(transaction, isRecurring) : ''}
${triage ? triageBar(triage, transactionId) : html`${countForm(transaction)}${manual ? deleteForm(transaction) : ignoredNameForm(transaction, choiceForName(account, transaction) ?? 'count', similar)}`}`,
  })
}
