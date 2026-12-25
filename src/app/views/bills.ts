import { html } from 'hono/html'
import type { BillDays, CardBill } from '../../domain/card-bills.ts'
import type { Account } from '../../domain/projection.ts'
import { money, monthLabel, shortDayLabel } from '../format.ts'
import type { Fragment } from '../stream.ts'
import { commandInput, NEW_COMMAND } from './command.ts'
import { lineIcon } from './icons.ts'
import { mainClass } from './layout.ts'

export type BillsData = {
  /** Todos os cartões, para trocar de um para o outro. */
  cards: Account[]
  /** Ausente quando não há nenhum. */
  card?: Account
  bills: CardBill[]
  /** Ausente quando nem o banco nem o dono disseram. */
  days?: BillDays
  today: string
  /** Esta versão do app ainda não leu o banco do cartão, e não sabe o que ele informa. */
  isUnread?: boolean
}

export const billsAddress = (accountId: string) => '/bills?' + new URLSearchParams({ card: accountId })
const purchasesAddress = (accountId: string, month: string) =>
  '/transactions?' + new URLSearchParams({ account: accountId, bill: month })

/** O que se sabe da fatura, em palavras. */
export function billState(bill: CardBill, today: string) {
  const { status, dueDay, closeDay, isFromBank } = bill
  const due = dueDay && shortDayLabel(dueDay)
  if (status === 'paid') return `Paga, venceu em ${due}`
  // Sem os dias, não há data nenhuma. O fechamento é previsto: ele muda alguns dias de um mês para outro.
  if (status === 'open') return closeDay ? `Fecha por volta de ${shortDayLabel(closeDay)}, vence em ${due}` : ''
  if (status === 'next') return due ? `Incompleta, vence em ${due}` : 'Incompleta'
  if (!dueDay) return 'Fechada'
  if (dueDay >= today) return `Fechada, vence em ${due}`
  return isFromBank ? `Venceu em ${due}, sem pagamento informado` : `Venceu em ${due}`
}

function daysForm({ accountId, detail, billDays }: Account) {
  const { closeDay = '', dueDay = detail?.dueDay ? Number(detail.dueDay.slice(8)) : '' } = billDays ?? {}
  const field = (name: string, label: string, value: number | string) =>
    html`<label class="block min-w-0 flex-1 text-sm font-medium">${label}<input type="number" inputmode="numeric" name="${name}" min="1" max="31" step="1" required value="${value}" class="field"></label>`
  return html`<form id="bill-days-${closeDay}-${dueDay}" class="bill-days mt-4 flex flex-wrap items-end gap-3" data-ignore-morph autocomplete="off" data-on:submit="${NEW_COMMAND}; @post('/bills/days', {contentType: 'form'})">${commandInput}<input type="hidden" name="accountId" value="${accountId}">
${field('closeDay', 'Fecha no dia', closeDay)}${field('dueDay', 'Vence no dia', dueDay)}<button class="button">Salvar</button></form>`
}

function daysSection({ card, days, isUnread }: { card: Account; days?: BillDays; isUnread?: boolean }) {
  if (!days && isUnread)
    return html`<section id="unread-bills" class="panel mt-4"><h2>As faturas ainda não foram lidas</h2><p class="mt-1 text-muted">Elas aparecem aqui quando a próxima sincronização terminar.</p></section>`
  if (!days)
    return html`<section id="ask-days" class="panel mt-4"><h2>Em que dia a fatura fecha?</h2><p class="mt-1 text-muted">Este banco não informa. Com os dias, o app separa as compras por fatura.</p>${daysForm(card)}</section>`
  // Quando o banco informa, não há o que cadastrar.
  if (days !== card.billDays) return ''
  return html`<details id="own-days" class="mt-6 text-sm"><summary class="link inline-block cursor-pointer">Fecha no dia ${days.closeDay} e vence no dia ${days.dueDay}. Alterar</summary>${daysForm(card)}</details>`
}

export function billsPage({ cards, card, bills, days, today, isUnread }: BillsData) {
  const back = html`<a class="link inline-flex items-center gap-1 text-sm" href="/accounts">${lineIcon('m14 6-6 6 6 6')}Contas</a>`
  if (!card)
    return html`<main id="bills" class="${mainClass}">${back}<h1>Faturas</h1><p class="panel mt-4 text-muted">Nenhum cartão por aqui. Ele aparece depois que um banco com cartão for sincronizado.</p></main>`
  const amount = (bill: CardBill) => money(bill.cents, card.currency)
  const row = (bill: CardBill) =>
    html`<li class="border-b border-line last:border-0"><a class="bill flex items-center justify-between gap-4 px-4 py-3 hover:bg-surface" href="${purchasesAddress(card.accountId, bill.month)}"><span class="min-w-0"><span class="block font-medium">${monthLabel(bill.month)}</span><span class="block text-sm text-muted">${billState(bill, today)}</span></span><span class="shrink-0 font-semibold tabular-nums">${amount(bill)}</span></a></li>`
  const group = (title: string, wanted: CardBill[], note: Fragment | '' = '') =>
    wanted.length
      ? html`<section class="mt-6"><h2>${title}</h2>${note}<ul class="panel mt-3 overflow-hidden p-0">${wanted.map(row)}</ul></section>`
      : ''
  const withStatus = (...statuses: CardBill['status'][]) => bills.filter(({ status }) => statuses.includes(status))
  const [open] = withStatus('open')
  // A que vence primeiro vem no alto.
  const next = withStatus('next').reverse()
  return html`<main id="bills" class="${mainClass}">${back}<h1>Faturas</h1>
${
  cards.length > 1
    ? html`<nav aria-label="Cartões" class="mt-3 flex flex-wrap gap-2">${cards.map(
        ({ accountId, name, institution }) =>
          html`<a href="${billsAddress(accountId)}" ${accountId === card.accountId ? html`aria-current="true"` : ''} class="inline-flex min-h-11 max-w-full items-center rounded-full border px-4 text-sm ${accountId === card.accountId ? 'border-ink bg-ink font-semibold text-on-ink' : 'border-edge bg-panel hover:border-ink'}"><span class="truncate">${name}, ${institution}</span></a>`,
      )}</nav>`
    : html`<p class="text-muted">${card.name}, ${card.institution}</p>`
}
${daysSection({ card, days, isUnread })}
${
  open
    ? html`<a id="open-bill" class="bill panel mt-4 block hover:border-ink" href="${purchasesAddress(card.accountId, open.month)}"><h2>Fatura aberta, ${monthLabel(open.month).toLowerCase()}</h2><strong class="mt-1 block text-3xl font-semibold tabular-nums [font-stretch:120%]">${amount(open)}</strong><span class="mt-1 block text-sm text-muted">${billState(open, today)}</span><span class="link mt-3 inline-block text-sm">Ver compras</span></a>`
    : ''
}
${group('Próximas', next, html`<p class="text-sm text-muted">Só com o que o banco já lançou. Muitos mandam cada parcela só no mês dela.</p>`)}
${group('Fechadas', withStatus('closed', 'paid'))}
</main>`
}
