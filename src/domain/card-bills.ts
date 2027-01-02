import { daysIn, shiftMonth } from './day.ts'
import type { Fact } from './events.ts'
import type { Account, AnyTransaction, Transaction } from './projection.ts'

/** Uma fatura já fechada, como o banco a informa. Só há uma por mês, e o mês dela é o do vencimento. */
export type BankBill = {
  month: string
  dueDay: string
  /** Nulo se o banco não informou. */
  closeDay: string | null
  cents: number
  paid: number
}
/** Em que dia do mês a fatura fecha e vence. O dia 31 vale como o último nos meses mais curtos. */
export type BillDays = { closeDay: number; dueDay: number }

/** `closed` já fechou e não se sabe se foi paga. `next` ainda recebe as parcelas que o banco for mandando. */
export type BillStatus = 'open' | 'next' | 'closed' | 'paid'
export type CardBill = {
  /** AAAA-MM do vencimento. Identifica a fatura. */
  month: string
  /** AAAA-MM em que ela fecha, que é o nome dela na tela. Ausente se não se sabe quando. */
  closingMonth?: string
  status: BillStatus
  /** O que se paga, positivo. */
  cents: number
  dueDay?: string
  closeDay?: string
  /** Total e datas são os do banco. Senão, o total é a soma das compras, e as datas são previstas. */
  isFromBank: boolean
  /** Passou do dia previsto para fechar, e o banco ainda não a mandou. */
  isAwaited?: boolean
}

export const isMonthDay = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 31

const monthOf = (day: string) => day.slice(0, 7)
const dayIn = (month: string, day: number) => `${month}-${String(Math.min(day, daysIn(month))).padStart(2, '0')}`

/** Quase sempre a fatura vence no mês seguinte ao que fecha. */
const monthsToDue = ({ closeDay, dueDay }: BillDays) => (dueDay > closeDay ? 0 : 1)

/** As datas previstas da fatura que vence em `month`. */
export function expectedDays(month: string, days: BillDays) {
  return { closeDay: dayIn(shiftMonth(month, -monthsToDue(days)), days.closeDay), dueDay: dayIn(month, days.dueDay) }
}

/** A fatura em que cai uma compra de `day`. A do próprio dia do fechamento já entra na seguinte. */
export function billMonthOn(day: string, days: BillDays) {
  const month = monthOf(day)
  const closing = day < dayIn(month, days.closeDay) ? month : shiftMonth(month, 1)
  return shiftMonth(closing, monthsToDue(days))
}

const dayNumber = (day: string) => Number(day.slice(8))

/** O que o banco informa vale mais do que o que o dono cadastrou. Ausente quando nenhum dos dois disse. */
export function billDaysOf({ bills = [], detail, billDays }: Account): BillDays | undefined {
  const latest = bills.findLast(({ closeDay }) => closeDay)
  if (latest?.closeDay) return { closeDay: dayNumber(latest.closeDay), dueDay: dayNumber(latest.dueDay) }
  if (detail?.closeDay && detail.dueDay)
    return { closeDay: dayNumber(detail.closeDay), dueDay: dayNumber(detail.dueDay) }
  return billDays
}

/**
 * A fatura de uma transação do cartão: a que o banco disse ou, sem isso, a que sai do dia dela. A criada à mão não
 * está em nenhuma: a fatura é a do banco.
 */
export function billMonthOf({ billMonth, day, manual }: AnyTransaction, days: BillDays | undefined) {
  if (manual) return
  return billMonth ?? (days && billMonthOn(day, days))
}

/**
 * O mês em que fecha a fatura de cada compra do cartão, que é o mês em que ela conta. O que o banco diz da fatura vale
 * mais que os dias. A compra sem fatura conhecida fica sem ele, e conta no mês do dia dela.
 */
export function markClosingMonths(transactions: AnyTransaction[], accounts: Account[]): AnyTransaction[] {
  const cards = new Map(accounts.filter(({ kind }) => kind === 'credit').map((card) => [card.accountId, card]))
  return transactions.map((transaction) => {
    const card = cards.get(transaction.accountId)
    const month = card && billMonthOf(transaction, billDaysOf(card))
    const closingMonth = month && closingMonthOf(card, month)
    return closingMonth ? { ...transaction, closingMonth } : transaction
  })
}

/** O mês em que fecha a fatura que vence em `month`. */
export function closingMonthOf(card: Account, month: string) {
  const days = billDaysOf(card)
  const closeDay = card.bills?.find((bill) => bill.month === month)?.closeDay
  return (closeDay ?? (days && expectedDays(month, days).closeDay))?.slice(0, 7)
}

const laterOf = (a: string, b: string) => (a > b ? a : b)

/** A fatura que ainda recebe compras. */
function openMonth(account: Account, today: string, known: string[]) {
  const days = billDaysOf(account)
  const latest = account.bills?.at(-1)?.month
  const thisMonth = monthOf(today)
  // O banco demora a mandar a que fechou: passado o dia previsto, a aberta já é a seguinte.
  const expected = days && billMonthOn(today, days)
  if (latest) return laterOf(shiftMonth(latest, 1), expected ?? thisMonth)
  if (expected) return expected
  return known.filter((month) => month >= thisMonth).sort()[0]
}

/** As faturas do cartão, da que vence por último para a mais antiga. O pagamento da anterior não entra na soma. */
export function cardBills(account: Account, transactions: Transaction[], today: string): CardBill[] {
  const days = billDaysOf(account)
  const sums = new Map<string, number>()
  for (const transaction of transactions) {
    if (transaction.accountId !== account.accountId || transaction.currency !== account.currency) continue
    const month = billMonthOf(transaction, days)
    if (!month) continue
    const cents = transaction.ownMovement?.kind === 'bill' ? 0 : transaction.cents
    sums.set(month, (sums.get(month) ?? 0) - cents)
  }
  const fromBank = new Map(account.bills?.map((bill) => [bill.month, bill]))
  const latest = account.bills?.at(-1)?.month
  const open = openMonth(account, today, [...sums.keys()])
  const months = new Set([...fromBank.keys(), ...sums.keys(), ...(open ? [open] : [])])
  return [...months]
    .sort()
    .reverse()
    .map((month) => {
      const bill = fromBank.get(month)
      const closingMonth = closingMonthOf(account, month)
      if (bill) {
        const { dueDay, closeDay, cents, paid } = bill
        return {
          month,
          closingMonth,
          status: paid >= cents ? 'paid' : 'closed',
          cents,
          dueDay,
          closeDay: closeDay ?? undefined,
          isFromBank: true,
        }
      }
      const status = statusOf(month, open)
      return {
        month,
        closingMonth,
        status,
        cents: sums.get(month) || 0,
        ...(days && expectedDays(month, days)),
        isFromBank: false,
        isAwaited: status === 'closed' && latest !== undefined && month > latest,
      }
    })
}

function statusOf(month: string, open: string | undefined): BillStatus {
  if (month === open) return 'open'
  return open && month > open ? 'next' : 'closed'
}

/** O que já dá para pagar: a fatura aberta e a que fechou e ainda não venceu nem foi paga. */
export const currentBillCents = (bills: CardBill[], today: string) =>
  bills
    .filter(({ status, dueDay }) => status === 'open' || (status === 'closed' && dueDay && dueDay >= today))
    .reduce((sum, { cents }) => sum + cents, 0)

export function applyToBills(bills: BankBill[] = [], { month, dueDay, closeDay, cents, paid }: BankBill): BankBill[] {
  const others = bills.filter((bill) => bill.month !== month)
  return [...others, { month, dueDay, closeDay, cents, paid }].sort((a, b) => (a.month < b.month ? -1 : 1))
}

/** Vazio quando nada muda ou quando a conta não é um cartão. */
export function setBillDays(account: Account | undefined, { closeDay, dueDay }: BillDays): Fact[] {
  if (account?.kind !== 'credit' || !isMonthDay(closeDay) || !isMonthDay(dueDay)) return []
  const current = account.billDays
  if (current?.closeDay === closeDay && current.dueDay === dueDay) return []
  return [{ type: 'CardBillDaysSet', accountId: account.accountId, closeDay, dueDay }]
}

const BILL_FIELDS = ['dueDay', 'closeDay', 'cents', 'paid'] as const
/** As faturas que o banco mostra e o app ainda não tem assim. A que ele deixou de mostrar continua. */
export function newBills(accountId: string, known: BankBill[] = [], seen: BankBill[] = []): Fact[] {
  return seen
    .filter((bill) => {
      const same = known.find(({ month }) => month === bill.month)
      return !same || BILL_FIELDS.some((field) => same[field] !== bill[field])
    })
    .map((bill) => ({ type: 'CardBillRecorded', accountId, ...bill }))
}
