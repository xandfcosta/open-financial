import { shiftMonth } from './day.ts'
import { monthOf } from './edits.ts'
import type { Fact } from './events.ts'
import { countedCents } from './month-count.ts'
import type { StoredTransaction, Transaction } from './projection.ts'
import { partsOf } from './split.ts'

/** `share` é a fatia inicial, e `tags`, as tags iniciais que caem nele. Em `isSaving` o dinheiro é guardado, e não gasto. */
const INITIAL = [
  { id: 'fixed', name: 'Custos Fixos', share: 3000, tags: ['food', 'transport', 'health', 'bills'], isSaving: false },
  { id: 'comfort', name: 'Conforto', share: 1500, tags: ['clothing'], isSaving: false },
  { id: 'fun', name: 'Prazeres', share: 1000, tags: ['leisure'], isSaving: false },
  { id: 'goals', name: 'Metas', share: 1500, tags: [], isSaving: true },
  { id: 'knowledge', name: 'Conhecimento', share: 500, tags: ['education'], isSaving: false },
  { id: 'freedom', name: 'Liberdade Financeira', share: 2500, tags: ['investment'], isSaving: true },
] as const
export type BudgetId = (typeof INITIAL)[number]['id']
export type Budget = { id: BudgetId; name: string; isSaving: boolean }
export const BUDGETS: readonly Budget[] = INITIAL

/** 100%. As fatias são centésimos de por cento, inteiros, para a soma ser exata. */
export const WHOLE = 10_000
export type Shares = Record<BudgetId, number>
/** Como um mês é dividido. `base` nula divide o que entrou no mês, com a sobra do anterior; senão, é um valor fixo em centavos. */
export type MonthPlan = { shares: Shares; base: number | null }
export const DEFAULT_PLAN: MonthPlan = {
  shares: Object.fromEntries(INITIAL.map(({ id, share }) => [id, share])) as Shares,
  base: null,
}

/** O que os eventos dizem dos orçamentos. */
export type Budgets = {
  plans: Record<string, MonthPlan>
  /** De cada tag, o orçamento a partir de cada mês. */
  tagBudgets: Record<string, Record<string, string>>
  /** Ausente, a sobra conta desde o primeiro mês do histórico. */
  carryStart?: string
}
export const NO_BUDGETS: Budgets = { plans: {}, tagBudgets: {} }

export const budgetWith = (id: string | undefined) => BUDGETS.find((budget) => budget.id === id)

export function isShares(value: unknown): value is Shares {
  if (typeof value !== 'object' || value === null) return false
  const shares = Object.entries(value)
  if (shares.length !== BUDGETS.length || !shares.every(([id]) => budgetWith(id))) return false
  return (
    shares.every(([, share]) => Number.isSafeInteger(share) && share >= 0) &&
    shares.reduce((sum, [, share]) => sum + share, 0) === WHOLE
  )
}
// Um bilhão de reais. Acima de nove bilhões, a conta das fatias perderia a exatidão.
const BASE_LIMIT = 100_000_000_000
export const isBase = (value: unknown): value is number | null =>
  value === null || (Number.isSafeInteger(value) && (value as number) > 0 && (value as number) <= BASE_LIMIT)

export function applyToBudgets(current: Budgets, fact: Fact): Budgets {
  if (fact.type === 'BudgetPlanSet') {
    const { month, shares, base } = fact
    return { ...current, plans: { ...current.plans, [month]: { shares, base } } }
  }
  if (fact.type === 'CarryStartSet') return { ...current, carryStart: fact.month }
  if (fact.type === 'TagBudgetSet') {
    const { tagId, month, budgetId } = fact
    const months = { ...current.tagBudgets[tagId], [month]: budgetId }
    return { ...current, tagBudgets: { ...current.tagBudgets, [tagId]: months } }
  }
  return current
}

/** Vazio quando nada muda ou o mês ainda não começou. */
export const setCarryStart = (budgets: Budgets, month: string, currentMonth: string): Fact[] =>
  month > currentMonth || budgets.carryStart === month ? [] : [{ type: 'CarryStartSet', month }]

const latestUntil = (months: string[], month: string) =>
  months
    .filter((each) => each <= month)
    .sort()
    .at(-1)

/** Sem uma divisão própria, o mês copia a do anterior mais próximo que tenha uma. */
export function planOf({ plans }: Budgets, month: string): MonthPlan {
  const source = latestUntil(Object.keys(plans), month)
  return (source && plans[source]) || DEFAULT_PLAN
}

const isSamePlan = (a: MonthPlan, b: MonthPlan) =>
  a.base === b.base && BUDGETS.every(({ id }) => a.shares[id] === b.shares[id])

/** Vazio quando nada muda ou a divisão não serve. Só altera `month`: nenhum outro mês já começado muda junto. */
export function setPlan(
  budgets: Budgets,
  { month, currentMonth, plan }: { month: string; currentMonth: string; plan: MonthPlan },
): Fact[] {
  if (month > currentMonth || !isShares(plan.shares) || !isBase(plan.base)) return []
  if (isSamePlan(planOf(budgets, month), plan)) return []
  const facts: Fact[] = [{ type: 'BudgetPlanSet', month, ...plan }]
  const next = shiftMonth(month, 1)
  // O mês seguinte já começou copiando este: a cópia vira própria, senão ele mudaria também.
  if (next <= currentMonth && !budgets.plans[next])
    facts.push({ type: 'BudgetPlanSet', month: next, ...planOf(budgets, next) })
  return facts
}

/** O orçamento em que a tag cai num mês. Ausente na tag que o dono criou antes de existir orçamento. */
export function budgetOfTag({ tagBudgets }: Budgets, tagId: string, month: string): Budget | undefined {
  const months = tagBudgets[tagId] ?? {}
  const source = latestUntil(Object.keys(months), month)
  if (source) return budgetWith(months[source])
  const initial = INITIAL.find(({ tags }) => tags.some((tag) => tag === tagId))
  if (initial) return budgetWith(initial.id)
  // Uma compra pode ser mais antiga do que a tag que a marca: vale a primeira escolha.
  const [first] = Object.keys(months).sort()
  return first ? budgetWith(months[first]) : undefined
}

/** Vale de `month` em diante. Vazio quando nada muda. */
export function setTagBudget(
  budgets: Budgets,
  { tagId, budgetId, month }: { tagId: string; budgetId: string; month: string },
): Fact[] {
  if (!budgetWith(budgetId) || budgetOfTag(budgets, tagId, month)?.id === budgetId) return []
  return [{ type: 'TagBudgetSet', tagId, budgetId, month }]
}

/** A tag nova já nasce num orçamento. Vazio se a tag ou o orçamento não servem. */
export function withBudget(created: Fact[], { budgetId, month }: { budgetId: string; month: string }): Fact[] {
  if (!budgetWith(budgetId)) return []
  return created.flatMap((fact): Fact[] =>
    fact.type === 'TagCreated' ? [fact, { type: 'TagBudgetSet', tagId: fact.tagId, budgetId, month }] : [fact],
  )
}

/** O que o dono escolheu para esta transação ou, sem escolha, o orçamento da tag dela. Da dividida, peça o de cada parte. */
export function budgetOf(budgets: Budgets, transaction: Transaction): Budget | undefined {
  const { budgetId, tagId } = transaction
  return budgetWith(budgetId) ?? (tagId ? budgetOfTag(budgets, tagId, monthOf(transaction)) : undefined)
}

/** Os orçamentos em que ela cai, sem repetir: um por parte, se estiver dividida. */
export const budgetsOf = (budgets: Budgets, transaction: Transaction): Budget[] => [
  ...new Set(partsOf(transaction).flatMap((part) => budgetOf(budgets, part) ?? [])),
]

/** Põe só esta transação em outro orçamento ou, com `null`, a devolve ao da tag. */
export function setTransactionBudget(transaction: StoredTransaction | undefined, budgetId: string | null): Fact[] {
  if (!transaction || (transaction.budgetId ?? null) === budgetId) return []
  if (budgetId !== null && !budgetWith(budgetId)) return []
  const { transactionId, accountId } = transaction
  return [{ type: 'TransactionBudgetSet', transactionId, accountId, budgetId }]
}

/** Uma saída que guarda dinheiro em vez de gastar. A dividida, só se todas as partes guardam. */
export const isSaved = (budgets: Budgets, transaction: Transaction) =>
  transaction.cents < 0 && partsOf(transaction).every((part) => budgetOf(budgets, part)?.isSaving)

/** Divide `base` sem perder nem criar centavo: os que sobram vão para as maiores frações. */
export function limitsOf(base: number, shares: Shares): Record<BudgetId, number> {
  const parts = BUDGETS.map(({ id }, position) => {
    const exact = base * shares[id]
    return { id, position, cents: Math.floor(exact / WHOLE), rest: exact % WHOLE }
  })
  let left = base - parts.reduce((sum, { cents }) => sum + cents, 0)
  for (const part of [...parts].sort((a, b) => b.rest - a.rest || a.position - b.position)) {
    if (left <= 0) break
    part.cents++
    left--
  }
  return Object.fromEntries(parts.map(({ id, cents }) => [id, cents])) as Record<BudgetId, number>
}

export const BUDGET_CURRENCY = 'BRL'
/** `count` é de quantas transações vem o que foi usado. */
export type BudgetLine = Budget & { share: number; limit: number; used: number; count: number }
/** `near` e `over` são de quem gasta; `saving` e `met`, de quem guarda. */
export type BudgetState = 'fine' | 'near' | 'over' | 'saving' | 'met'
const NEAR = 0.8
export function stateOf({ isSaving, used, limit }: BudgetLine): BudgetState {
  if (isSaving) return used > 0 && used >= limit ? 'met' : 'saving'
  if (used > limit) return 'over'
  return used > 0 && used >= limit * NEAR ? 'near' : 'fine'
}
export type Amount = { count: number; cents: number }
export type MonthBudget = {
  plan: MonthPlan
  /** O valor dividido entre os orçamentos. */
  base: number
  income: number
  spent: number
  saved: number
  /** O saldo das escondidas: pesa em `left`, e em mais nada aqui. */
  hidden: number
  left: number
  lines: BudgetLine[]
  /** Gastos sem tag, que não caem em nenhum orçamento. */
  untagged: Amount
  /** Gastos com uma tag do dono que ainda não tem orçamento. */
  unassigned: Amount
  /** Quantas transações estão em outra moeda. Elas ficam fora de tudo aqui. */
  foreign: number
}

/**
 * O mês dividido, em centavos de real. `transactions` são todas as do mês. `surplus` é a sobra que ele recebeu: aumenta
 * a base, e não o que entrou.
 */
export function monthBudget(budgets: Budgets, transactions: Transaction[], month: string, surplus = 0): MonthBudget {
  const counted = transactions.filter(({ excluded }) => !excluded)
  const hidden = transactions
    .filter((each) => each.hidden && each.currency === BUDGET_CURRENCY)
    .reduce((total, { cents }) => total + cents, 0)
  const used = new Map<BudgetId, Amount>()
  const untagged = { count: 0, cents: 0 }
  const unassigned = { count: 0, cents: 0 }
  let income = 0
  let foreign = 0
  for (const transaction of counted) {
    const { currency } = transaction
    const cents = countedCents(transaction)
    if (currency !== BUDGET_CURRENCY) {
      foreign++
      continue
    }
    if (cents >= 0) {
      income += cents
      continue
    }
    const reached = new Set<Amount>()
    for (const part of partsOf(transaction)) {
      const budget = budgetOf(budgets, part)
      const outside = part.tagId ? unassigned : untagged
      const amount = budget ? (used.get(budget.id) ?? { count: 0, cents: 0 }) : outside
      amount.cents -= countedCents(part)
      if (budget) used.set(budget.id, amount)
      reached.add(amount)
    }
    // Duas partes no mesmo orçamento ainda são uma transação só.
    for (const amount of reached) amount.count++
  }
  const plan = planOf(budgets, month)
  const base = plan.base ?? income + surplus
  const limits = limitsOf(base, plan.shares)
  const lines = BUDGETS.map((budget) => ({
    ...budget,
    share: plan.shares[budget.id],
    limit: limits[budget.id],
    used: used.get(budget.id)?.cents ?? 0,
    count: used.get(budget.id)?.count ?? 0,
  }))
  const total = (isSaving: boolean) =>
    lines.filter((line) => line.isSaving === isSaving).reduce((sum, line) => sum + line.used, 0)
  const spent = total(false) + untagged.cents + unassigned.cents
  const saved = total(true)
  const left = income - spent - saved + hidden
  return { plan, base, income, spent, saved, hidden, left, lines, untagged, unassigned, foreign }
}
