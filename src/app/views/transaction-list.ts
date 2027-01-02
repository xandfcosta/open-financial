import { html } from 'hono/html'
import { type Budgets, budgetsOf, isSaved } from '../../domain/budgets.ts'
import { nameOf } from '../../domain/edits.ts'
import type { LinkedGroup } from '../../domain/linked-groups.ts'
import { countedCents } from '../../domain/month-count.ts'
import type { Account, Transaction } from '../../domain/projection.ts'
import { partsOf, splitOf } from '../../domain/split.ts'
import type { Tag } from '../../domain/tags.ts'
import { dayLabel, money, monthLabel, movement, shortDayLabel } from '../format.ts'
import type { ChangeState } from '../pending.ts'
import type { Fragment } from '../stream.ts'
import { accountOrigin } from './account-origin.ts'
import { budgetSquare } from './budgets.ts'
import { changeMark } from './changes.ts'
import { tagDot } from './tags.ts'

export type TransactionListData = {
  transactions: Transaction[]
  accounts: Account[]
  tags: Tag[]
  budgets: Budgets
  /** O grupo de cada transação ligada a outra por uma citação. */
  groups: Map<string, LinkedGroup>
  /** Onde está a última mudança do dono em cada transação. */
  marks?: Map<string, ChangeState>
}

/** O que se guarda aparece sem sinal: não é gasto. */
export function transactionAmount({ cents, currency }: Transaction, isSaved: boolean) {
  if (isSaved) return { text: money(-cents, currency), look: 'text-saved' }
  return { text: movement(cents, currency), look: cents > 0 ? 'text-good' : 'text-bad' }
}

const MOVEMENTS = { transfer: 'Entre suas contas', bill: 'Pagamento de fatura' }

/** As duas tags da dividida ou, com mais, a principal e quantas são as outras. */
function splitNames([first, second, ...rest]: Tag[]) {
  if (!first || !second) return first?.name ?? ''
  return rest.length ? `${first.name} e mais ${rest.length + 1}` : `${first.name} e ${second.name}`
}

/** O que se diz da transação embaixo do nome: a tag ou por que ela não precisa de uma. */
export function transactionLabel(transaction: Transaction, tags: Tag[]) {
  const { cents, excluded, hidden, ownMovement, movedTo } = transaction
  if (ownMovement) return html`<span class="own-movement shrink-0 italic">${MOVEMENTS[ownMovement.kind]}</span>`
  if (movedTo) return html`<span class="moved shrink-0 italic">Conta em ${monthLabel(movedTo).toLowerCase()}</span>`
  if (hidden) return html`<span class="italic">Só escondida</span>`
  if (excluded) return html`<span class="italic">Não conta no mês</span>`
  const shown = partsOf(transaction).flatMap(({ tagId }) => tags.find((known) => known.tagId === tagId) ?? [])
  if (shown.length)
    return html`<span class="shown-tag flex min-w-0 items-center gap-1.5 text-ink">${shown.map(tagDot)}${shown.length > 1 ? html`<span class="sr-only">Dividida: </span>` : ''}<span class="truncate">${splitNames(shown)}</span></span>`
  return cents > 0
    ? html`<span>Entrada</span>`
    : html`<span class="shrink-0 rounded-md border border-dashed border-edge px-1.5 font-medium text-ink">Dar tag</span>`
}

export const OPEN_GROUP = "@get('/transactions/linked?id=' + encodeURIComponent(el.value))"
export const LINK_PATH =
  'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'

/** Fica por cima da linha, que abre a ficha, e por baixo dos menus fixos. A área do toque é maior que o desenho. */
const linkedSign = (transactionId: string, { transactions }: LinkedGroup) =>
  html`<button type="button" value="${transactionId}" class="linked relative z-1 inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-edge px-2 font-medium text-ink after:absolute after:-inset-2.5 hover:border-ink" data-on:click="${OPEN_GROUP}"><svg viewBox="0 0 24 24" class="size-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="${LINK_PATH}"/></svg><span class="sr-only">Ver as </span>${transactions.length} ligadas</button>`

/** O valor do banco, riscado, antes da parte que conta. Nada se ela conta inteira. */
export const bankAmount = ({ cents, currency }: Transaction, shownCents: number): Fragment | '' =>
  shownCents === cents
    ? ''
    : html`<span class="sr-only">De </span><s class="bank-amount text-xs text-muted">${money(Math.abs(cents), currency)}</s><span class="sr-only"> conta</span> `

/** As colunas da tabela, iguais no título e em toda linha. Sem largura para elas, a linha se dobra em duas. */
export const COLUMNS = 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1.3fr)_minmax(0,1.4fr)_11.5rem] lg:gap-x-4'

/** Na linha dobrada, só aparece o orçamento que o dono escolheu para esta transação: o da tag já se sabe. */
function budgetCell(transaction: Transaction, budgets: Budgets) {
  const { cents, excluded, budgetId } = transaction
  const shown = cents < 0 && !excluded ? budgetsOf(budgets, transaction) : []
  if (!shown.length) return html`<span role="cell" class="max-lg:hidden"></span>`
  const isOwn = budgetId && !splitOf(transaction)
  return html`<span role="cell" class="min-w-0 truncate lg:flex lg:items-center lg:gap-2 lg:text-ink ${isOwn ? 'own-budget' : 'max-lg:hidden'}"><span class="hidden shrink-0 gap-1 lg:flex">${shown.map(budgetSquare)}</span><span class="lg:hidden">em </span><span class="truncate">${shown.map(({ name }) => name).join(' e ')}</span></span>`
}

/**
 * Um toque em qualquer parte abre a folha da transação. A que não conta no mês fica menor, recuada e riscada.
 * A escondida, que ainda pesa no que sobra, não é riscada.
 * A que conta só em parte mostra antes o valor do banco, riscado: a parte que conta fica alinhada com os outros valores.
 * O dia só aparece quando a lista está pela ordem do valor, sem as faixas de dia.
 */
export function transactionRow(
  transaction: Transaction,
  { accounts, tags, budgets, groups, marks }: Omit<TransactionListData, 'transactions'>,
) {
  const { transactionId, accountId, day, cents, pending, excluded, hidden, manual, twin } = transaction
  const account = accounts.find((known) => known.accountId === accountId)
  const group = groups.get(transactionId)
  const shownCents = excluded ? cents : countedCents(transaction)
  const { text, look } = transactionAmount({ ...transaction, cents: shownCents }, isSaved(budgets, transaction))
  const outsideLook = hidden ? '' : 'line-through'
  return html`<div role="row" id="transaction-${transactionId}" class="transaction relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-b border-line last:border-0 hover:bg-surface ${COLUMNS} ${excluded ? 'excluded py-2 pr-4 pl-8 text-sm text-muted' : 'px-4 py-3'}">
<span role="cell" class="flex min-w-0 items-baseline gap-2"><button type="button" value="${transactionId}" class="transaction-name min-w-0 cursor-pointer truncate text-left after:absolute after:inset-0 ${excluded ? '' : 'font-medium'}" data-on:click="@get('/transactions/sheet?id=' + encodeURIComponent(el.value))">${nameOf(transaction)}</button><span class="hidden shrink-0 text-sm text-muted group-data-[by=amount]/list:inline">${shortDayLabel(day)}</span></span>
<span class="col-span-2 row-start-2 flex min-w-0 items-center gap-2 text-sm text-muted lg:contents"><span role="cell" class="flex min-w-0 shrink-0 items-center gap-x-2 gap-y-1 lg:flex-wrap ${group ? 'max-lg:max-w-[calc(100%-5rem)]' : 'max-lg:max-w-3/5'} ${group && (twin || excluded) ? 'flex-wrap' : ''}">${transactionLabel(transaction, tags)}${group ? linkedSign(transactionId, group) : ''}${twin ? html`<span class="twin shrink-0 rounded-sm border border-ink px-1 font-medium text-ink">Parece repetida</span>` : ''}${changeMark(transactionId, marks?.get(transactionId))}</span>
${budgetCell(transaction, budgets)}
<span role="cell" class="min-w-18 truncate max-lg:ml-auto max-lg:pl-2">${accountOrigin(account)}${pending ? ' · pendente' : ''}${manual ? ' · à mão' : ''}</span></span>
<span role="cell" class="col-start-2 row-start-1 whitespace-nowrap text-right tabular-nums lg:col-start-5 ${excluded ? outsideLook : look}">${bankAmount(transaction, shownCents)}${text}</span></div>`
}

/** Um painel só, com uma faixa a cada dia novo ou, pela ordem do valor, sem faixas. */
export function transactionTable(
  data: TransactionListData,
  { header = html``, isByAmount = false }: { header?: Fragment; isByAmount?: boolean } = {},
) {
  const rows = (transactions: Transaction[]) => transactions.map((each) => transactionRow(each, data))
  const days = new Map<string, Transaction[]>()
  for (const transaction of data.transactions) {
    const sameDay = days.get(transaction.day)
    if (sameDay) sameDay.push(transaction)
    else days.set(transaction.day, [transaction])
  }
  const band = (day: string) =>
    html`<div role="row" class="border-b border-line bg-surface px-4 py-1.5"><div role="cell" aria-colspan="5"><h3 class="text-sm font-medium text-muted">${dayLabel(day)}</h3></div></div>`
  const groups = isByAmount
    ? html`<div role="rowgroup" class="border-line lg:not-first:border-t">${rows(data.transactions)}</div>`
    : [...days].map(
        ([day, items]) =>
          html`<div role="rowgroup" class="border-line not-first:border-t">${band(day)}${rows(items)}</div>`,
      )
  return html`<div role="table" aria-label="Transações" data-by="${isByAmount ? 'amount' : 'day'}" class="group/list panel mt-4 overflow-hidden p-0">${header}${groups}</div>`
}
