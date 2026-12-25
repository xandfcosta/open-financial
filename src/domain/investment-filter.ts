import { shiftMonth } from './day.ts'
import { type Investment, type InvestmentGroup, type InvestmentKind, investmentTotals } from './investments.ts'
import { comparable } from './text.ts'

/** Cada aplicação cai em um só. `month` inclui a que já venceu e o banco ainda mostra. */
export const DUE_RANGES = ['month', 'year', 'later', 'never'] as const
export type DueRange = (typeof DUE_RANGES)[number]
export const isDueRange = (value: string | undefined): value is DueRange => DUE_RANGES.some((range) => range === value)

/** O que o dono escolheu ver. Campo vazio não filtra. */
export type InvestmentFilter = {
  text: string
  kind: InvestmentKind | ''
  connectionId: string
  due: DueRange | ''
}
export const NO_INVESTMENT_FILTER: InvestmentFilter = { text: '', kind: '', connectionId: '', due: '' }

function dueRangeOf({ dueDay }: Investment, today: string): DueRange {
  if (!dueDay) return 'never'
  // O texto se compara na ordem certa mesmo quando o dia não existe no outro mês.
  const after = (months: number) => shiftMonth(today.slice(0, 7), months) + today.slice(7)
  if (dueDay <= after(1)) return 'month'
  return dueDay <= after(12) ? 'year' : 'later'
}

/** O vencimento é de cada aplicação: a linha fica só com as que servem, e vale a soma delas. */
export function filterInvestments(
  groups: InvestmentGroup[],
  { text, kind, connectionId, due }: InvestmentFilter,
  today: string,
): InvestmentGroup[] {
  const wanted = comparable(text)
  const found = groups.filter(
    (group) =>
      (!kind || group.kind === kind) &&
      (!connectionId || group.connectionId === connectionId) &&
      comparable(group.name).includes(wanted),
  )
  if (!due) return found
  return found
    .map((group) => {
      const investments = group.investments.filter((investment) => dueRangeOf(investment, today) === due)
      return { ...group, investments, cents: investments.reduce((sum, { cents }) => sum + cents, 0) }
    })
    .filter(({ investments }) => investments.length)
}

/** O primeiro é o de sempre: do maior valor para o menor. */
export const INVESTMENT_ORDERS = ['largest', 'smallest', 'soonest', 'latest'] as const
export type InvestmentOrder = (typeof INVESTMENT_ORDERS)[number]
export const isInvestmentOrder = (value: string | undefined): value is InvestmentOrder =>
  INVESTMENT_ORDERS.some((order) => order === value)

/** Pelo vencimento, conta o próximo de cada linha. As que não vencem ficam sempre no fim. */
export function sortInvestments(groups: InvestmentGroup[], order: InvestmentOrder, today: string) {
  if (order === 'largest') return [...groups].sort((a, b) => b.cents - a.cents)
  if (order === 'smallest') return [...groups].sort((a, b) => a.cents - b.cents)
  const direction = order === 'soonest' ? 1 : -1
  return groups
    .map((group) => ({ group, due: investmentTotals(group.investments, today).nextDue }))
    .sort((a, b) => {
      if (!a.due || !b.due) return Number(!a.due) - Number(!b.due)
      return direction * a.due.localeCompare(b.due)
    })
    .map(({ group }) => group)
}
