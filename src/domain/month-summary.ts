import { BUDGET_CURRENCY, type Budgets, isSaved, monthBudget } from './budgets.ts'
import { shiftMonth } from './day.ts'
import { monthOf } from './edits.ts'
import type { Investment } from './investments.ts'
import { countedCents } from './month-count.ts'
import type { Account, Transaction } from './projection.ts'

/** O que conta como gasto no mês, em real. O que se guarda fica fora, como em `monthBudget`. */
const isSpent = (budgets: Budgets, transaction: Transaction) =>
  transaction.cents < 0 &&
  !transaction.excluded &&
  transaction.currency === BUDGET_CURRENCY &&
  !isSaved(budgets, transaction)

/** Quanto se gastou em cada valor de `keyOf`, em centavos positivos. */
function spentBy<Key>(budgets: Budgets, transactions: Transaction[], keyOf: (transaction: Transaction) => Key) {
  const spent = new Map<Key, number>()
  for (const transaction of transactions) {
    if (!isSpent(budgets, transaction)) continue
    const key = keyOf(transaction)
    spent.set(key, (spent.get(key) ?? 0) - countedCents(transaction))
  }
  return spent
}

/** Os gastos de cada dia. O dia sem gasto não aparece, e o de outro mês, sim, se a transação conta neste. */
export const spentByDay = (budgets: Budgets, transactions: Transaction[]) =>
  spentBy(budgets, transactions, ({ day }) => day)

export type TagSpent = { tagId: string | undefined; cents: number }
/** Os gastos de cada tag, do maior para o menor. O que está sem tag vem por último. */
export const spentByTag = (budgets: Budgets, transactions: Transaction[]): TagSpent[] =>
  [...spentBy(budgets, transactions, ({ tagId }) => tagId || undefined)]
    .map(([tagId, cents]) => ({ tagId, cents }))
    .sort((a, b) => Number(!a.tagId) - Number(!b.tagId) || b.cents - a.cents)

export type MonthSummary = { month: string; income: number; spent: number; saved: number; left: number }
/** Até `count` meses, terminando em `month`. Começa no primeiro que tem alguma transação. */
export function monthHistory(
  budgets: Budgets,
  transactions: Transaction[],
  { month, count }: { month: string; count: number },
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
      const { income, spent, saved, left } = monthBudget(budgets, byMonth.get(each) ?? [], each)
      return { month: each, income, spent, saved, left }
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
