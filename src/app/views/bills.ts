import { html } from 'hono/html'
import type { BillDays, CardBill } from '../../domain/card-bills.ts'
import type { Account } from '../../domain/projection.ts'
import { money, monthLabel, shortDayLabel } from '../format.ts'
import type { Fragment } from '../stream.ts'
import { smallCard } from './card-face.ts'
import { commandInput, NEW_COMMAND } from './command.ts'
import { mainClass } from './layout.ts'

type CardView = {
  card: Account
  bills: CardBill[]
  /** Ausente quando nem o banco nem o dono disseram. */
  days?: BillDays
  /** Esta versão do app ainda não leu o banco do cartão, e não sabe o que ele informa. */
  isUnread?: boolean
}
export type BillsData = {
  cards: CardView[]
  /** O cartão que o dono escolheu ver. Ausente quando são todos. */
  chosen?: CardView
  today: string
}

export const billsAddress = (accountId: string) => '/bills?' + new URLSearchParams({ card: accountId })
const purchasesAddress = (accountId: string, month: string) =>
  '/transactions?' + new URLSearchParams({ account: accountId, bill: month })

/** "Dezembro de 2026", o mês em que ela fecha. Sem saber quando, o do vencimento. */
export const billName = ({ month, closingMonth }: Pick<CardBill, 'month' | 'closingMonth'>) =>
  monthLabel(closingMonth ?? month)

/** O que se sabe da fatura, em palavras. */
export function billState(bill: CardBill, today: string) {
  const { status, dueDay, closeDay, isFromBank, isAwaited } = bill
  const due = dueDay && shortDayLabel(dueDay)
  if (status === 'paid') return `Paga, venceu em ${due}`
  // Sem os dias, não há data nenhuma. O fechamento é previsto: ele muda alguns dias de um mês para outro.
  if (status === 'open') return closeDay ? `Fecha por volta de ${shortDayLabel(closeDay)}, vence em ${due}` : ''
  if (status === 'next') return due ? `Incompleta, vence em ${due}` : 'Incompleta'
  if (!dueDay) return 'Fechada'
  if (dueDay >= today) return `Fechada, ${isAwaited ? 'aguardando o banco confirmar, ' : ''}vence em ${due}`
  return isFromBank ? `Venceu em ${due}, sem pagamento informado` : `Venceu em ${due}`
}

function daysForm({ accountId, detail, billDays }: Account) {
  const { closeDay = '', dueDay = detail?.dueDay ? Number(detail.dueDay.slice(8)) : '' } = billDays ?? {}
  const field = (name: string, label: string, value: number | string) =>
    html`<label class="block min-w-0 flex-1 text-sm font-medium">${label}<input type="number" inputmode="numeric" name="${name}" min="1" max="31" step="1" required value="${value}" class="field"></label>`
  return html`<form id="bill-days-${accountId}-${closeDay}-${dueDay}" class="bill-days mt-4 flex flex-wrap items-end gap-3" data-ignore-morph autocomplete="off" data-on:submit="${NEW_COMMAND}; @post('/bills/days' + location.search, {contentType: 'form'})">${commandInput}<input type="hidden" name="accountId" value="${accountId}">
${field('closeDay', 'Fecha no dia', closeDay)}${field('dueDay', 'Vence no dia', dueDay)}<button class="button">Salvar</button></form>`
}

function daysSection({ card, days, isUnread }: CardView) {
  if (!days && isUnread)
    return html`<section class="panel mt-3"><h3 class="font-semibold">As faturas ainda não foram lidas</h3><p class="mt-1 text-muted">Elas aparecem aqui quando a próxima sincronização terminar.</p></section>`
  if (!days)
    return html`<section class="ask-days panel mt-3"><h3 class="font-semibold">Em que dia a fatura fecha?</h3><p class="mt-1 text-muted">Este banco não informa. Com os dias, o app separa as compras por fatura.</p>${daysForm(card)}</section>`
  // Quando o banco informa, não há o que cadastrar.
  if (days !== card.billDays) return ''
  return html`<details id="own-days-${card.accountId}" class="own-days mt-4 text-sm"><summary class="link inline-block cursor-pointer">Fecha no dia ${days.closeDay} e vence no dia ${days.dueDay}. Alterar</summary>${daysForm(card)}</details>`
}

/** Com vários cartões na tela, quantas de cada grupo aparecem. As outras ficam no filtro do cartão. */
const FEW = 3

function cardBillsSection(view: CardView, today: string, isAlone: boolean) {
  const { card, bills } = view
  const { accountId, name, institution, currency } = card
  const limit = isAlone ? Number.POSITIVE_INFINITY : FEW
  const amount = (bill: CardBill) => money(bill.cents, currency)
  const row = (bill: CardBill) =>
    html`<li class="border-b border-line last:border-0"><a class="bill flex items-center justify-between gap-4 px-4 py-3 hover:bg-surface" href="${purchasesAddress(accountId, bill.month)}"><span class="min-w-0"><span class="block font-medium">${billName(bill)}</span><span class="block text-sm text-muted">${billState(bill, today)}</span></span><span class="shrink-0 font-semibold tabular-nums">${amount(bill)}</span></a></li>`
  const group = (title: string, wanted: CardBill[], note: Fragment | '' = '') =>
    wanted.length
      ? html`<h3 class="mt-5 font-semibold">${title}</h3>${note}<ul class="panel mt-2 overflow-hidden p-0">${wanted.slice(0, limit).map(row)}</ul>`
      : ''
  const withStatus = (...statuses: CardBill['status'][]) => bills.filter(({ status }) => statuses.includes(status))
  const [open] = withStatus('open')
  // A que vence primeiro vem no alto.
  const next = withStatus('next').reverse()
  const closed = withStatus('closed', 'paid')
  const hasMore = next.length > limit || closed.length > limit
  return html`<section class="card-bills min-w-0"><h2 class="flex items-center gap-2.5">${smallCard(card)}<span class="min-w-0 truncate">${name}</span></h2><p class="truncate text-sm text-muted">${institution}</p>
${daysSection(view)}
${
  open
    ? html`<a class="open-bill bill panel mt-3 block hover:border-ink" href="${purchasesAddress(accountId, open.month)}"><h3 class="font-semibold">Fatura aberta, ${billName(open).toLowerCase()}</h3><strong class="mt-1 block text-3xl font-semibold tabular-nums [font-stretch:120%]">${amount(open)}</strong><span class="mt-1 block text-sm text-muted">${billState(open, today)}</span><span class="link mt-3 inline-block text-sm">Ver compras</span></a>`
    : ''
}
${group('Próximas', next, html`<p class="text-sm text-muted">Só com o que o banco já lançou. Muitos mandam cada parcela só no mês dela.</p>`)}
${group('Fechadas', closed)}
${hasMore ? html`<a class="all-bills link mt-3 inline-block text-sm" href="${billsAddress(accountId)}">Ver todas as faturas deste cartão</a>` : ''}</section>`
}

function cardFilter({ cards, chosen }: BillsData) {
  const chip = (href: string, label: string, isChosen: boolean) =>
    html`<a href="${href}" ${isChosen ? html`aria-current="true"` : ''} class="inline-flex min-h-11 max-w-full items-center rounded-full border px-4 text-sm ${isChosen ? 'border-ink bg-ink font-semibold text-on-ink' : 'border-edge bg-panel hover:border-ink'}"><span class="truncate">${label}</span></a>`
  return html`<nav aria-label="Cartões" class="mt-3 flex flex-wrap gap-2">${chip('/bills', 'Todos', !chosen)}${cards.map((view) => chip(billsAddress(view.card.accountId), `${view.card.name}, ${view.card.institution}`, view === chosen))}</nav>`
}

export function billsPage(data: BillsData) {
  const { cards, chosen, today } = data
  const shown = chosen ? [chosen] : cards
  const isAlone = shown.length === 1
  return html`<main id="bills" class="${mainClass}"><h1>Faturas</h1>
${cards.length ? '' : html`<p class="panel mt-4 text-muted">Nenhum cartão por aqui. Ele aparece depois que um banco com cartão for sincronizado.</p>`}
${cards.length > 1 ? cardFilter(data) : ''}
<div class="mt-6 grid grid-cols-1 items-start gap-x-8 gap-y-10 ${isAlone ? '' : 'lg:grid-cols-2'}">${shown.map((view) => cardBillsSection(view, today, isAlone))}</div>
</main>`
}
