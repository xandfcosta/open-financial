import { type Budgets, isSaved } from './budgets.ts'
import { daysIn, shiftMonth } from './day.ts'
import type { Fact } from './events.ts'
import type { Transaction } from './projection.ts'
import { comparable } from './text.ts'

/** O que o dono disse de cada nome: verdadeiro é recorrente, falso não é, e ausente deixa o app sugerir. */
export type RecurringChoices = Record<string, boolean>

/** `late` passou do dia de sempre e não veio. `stopped` não veio nem no mês passado. */
export type RecurringStatus = 'came' | 'expected' | 'late' | 'stopped'
export type Recurring = {
  /** A cobrança mais recente. */
  latest: Transaction
  usualDay: number
  /** Quantas vieram seguidas, uma por mês. */
  count: number
  status: RecurringStatus
  /** Quanto subiu desde a cobrança anterior, em centavos. Zero se não subiu. */
  rise: number
}

const DAY_MS = 86_400_000
// Entre uma cobrança e a seguinte. O fim de semana e o feriado adiam, e fevereiro encurta.
const MIN_DAYS_APART = 24
const MAX_DAYS_APART = 38
const CHARGES_NEEDED = 3

/** Sem os números: muitos bancos põem no nome a data ou um código, que mudam a cada mês. */
function nameKey(description: string) {
  const name = comparable(description)
  return name.replace(/[^\p{L}]+/gu, ' ').trim() || name
}
const groupKey = ({ description, currency }: Transaction) => currency + ' ' + nameKey(description)

export function applyToRecurring(current: RecurringChoices, fact: Fact): RecurringChoices {
  if (fact.type !== 'RecurrenceSet') return current
  return { ...current, [nameKey(fact.description)]: fact.recurring }
}

/** Vale para todas as cobranças com o nome desta. Vazio quando a escolha já era essa ou não é um gasto. */
export function setRecurring(
  choices: RecurringChoices,
  transaction: Transaction | undefined,
  recurring: boolean,
): Fact[] {
  if (!transaction || transaction.cents >= 0) return []
  const { description } = transaction
  if (choices[nameKey(description)] === recurring) return []
  return [{ type: 'RecurrenceSet', description, recurring }]
}

/** Só gasto que conta no mês pode ser recorrente: o que se guarda e o que só muda de lugar ficam fora. */
export const canRecur = (budgets: Budgets, transaction: Transaction) =>
  transaction.cents < 0 && !transaction.excluded && !isSaved(budgets, transaction)

const daysApart = (a: Transaction, b: Transaction) => Math.abs(Date.parse(a.day) - Date.parse(b.day)) / DAY_MS

/** As últimas cobranças que vieram uma por mês, da mais nova para a mais antiga. */
function monthlyRun(charges: Transaction[]) {
  const end = charges.findIndex((charge, index) => {
    const previous = charges[index + 1]
    if (!previous) return true
    const days = daysApart(charge, previous)
    return days < MIN_DAYS_APART || days > MAX_DAYS_APART
  })
  return charges.slice(0, end + 1)
}

function installmentOf({ description, day }: Transaction) {
  const [, number, total] = description.match(/\b(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\b/i) ?? []
  // "12/26" em 2026 é o mês e o ano da cobrança.
  if (!number || !total || total === day.slice(2, 4)) return
  return { number: Number(number), total: Number(total) }
}
/** "2/10" e depois "3/10" são parcelas. "05/11" e depois "05/12" são datas. */
const isInstallmentPlan = (charges: Transaction[]) =>
  charges.some((charge, index) => {
    const [current, previous] = [charge, charges[index + 1]].map((each) => each && installmentOf(each))
    return current && previous && current.total === previous.total && current.number === previous.number + 1
  })

/** O dia que mais se repete ou, no empate, o mais recente. */
function usualDayOf(charges: Transaction[]) {
  const counts = new Map<number, number>()
  for (const charge of charges) {
    const day = Number(charge.day.slice(8))
    counts.set(day, (counts.get(day) ?? 0) + 1)
  }
  const [[usual]] = [...counts].sort(([, a], [, b]) => b - a)
  return usual
}

function statusOf(latest: Transaction, usualDay: number, today: string): RecurringStatus {
  const month = today.slice(0, 7)
  const latestMonth = latest.day.slice(0, 7)
  if (latestMonth === month) return 'came'
  if (latestMonth < shiftMonth(month, -1)) return 'stopped'
  return Number(today.slice(8)) > Math.min(usualDay, daysIn(month)) ? 'late' : 'expected'
}

/** `confirmed` é o que o dono marcou. `suggested` é o que parece se repetir, e ele ainda não disse nada. */
export type RecurringLists = { confirmed: Recurring[]; suggested: Recurring[] }

/**
 * Os gastos que se repetem todo mês, na ordem do dia em que vêm. `transactions` são todas, da mais nova para a
 * mais antiga. O app só sugere: quem diz que um gasto é recorrente é o dono.
 */
export function findRecurring(
  transactions: Transaction[],
  { choices, budgets, today }: { choices: RecurringChoices; budgets: Budgets; today: string },
): RecurringLists {
  const groups = new Map<string, Transaction[]>()
  for (const transaction of transactions) {
    // O banco já manda parcelas com a data em que ainda vão cair.
    if (transaction.day > today || !canRecur(budgets, transaction)) continue
    const key = groupKey(transaction)
    const group = groups.get(key)
    if (group) group.push(transaction)
    else groups.set(key, [transaction])
  }
  const lists: RecurringLists = { confirmed: [], suggested: [] }
  for (const charges of groups.values()) {
    const [latest, previous] = charges
    const run = monthlyRun(charges)
    const usualDay = usualDayOf(run)
    const status = statusOf(latest, usualDay, today)
    const rise = previous ? Math.max(0, previous.cents - latest.cents) : 0
    const recurring = { latest, usualDay, count: run.length, status, rise }
    const choice = choices[nameKey(latest.description)]
    if (choice === true) lists.confirmed.push(recurring)
    else if (choice === undefined && run.length >= CHARGES_NEEDED && status !== 'stopped' && !isInstallmentPlan(run))
      lists.suggested.push(recurring)
  }
  const byDay = (a: Recurring, b: Recurring) => a.usualDay - b.usualDay || a.latest.cents - b.latest.cents
  return { confirmed: lists.confirmed.sort(byDay), suggested: lists.suggested.sort(byDay) }
}

/** O dono marcou os gastos com o nome deste? */
export const isConfirmed = (choices: RecurringChoices, { description }: Transaction) =>
  choices[nameKey(description)] === true

export type RecurringTotal = { currency: string; all: number; came: number; missing: number }
/** Quanto somam por mês, por moeda, em centavos positivos. A que parou de vir não entra. */
export function recurringTotals(recurring: Recurring[]): RecurringTotal[] {
  const totals = new Map<string, RecurringTotal>()
  for (const { latest, status } of recurring) {
    if (status === 'stopped') continue
    const { currency, cents } = latest
    const total = totals.get(currency) ?? { currency, all: 0, came: 0, missing: 0 }
    total.all -= cents
    total[status === 'came' ? 'came' : 'missing'] -= cents
    totals.set(currency, total)
  }
  return [...totals.values()]
}
