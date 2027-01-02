import { html } from 'hono/html'
import { BUDGETS, type Budgets, budgetOf, isSaved } from '../../domain/budgets.ts'
import { shiftMonth } from '../../domain/day.ts'
import { nameOf, TRANSACTION_NAME_LIMIT, usualMonth } from '../../domain/edits.ts'
import { choiceForName } from '../../domain/ignored-names.ts'
import type { LinkedGroup } from '../../domain/linked-groups.ts'
import { countedCents, MONTH_CHOICES, type MonthChoice, monthChoiceOf } from '../../domain/month-count.ts'
import type { Account, Transaction } from '../../domain/projection.ts'
import { canRecur } from '../../domain/recurring.ts'
import { splitOf } from '../../domain/split.ts'
import type { Tag } from '../../domain/tags.ts'
import { amountValue, dayLabel, money, monthLabel } from '../format.ts'
import type { Fragment } from '../stream.ts'
import { accountOrigin } from './account-origin.ts'
import { budgetSquare } from './budgets.ts'
import { type Citations, citingPanel, noteField } from './citations.ts'
import { commandInput, NEW_COMMAND } from './command.ts'
import { lineIcon } from './icons.ts'
import { linkedRow } from './linked-group.ts'
import { deleteForm, MANUAL_FORM, manualHero, manualProblem, manualRows, twinPanel } from './manual.ts'
import { monthGrid } from './month-picker.ts'
import { operationLabel } from './operation.ts'
import { optionLabel, savedOptions, savedRow } from './picker.ts'
import { sheet } from './sheet.ts'
import { fieldRow, ROW_FIELD, rows } from './sheet-rows.ts'
import { splitProblem, splitRow } from './split.ts'
import { tagDot, tagOptions } from './tags.ts'
import { transactionAmount } from './transaction-list.ts'
import { typedFields, typedForm } from './typed-form.ts'

/** A passagem pelas transações sem tag de um mês, uma após a outra. */
export type Triage = { month: string; left: number }

const tagButton = (tag: Tag) =>
  html`<button name="tagId" value="${tag.tagId}" class="flex min-h-12 min-w-0 cursor-pointer items-center gap-2 rounded-lg border border-edge px-3 text-left hover:border-ink">${tagDot(tag)}<span class="truncate">${tag.name}</span></button>`

/** Em "Dar tags" elas ficam à vista: são muitas transações seguidas, e cada uma leva um toque só. */
const triageTags = ({ transactionId }: Transaction, tags: Tag[], triage: Triage) =>
  html`<form id="tag-choice" autocomplete="off" data-on:submit="${NEW_COMMAND}; @post('/transactions/tag', {contentType: 'form'})">${commandInput}
<input type="hidden" name="transactionId" value="${transactionId}"><input type="hidden" name="triage" value="${triage.month}">
<div class="grid grid-cols-2 gap-2">${tags.map(tagButton)}</div></form>`

function tagRow(transaction: Transaction, tags: Tag[]) {
  const { transactionId, tagId, currency } = transaction
  const options = tagOptions(tags)
  // A tag que esta versão não conhece aparece como sem tag.
  const chosen = options.find(({ value }) => value === tagId) ?? options[0]
  const split = splitOf(transaction)
  return savedRow({
    id: 'tag-row',
    label: 'Tag',
    value: split
      ? html`${chosen.label}<span class="shrink-0 font-normal text-muted tabular-nums">${money(split.own, currency)}</span>`
      : chosen.label,
    form: { id: 'tag-choice', path: '/transactions/tag', transactionId },
    content: html`${savedOptions('tagId', options, chosen.value)}
<button type="button" id="create-tag" value="${transactionId}" class="mt-2 flex min-h-12 w-full cursor-pointer items-center gap-2 border-t border-line px-3 pt-2 text-left font-semibold" data-on:click="@get('/tags/new?transaction=' + encodeURIComponent(el.value))">${lineIcon('M12 5v14M5 12h14')}Criar tag</button>`,
  })
}

/** Troca o orçamento só desta transação. A tag continua a mesma. */
function budgetRow(transaction: Transaction, budgets: Budgets) {
  const { transactionId, budgetId = '' } = transaction
  if (splitOf(transaction))
    return html`<div id="budget-row" class="sheet-row"><span class="shrink-0 text-muted">Orçamento</span><span class="ml-auto text-right font-medium">O da tag de cada parte</span></div>`
  const fromTag = budgetOf(budgets, { ...transaction, budgetId: undefined })
  const budget = budgetOf(budgets, transaction)
  const options = [
    { value: '', label: fromTag ? `O da tag: ${fromTag.name}` : 'Nenhum' },
    ...BUDGETS.map((each) => ({ value: each.id, label: optionLabel(budgetSquare(each), each.name) })),
  ]
  return savedRow({
    id: 'budget-row',
    label: 'Orçamento',
    value: budget ? optionLabel(budgetSquare(budget), budget.name) : 'Nenhum',
    form: { id: 'budget-choice', path: '/transactions/budget', transactionId },
    content: html`<p class="px-3 pb-2 text-sm text-muted">Vale só para esta transação.</p>${savedOptions('budgetId', options, budgetId)}`,
  })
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
    ? 'Se não for isso, abra "Mais opções" e escolha "Contar": a outra ponta também volta a contar, a menos que combine com outra transação.'
    : 'Se não for isso, abra "Mais opções" e escolha "Contar".'
  return html`<div id="movement-reason" class="space-y-1 rounded-lg bg-surface p-3"><p class="font-medium">${what}</p><p class="text-sm text-muted">${why} ${fix}</p></div>`
}

const CHOICES: Record<MonthChoice, { label: string; effect: string }> = {
  count: { label: 'Contar', effect: 'Entra nas somas do mês e nos orçamentos.' },
  hide: { label: 'Só esconder', effect: 'Sai da lista e dos orçamentos, mas pesa no que sobra.' },
  ignore: { label: 'Não contar', effect: 'Não entra em conta nenhuma.' },
}

const countRow = (transaction: Transaction) =>
  savedRow({
    id: 'count-row',
    label: 'No mês',
    value: CHOICES[monthChoiceOf(transaction)].label,
    form: { id: 'month-count', path: '/transactions/month-count', transactionId: transaction.transactionId },
    content: savedOptions(
      'choice',
      MONTH_CHOICES.map((value) => ({ value, ...CHOICES[value] })),
      monthChoiceOf(transaction),
    ),
  })

const NAME_CHOICES: Record<MonthChoice, string> = { count: 'Contar', hide: 'Só esconder', ignore: 'Nunca contar' }

/** `similar` é quantas da conta têm o nome desta, com ela. */
const similarRow = ({ transactionId }: Transaction, chosen: MonthChoice, similar: number) =>
  savedRow({
    id: 'similar-row',
    label: 'Todas as parecidas',
    value: NAME_CHOICES[chosen],
    form: { id: 'ignored-name', path: '/transactions/ignored-name', transactionId },
    content: html`<p class="px-3 pb-2 text-sm text-muted">${similar === 1 ? 'Esta' : `As ${similar}`} e as próximas com este nome, nesta conta. O que você escolher em uma só vale mais.</p>${savedOptions(
      'choice',
      MONTH_CHOICES.map((value) => ({ value, label: NAME_CHOICES[value] })),
      chosen,
    )}`,
  })

const recurringForm = ({ transactionId }: Transaction, isRecurring: boolean) =>
  html`<form id="recurring-choice" autocomplete="off" data-on:change="${NEW_COMMAND}; @post('/transactions/recurring', {contentType: 'form'})">${commandInput}
<input type="hidden" name="transactionId" value="${transactionId}">
<label class="sheet-row cursor-pointer py-2"><span class="text-muted">Recorrente<span class="block text-sm">Vem todo mês. Vale para todas com este nome.</span></span><input type="checkbox" name="recurring" value="1" class="ml-auto size-5 shrink-0 accent-ink" ${isRecurring ? 'checked' : ''}></label></form>`

const DETAILS_FORM = 'details-choice'

/** Diz a cada tecla se o campo está diferente do que veio do banco, que é o `placeholder` dele. */
const showRestore = (restoreId: string, isSame: string) =>
  `document.getElementById('${restoreId}').hidden = !el.value.trim() || ${isSame}`

/** Volta o campo ao que veio do banco e guarda. Só aparece quando os dois são diferentes. */
const restoreButton = ({ id, field, label, isShown }: { id: string; field: string; label: string; isShown: boolean }) =>
  html`<button type="button" id="${id}" value="${field}" class="absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center rounded-lg text-muted hover:text-ink" aria-label="${label}" title="${label}" data-on:click="const field = document.getElementById(el.value); field.value = field.placeholder; field.dispatchEvent(new Event('input', {bubbles: true})); field.form.requestSubmit()" ${isShown ? '' : 'hidden'}>${lineIcon('M4 5v5h5M4.6 10a8 8 0 1 1-.6 4')}</button>`

/**
 * O valor em destaque é o que conta no mês, e se muda nele mesmo. O real, do banco, aparece menor embaixo quando os dois
 * são diferentes.
 */
function amountField(transaction: Transaction, { text, look }: { text: string; look: string }) {
  const { cents, currency } = transaction
  const whole = Math.abs(cents) / 100
  const counted = countedCents(transaction)
  // "−R$ " na frente do campo: o que o formato da moeda põe antes do primeiro algarismo.
  const prefix = text.split(/\d/)[0]
  return html`<div class="relative"><label class="flex items-baseline justify-center gap-2 text-3xl font-semibold tabular-nums [font-stretch:115%] ${look}"><span aria-hidden="true">${prefix.trim()}</span><input id="sheet-amount" class="bare-number field-sizing-content max-w-44 min-w-16 rounded-t-md border-b border-dashed border-edge bg-transparent text-center" type="number" inputmode="decimal" min="0.01" max="${whole}" step="0.01" name="countedAmount" form="${DETAILS_FORM}" aria-label="Valor que conta no mês" placeholder="${amountValue(cents)}" value="${amountValue(counted)}" data-on:input="${showRestore('restore-amount', 'Number(el.value) === Number(el.placeholder)')}; document.getElementById('real-amount').hidden = document.getElementById('restore-amount').hidden"></label>${restoreButton({ id: 'restore-amount', field: 'sheet-amount', label: 'Voltar ao valor do banco', isShown: counted !== cents })}</div>
<p id="real-amount" class="mt-1 text-sm text-muted tabular-nums" ${counted === cents ? 'hidden' : ''}>de ${money(Math.abs(cents), currency)}</p>`
}

/** O valor e o nome. A que não conta no mês mostra só o valor do banco. */
function hero(transaction: Transaction, budgets: Budgets, isEditable: boolean) {
  const { excluded, name, description } = transaction
  const { text, look } = transactionAmount(transaction, isSaved(budgets, transaction))
  const amount =
    isEditable && !excluded
      ? amountField(transaction, { text, look })
      : html`<p id="sheet-amount" class="text-3xl font-semibold tabular-nums [font-stretch:115%] ${look}">${text}</p>`
  const nameField = html`<div class="relative mt-3"><input id="sheet-name" class="field mt-0 min-h-11 px-11 text-center" name="transactionName" form="${DETAILS_FORM}" aria-label="Nome" placeholder="${description}" value="${nameOf(transaction)}" maxlength="${TRANSACTION_NAME_LIMIT}" data-on:input="${showRestore('restore-name', 'el.value.trim() === el.placeholder.trim()')}">${restoreButton({ id: 'restore-name', field: 'sheet-name', label: 'Voltar ao nome do banco', isShown: Boolean(name) })}</div>`
  return html`<div class="rounded-xl border border-line p-4 text-center">${amount}
${isEditable ? nameField : html`<p class="mt-2 font-medium break-words">${nameOf(transaction)}</p>`}</div>`
}

/** O valor da criada à mão já é do dono. A parte que conta fica à parte, para não mudar o valor dela sem querer. */
function countedRow(transaction: Transaction) {
  const { cents, currency } = transaction
  const counted = countedCents(transaction)
  return fieldRow(
    'Quanto conta',
    html`<input class="${ROW_FIELD} bare-number tabular-nums" type="number" inputmode="decimal" name="countedAmount" form="${MANUAL_FORM}" min="0.01" step="0.01" placeholder="Tudo: ${money(Math.abs(cents), currency)}" value="${counted === cents ? '' : String(Math.abs(counted) / 100)}">`,
  )
}

const bankRow = (label: string, value: Fragment | string) =>
  value ? html`<div><dt class="text-sm text-muted">${label}</dt><dd class="break-words">${value}</dd></div>` : ''

/** O que veio do banco e não se muda. O que ele não informou não aparece. */
function bankPanel(transaction: Transaction, account: Account | undefined) {
  const { description, day, pending, cents, counterparty = '' } = transaction
  return html`<section id="bank-data" class="rounded-xl border border-line px-4 py-3"><h3 class="text-sm font-medium text-muted">Dados do banco</h3>
<dl class="mt-2 space-y-2">${bankRow('Nome', html`<span id="bank-description">${description}</span>`)}
${bankRow(cents < 0 ? 'Quem recebeu' : 'Quem pagou', counterparty)}
${bankRow('Tipo de operação', operationLabel(transaction))}
${bankRow('Dia', dayLabel(day) + (pending ? ', ainda pendente' : ''))}
${bankRow('Conta', accountOrigin(account))}</dl></section>`
}

/** O que se muda pouco, fechado. A linha diz o que nela foge do comum, e continua aberta depois de uma escolha. */
const moreOptions = (notable: string[], content: Fragment) =>
  html`<details id="more-options" class="group/more rounded-xl border border-line" data-preserve-attr="open"><summary class="sheet-row cursor-pointer list-none"><span class="shrink-0 font-medium">Mais opções</span><span class="ml-auto min-w-0 truncate text-sm text-muted">${notable.join(', ')}</span><span class="-mr-1 text-muted group-open/more:rotate-180">${lineIcon('m8 10 4 4 4-4')}</span></summary>
<div class="divide-y divide-line border-t border-line">${content}</div></details>`

const MONTHS_AROUND = 6

/** Troca o mês em que a transação conta. O dia dela não muda. */
function monthRow(transaction: Transaction, currentMonth: string) {
  const { transactionId, closingMonth, referenceMonth } = transaction
  const ownMonth = usualMonth(transaction)
  const selected = referenceMonth ?? ownMonth
  const choices = {
    selected,
    current: currentMonth,
    first: shiftMonth(ownMonth, -MONTHS_AROUND),
    last: shiftMonth(ownMonth, MONTHS_AROUND),
  }
  const origin = closingMonth ? 'o da fatura' : 'o do dia'
  return savedRow({
    id: 'month-row',
    label: 'Mês em que conta',
    value: monthLabel(selected),
    form: { id: 'reference-month', path: '/transactions/reference-month', transactionId },
    content: html`${monthGrid(choices, (month, attributes, label) => html`<button name="month" value="${month === ownMonth ? '' : month}" ${attributes}>${label}</button>`)}
<button name="month" value="" class="button-quiet mt-4 w-full" ${selected === ownMonth ? 'disabled' : ''}>${monthLabel(ownMonth)}, ${origin}</button>`,
  })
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
  citations,
  group,
  isOpening,
  triage,
  currentMonth,
}: {
  transaction: Transaction
  accounts: Account[]
  tags: Tag[]
  budgets: Budgets
  isRecurring: boolean
  /** Quantas da conta têm o nome desta, com ela. */
  similar: number
  citations: Citations
  /** Ausente se ela não está ligada a nenhuma outra. */
  group: LinkedGroup | undefined
  isOpening: boolean
  triage?: Triage
  currentMonth: string
}) {
  const { transactionId, cents, day, excluded, hidden, manual } = transaction
  const accountWith = (id: string | undefined) => accounts.find(({ accountId }) => accountId === id)
  const account = accountWith(transaction.accountId)
  const title = html`Transação<span class="sr-only">: ${nameOf(transaction)}</span>`
  if (triage)
    return sheet({
      key: transactionId,
      title,
      isOpening,
      content: html`${hero(transaction, budgets, false)}
<p class="text-center text-sm text-muted">${accountOrigin(account)}, ${dayLabel(day).toLowerCase()}</p>
${triageTags(transaction, tags, triage)}
${triageBar(triage, transactionId)}`,
    })

  const formId = manual ? MANUAL_FORM : DETAILS_FORM
  const choices = html`${excluded ? '' : html`${tagRow(transaction, tags)}${splitRow(transaction, tags)}`}
${excluded || cents >= 0 ? '' : budgetRow(transaction, budgets)}
${excluded && !hidden ? '' : monthRow(transaction, currentMonth)}
${manual ? manualRows(transaction, accounts) : ''}`
  const similarChoice = choiceForName(account, transaction) ?? 'count'
  const rules = html`${countRow(transaction)}
${manual ? '' : similarRow(transaction, similarChoice, similar)}
${canRecur(budgets, transaction) ? recurringForm(transaction, isRecurring) : ''}
${manual && !excluded ? countedRow(transaction) : ''}`
  const notable = [
    excluded ? CHOICES[monthChoiceOf(transaction)].label : '',
    !manual && similarChoice !== 'count' ? 'Regra do nome' : '',
    isRecurring ? 'Recorrente' : '',
    manual && countedCents(transaction) !== cents ? 'Conta em parte' : '',
  ].filter(Boolean)
  return sheet({
    key: transactionId,
    title,
    isOpening,
    content: typedFields(
      formId,
      html`${manual ? manualHero(transaction) : hero(transaction, budgets, true)}
${twinPanel(transaction)}
${movementReason(transaction, accountWith(transaction.ownMovement?.other?.accountId))}
${excluded ? '' : splitProblem(transaction, tags)}
${!manual && excluded && !hidden ? '' : rows(choices)}
${manual ? '' : bankPanel(transaction, account)}
${noteField(transactionId, citations.note, formId)}
${citingPanel(transaction, citations.citing)}
${linkedRow(transactionId, group)}
${moreOptions(notable, rules)}
${manual ? deleteForm(transaction) : ''}
${typedForm({
  id: formId,
  path: manual ? '/transactions/manual' : '/transactions/details',
  label: 'Guardar',
  fields: html`<input type="hidden" name="transactionId" value="${transactionId}">`,
  problem: manual ? manualProblem() : undefined,
})}`,
    ),
  })
}
