import { html } from 'hono/html'
import type { CardBill } from '../../domain/card-bills.ts'
import type { Account } from '../../domain/projection.ts'
import { capitalize, money } from '../format.ts'

/** O nome da cor em `styles.css`, pelo conector do Pluggy. Um banco tem um por tipo de conexão. */
const BANKS: Record<string, number[]> = {
  bb: [211, 611, 217, 662],
  banestes: [681],
  santander: [208, 608, 221, 621],
  inter: [215, 615, 234],
  xp: [202, 602, 248, 702],
  caixa: [219, 619, 216, 616],
  unicred: [663, 670],
  stone: [243],
  btg: [214, 614, 655, 704],
  bs2: [723],
  bradesco: [203, 603, 209, 609],
  nubank: [212, 612],
  'mercado-pago': [206, 606],
  c6: [226, 626, 726],
  itau: [201, 601, 218, 618],
  picpay: [651, 713],
  cora: [250],
  safra: [229, 629, 697],
  sofisa: [714, 715],
  bv: [716, 717, 718, 719],
  sicredi: [227, 627, 661],
  sicoob: [228, 628],
}
const bankOf = (connector: string | undefined) =>
  Object.keys(BANKS).find((bank) => BANKS[bank].includes(Number(connector))) ?? 'other'

/** Desenhada aqui: a arte oficial das bandeiras só é liberada para quem emite cartões. */
const brandMark = (brand: string) =>
  brand.toUpperCase() === 'MASTERCARD'
    ? html`<span class="card-mastercard"><span class="sr-only">Mastercard</span></span>`
    : html`<span class="text-lg leading-none font-extrabold italic">${brand.length > 4 ? capitalize(brand.toLowerCase()) : brand}</span>`

/** O que escolhe a cor do cartão em `styles.css`. */
const cardColor = ({ detail }: Account) =>
  html`data-bank="${bankOf(detail?.connector)}" data-level="${detail?.level?.toLowerCase() ?? ''}"`

/** O mesmo cartão, do tamanho de um ícone. O nome sempre aparece ao lado. */
export const smallCard = (account: Account) => html`<span class="card-small" ${cardColor(account)}></span>`

/** O cartão com os dados dentro, nas medidas de um de verdade. Sem a fatura aberta, mostra a dívida toda. */
export function cardFace(account: Account, openBill?: CardBill) {
  const { name, currency, balance, detail } = account
  // O saldo do cartão é negativo quando se deve. Aqui a dívida vai sem sinal.
  const debt = balance && -balance.cents
  const cents = openBill ? openBill.cents : debt
  const dueDay = openBill?.dueDay ?? detail?.dueDay
  const digits =
    detail?.lastDigits &&
    html`<span class="shrink-0 text-sm tracking-widest opacity-85"><span aria-hidden="true">••••</span><span class="sr-only">final</span> ${detail.lastDigits}</span>`
  return html`<span class="card-face" ${cardColor(account)}>
<span class="flex items-start justify-between"><span class="card-chip"></span>${detail?.brand ? brandMark(detail.brand) : ''}</span>
<span class="mt-auto text-sm opacity-85">${openBill ? 'Fatura aberta' : 'Em aberto'}</span>
<strong class="text-2xl font-semibold tabular-nums [font-stretch:120%]">${cents === undefined ? '—' : money(cents || 0, currency)}</strong>
<span class="mt-3 flex items-center justify-between gap-3"><span class="flex min-w-0 items-baseline gap-2"><span class="truncate font-semibold">${name}</span>${digits}</span>${dueDay ? html`<span class="card-due">Vence dia ${Number(dueDay.slice(8))}</span>` : ''}</span></span>`
}
