import { html } from 'hono/html'
import { type CardBill, currentBillCents } from '../../domain/card-bills.ts'
import type { NetWorth } from '../../domain/month-summary.ts'
import type { Account } from '../../domain/projection.ts'
import { capitalize, dayLabel, money, shortDayLabel } from '../format.ts'
import type { Fragment } from '../stream.ts'
import { bankLogo } from './bank-logo.ts'
import { billsAddress } from './bills.ts'
import { cardFace } from './card-face.ts'
import { mainClass } from './layout.ts'
import { accountLabel, accountNamesForm, type NamedBank } from './names-form.ts'
import { sheet } from './sheet.ts'

/** As faturas do cartão, no dia de hoje. */
export type AccountBills = { bills: CardBill[]; today: string }
export type AccountsData = {
  accounts: Account[]
  worth: NetWorth[]
  hasBanks: boolean
  billsOf: (account: Account) => AccountBills
}

const openBillOf = ({ bills }: AccountBills) => bills.find(({ status }) => status === 'open')

const signLook = (cents: number) => (cents < 0 ? 'text-bad' : 'text-good')
const balanceText = ({ balance, currency }: Account) => (balance ? money(balance.cents, currency) : '—')
/** No cartão o saldo é negativo quando se deve. A tela mostra a dívida sem sinal. */
const debtText = ({ balance, currency }: Account) => (balance ? money(-balance.cents || 0, currency) : '—')
const readLabel = ({ balance }: Account) => (balance ? `Saldo de ${shortDayLabel(balance.day)}` : 'Ainda sem saldo')
const openSheet = html`data-on:click="@get('/accounts/sheet?id=' + encodeURIComponent(el.value))"`

function summary({ currency, bank, credit, total }: NetWorth) {
  const part = (label: string, cents: number, look: string) =>
    html`<div class="min-w-0"><dt class="text-sm text-muted">${label}</dt><dd class="font-semibold tabular-nums ${look} ${signLook(cents)}">${money(cents, currency)}</dd></div>`
  return html`<dl class="panel worth mt-4 grid grid-cols-2 items-end gap-4 md:grid-cols-3">${part('Nas contas', bank, 'text-lg')}${part('Nos cartões', credit, 'text-lg')}<div class="order-first col-span-2 md:order-last md:col-span-1 md:text-right">${part('Livre hoje', total, 'text-3xl [font-stretch:120%]')}</div></dl>`
}

function accountTile(account: Account) {
  const { accountId, institution, name, balance, detail, currency } = account
  const overdraft = detail?.overdraftUsed
  return html`<li><button type="button" value="${accountId}" class="account panel flex h-full w-full cursor-pointer flex-col items-start gap-3 text-left hover:border-ink" ${openSheet}>
<span class="flex w-full min-w-0 items-center gap-3">${bankLogo(account)}<span class="min-w-0"><span class="block truncate font-semibold">${institution}</span><span class="block truncate text-sm text-muted">${name}</span></span></span>
<strong class="text-2xl font-semibold tabular-nums [font-stretch:120%] ${signLook(balance?.cents ?? 0)}">${balanceText(account)}</strong>
${overdraft ? html`<span class="text-sm text-bad">${money(overdraft, currency)} do cheque especial em uso</span>` : ''}
<span class="mt-auto text-sm text-muted">${readLabel(account)}</span></button></li>`
}

/** O que já foi usado do limite. Ausente se o banco não informou os dois valores. */
export function usedLimit({ detail }: Account) {
  if (detail?.creditLimit === undefined || detail.availableLimit === undefined) return
  return Math.max(0, detail.creditLimit - detail.availableLimit)
}

/** O limite inteiro numa barra: a fatura atual, o que já está nas próximas e o que ainda dá para usar. */
export function limitBar(account: Account, cardBills: AccountBills) {
  const { currency, detail } = account
  const used = usedLimit(account)
  if (!detail?.creditLimit || detail.availableLimit === undefined || used === undefined) return
  const current = Math.min(used, Math.max(0, currentBillCents(cardBills.bills, cardBills.today)))
  const available = { label: 'Disponível', cents: detail.availableLimit, fill: 'fill-good', dot: 'bg-good' }
  const segments = openBillOf(cardBills)
    ? [
        { label: 'Fatura atual', cents: current, fill: 'fill-ink', dot: 'bg-ink' },
        { label: 'Próximas', cents: used - current, fill: 'fill-edge', dot: 'bg-edge' },
        available,
      ]
    : [{ label: 'Limite usado', cents: used, fill: 'fill-ink', dot: 'bg-ink' }, available]
  const share = (cents: number) => Math.min(100, Math.max(0, (cents / Number(detail.creditLimit)) * 100))
  let taken = 0
  const bars = segments.map(({ cents, fill }) => {
    const size = Math.min(100 - taken, share(cents))
    // Um respiro separa uma parte da anterior.
    const gap = taken > 0 && size > 1 ? 1 : 0
    const bar = html`<rect x="${taken + gap}" width="${size - gap}" height="4" class="${fill}"/>`
    taken += size
    return bar
  })
  const legend = segments.map(
    ({ label, cents, dot }) =>
      html`<span class="flex min-w-0 flex-col last:items-end"><span class="flex items-center gap-1.5 text-sm text-muted"><span class="size-2 shrink-0 rounded-full ${dot}"></span>${label}</span><span class="font-semibold tabular-nums">${money(cents, currency)}</span></span>`,
  )
  return html`<span class="limit-bar block w-full"><svg viewBox="0 0 100 4" preserveAspectRatio="none" class="h-2.5 w-full overflow-hidden rounded-full" aria-hidden="true">${bars}</svg>
<span class="mt-2 flex flex-wrap justify-between gap-x-3 gap-y-1">${legend}</span></span>`
}

const cardTile = (account: Account, cardBills: AccountBills) =>
  html`<li><button type="button" value="${account.accountId}" class="credit-card group flex w-full cursor-pointer flex-col gap-2 rounded-2xl text-left" ${openSheet}>
<span class="block w-full transition-transform group-hover:-translate-y-0.5">${cardFace(account, openBillOf(cardBills))}</span>
<span class="flex w-full justify-between gap-3 px-1 text-sm text-muted"><span class="truncate">${account.institution}</span><span class="shrink-0">${readLabel(account)}</span></span>
${limitBar(account, cardBills) ?? ''}</button></li>`

const byBank = (a: Account, b: Account) => a.institution.localeCompare(b.institution) || a.name.localeCompare(b.name)

export function accountsPage({ accounts, worth, hasBanks, billsOf }: AccountsData) {
  const sorted = [...accounts].sort(byBank)
  const group = (title: string, kind: Account['kind'], tile: (account: Account) => Fragment) => {
    const found = sorted.filter((account) => account.kind === kind)
    return found.length
      ? html`<section class="mt-6"><h2>${title}</h2><ul class="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">${found.map(tile)}</ul></section>`
      : ''
  }
  const empty = html`<section class="panel mt-4"><h2>Suas contas aparecem aqui</h2><p class="mt-1 text-muted">${hasBanks ? 'Sincronize no Início para buscá-las.' : 'Conecte ao Pluggy para trazê-las.'}</p>${hasBanks ? '' : html`<a class="button mt-4" href="/settings">Conectar ao Pluggy</a>`}</section>`
  return html`<main id="accounts" class="${mainClass}"><h1>Contas</h1>
${accounts.length ? '' : empty}
${worth.map(summary)}
${group('Contas', 'bank', accountTile)}
${group('Cartões', 'credit', (account) => cardTile(account, billsOf(account)))}
</main>`
}

/** Bandeira e categoria chegam em maiúsculas. */
const cardLabel = (parts: (string | undefined)[]) =>
  parts
    .filter((part) => part !== undefined)
    .map((part) => capitalize(part.toLowerCase()))
    .join(' ')

/** `bank` é o dela, com o que o dono escolheu. `account` e as contas dele têm os nomes que vieram do banco. */
export function accountSheet(account: Account, cardBills: AccountBills, bank: NamedBank) {
  const { accountId, kind, currency, balance, detail } = account
  const amount = (cents: number | undefined) => cents !== undefined && money(cents, currency)
  const isCard = kind === 'credit'
  const bar = isCard ? limitBar(account, cardBills) : undefined
  const open = openBillOf(cardBills)
  // O que o banco informa pode ser da fatura que já venceu.
  const isCurrent = !detail?.dueDay || detail.dueDay >= cardBills.today
  const closeDay = open?.closeDay ?? (isCurrent ? detail?.closeDay : undefined)
  const dueDay = open?.dueDay ?? (isCurrent ? detail?.dueDay : undefined)
  const informed: [string, string | false | undefined][] = isCard
    ? [
        ['Limite', amount(detail?.creditLimit)],
        // A barra já mostra o disponível.
        ['Limite disponível', !bar && amount(detail?.availableLimit)],
        ['Fatura aberta', open && amount(open.cents)],
        ['Fechamento previsto', closeDay && dayLabel(closeDay)],
        ['Vencimento', dueDay && dayLabel(dueDay)],
        ['Pagamento mínimo', isCurrent && amount(detail?.minimumPayment)],
        ['Bandeira', cardLabel([detail?.brand, detail?.level])],
      ]
    : [
        ['Bloqueado', amount(detail?.blocked)],
        ['Aplicado automaticamente', amount(detail?.invested)],
        ['Cheque especial', amount(detail?.overdraftLimit)],
        ['Cheque especial em uso', amount(detail?.overdraftUsed)],
      ]
  const rows = informed.filter(([, value]) => value)
  const total = isCard ? debtText(account) : balanceText(account)
  const row = ([label, value]: (typeof informed)[number]) =>
    html`<div class="flex items-baseline justify-between gap-4 border-b border-line py-3 last:border-0"><dt class="text-muted">${label}</dt><dd class="text-right font-medium tabular-nums">${value}</dd></div>`
  return sheet({
    key: 'account',
    title: accountLabel(account),
    isOpening: true,
    content: html`${accountNamesForm(bank, account, bankLogo({ ...account, institution: bank.chosenName ?? account.institution }))}
<p><span class="block text-sm text-muted">${isCard ? 'Em aberto' : 'Saldo'}${balance ? `, ${shortDayLabel(balance.day)}` : ''}</span><strong class="text-3xl font-semibold tabular-nums [font-stretch:120%] ${signLook(balance?.cents ?? 0)}">${total}</strong></p>
${rows.length ? html`<div id="account-detail">${bar ?? ''}<dl class="${bar ? 'mt-3' : ''}">${rows.map(row)}</dl></div>` : html`<p id="account-detail" class="text-muted">O banco não informou mais nada sobre ${isCard ? 'este cartão' : 'esta conta'}.</p>`}
${isCard ? html`<a class="button w-full" href="${billsAddress(accountId)}">Ver faturas</a>` : ''}
<a class="${isCard ? 'button-quiet' : 'button'} w-full" href="/transactions?account=${encodeURIComponent(accountId)}">Ver transações</a>`,
  })
}
