import { BUDGET_CURRENCY, type Budgets, isSaved, monthBudget } from './budgets.ts'
import { shiftMonth } from './day.ts'
import { monthOf } from './edits.ts'
import type { Investment } from './investments.ts'
import { carriedCents, countedCents } from './month-count.ts'
import { openingBalance } from './opening-balance.ts'
import type { Account, Transaction } from './projection.ts'
import { partsOf } from './split.ts'

/** O que conta como gasto no mês, em real. O que se guarda fica fora, como em `monthBudget`. */
const isSpent = (budgets: Budgets, transaction: Transaction) =>
  transaction.cents < 0 &&
  !transaction.excluded &&
  transaction.currency === BUDGET_CURRENCY &&
  !isSaved(budgets, transaction)

/** O que conta como entrada no mês, em real. */
const isIncome = ({ cents, excluded, currency }: Transaction) => cents > 0 && !excluded && currency === BUDGET_CURRENCY

/** Quanto conta em cada valor de `keyOf`, em centavos positivos. */
function sumBy<Key>(transactions: Transaction[], keyOf: (transaction: Transaction) => Key) {
  const sums = new Map<Key, number>()
  for (const transaction of transactions) {
    const key = keyOf(transaction)
    sums.set(key, (sums.get(key) ?? 0) + Math.abs(countedCents(transaction)))
  }
  return sums
}
/** Da dividida, só as partes que são gasto. */
const spentIn = (budgets: Budgets, transactions: Transaction[]) =>
  transactions.flatMap(partsOf).filter((part) => isSpent(budgets, part))

/** Os gastos de cada dia. O dia sem gasto não aparece, e o de outro mês, sim, se a transação conta neste. */
export const spentByDay = (budgets: Budgets, transactions: Transaction[]) =>
  sumBy(spentIn(budgets, transactions), ({ day }) => day)

export type TagTotal = { tagId: string | undefined; cents: number }
/** Do maior para o menor. O que está sem tag vem por último. */
const totalByTag = (transactions: Transaction[]): TagTotal[] =>
  [...sumBy(transactions, ({ tagId }) => tagId || undefined)]
    .map(([tagId, cents]) => ({ tagId, cents }))
    .sort((a, b) => Number(!a.tagId) - Number(!b.tagId) || b.cents - a.cents)
export const spentByTag = (budgets: Budgets, transactions: Transaction[]) => totalByTag(spentIn(budgets, transactions))
export const incomeByTag = (transactions: Transaction[]) => totalByTag(transactions.flatMap(partsOf).filter(isIncome))

/** Dia do mês seguinte em que o mês fecha: os bancos demoram a mandar os últimos dias, e até lá a sobra pode mudar. */
export const CLOSING_DAY = 5
const isClosed = (month: string, today: string) =>
  today >= `${shiftMonth(month, 1)}-${String(CLOSING_DAY).padStart(2, '0')}`

/**
 * A sobra que um mês recebe do anterior, `from`. Negativa é a falta. Com `isOpen`, `from` ainda não fechou. Com
 * `isOpening`, é o que havia nas contas quando a sobra começou.
 */
export type Carry = { from: string; cents: number; isOpen?: true; isOpening?: true }
/** Quanto a sobra soma no mês. A falta não conta aqui: ela sai como gasto. */
export const surplusOf = (carry: Carry | undefined) => Math.max(0, carry?.cents ?? 0)
/**
 * O que sobrou de todos os meses antes de `month`, desde o que o dono escolheu ou o primeiro com transações, mais o que
 * já havia nas contas quando ele começou. É calculada a cada leitura: a transação que chega atrasada, ou que muda de
 * tag, já corrige a sobra. Ausente quando não há nada antes.
 */
export function carryInto(
  { carryStart }: Budgets,
  transactions: Transaction[],
  accounts: Account[],
  { month, today }: { month: string; today: string },
) {
  const start = carryStart ?? transactions.map(monthOf).sort()[0]
  if (!start || month < start) return
  const before = transactions.filter((transaction) => {
    const counted = monthOf(transaction)
    return counted >= start && counted < month
  })
  const opening = openingBalance(accounts, transactions, start)
  if (!before.length && !opening) return
  const from = shiftMonth(month, -1)
  // O mesmo que somar o `left` de cada `monthBudget`: guardar e gastar saem do mês do mesmo jeito.
  const inReais = before.filter(({ currency }) => currency === BUDGET_CURRENCY)
  const carry: Carry = { from, cents: inReais.reduce((sum, transaction) => sum + carriedCents(transaction), opening) }
  if (!isClosed(from, today)) carry.isOpen = true
  if (month === start) carry.isOpening = true
  return carry
}

/** `left` é só do próprio mês: a sobra dos anteriores vem à parte, em `carry`. */
export type MonthSummary = {
  month: string
  income: number
  spent: number
  saved: number
  /** O saldo das escondidas. Já está em `left`. */
  hidden: number
  left: number
  carry?: Carry
}
/** Até `count` meses, terminando em `month`. Começa no primeiro que tem alguma transação. */
export function monthHistory(
  budgets: Budgets,
  transactions: Transaction[],
  accounts: Account[],
  { month, count, today }: { month: string; count: number; today: string },
): MonthSummary[] {
  const byMonth = new Map<string, Transaction[]>()
  for (const transaction of transactions) {
    const key = monthOf(transaction)
    const sameMonth = byMonth.get(key)
    if (sameMonth) sameMonth.push(transaction)
    else byMonth.set(key, [transaction])
  }
  const [first] = [...byMonth.keys()].sort()
  if (!first) return []
  return Array.from({ length: count }, (_, index) => shiftMonth(month, index + 1 - count))
    .filter((each) => each >= first)
    .map((each) => {
      const { income, spent, saved, hidden, left } = monthBudget(budgets, byMonth.get(each) ?? [], each)
      return {
        month: each,
        income,
        spent,
        saved,
        hidden,
        left,
        carry: carryInto(budgets, transactions, accounts, { month: each, today }),
      }
    })
}

export type NetWorth = { currency: string; bank: number; credit: number; invested: number; total: number }
/**
 * O que há nas contas e nos investimentos menos o que se deve nos cartões, por moeda. A conta sem saldo
 * conhecido fica fora.
 */
export function netWorth(accounts: Account[], investments: Investment[] = []): NetWorth[] {
  const worth = new Map<string, NetWorth>()
  const add = (currency: string, part: 'bank' | 'credit' | 'invested', cents: number) => {
    const sum = worth.get(currency) ?? { currency, bank: 0, credit: 0, invested: 0, total: 0 }
    sum[part] += cents
    sum.total += cents
    worth.set(currency, sum)
  }
  for (const { currency, kind, balance } of accounts) if (balance) add(currency, kind, balance.cents)
  for (const { currency, cents } of investments) add(currency, 'invested', cents)
  return [...worth.values()]
}

/** As mais novas até `today`. O banco já manda as próximas parcelas, com a data em que vão cair. */
export const latestTransactions = (transactions: Transaction[], { today, count }: { today: string; count: number }) =>
  transactions.filter(({ day }) => day <= today).slice(0, count)
