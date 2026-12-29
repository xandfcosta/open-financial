import type { BankNames } from './chosen-names.ts'
import { isDay } from './day.ts'
import type { Fact } from './events.ts'

export const INVESTMENT_KINDS = ['treasury', 'fixed_income', 'equity', 'fund', 'retirement', 'other'] as const
export type InvestmentKind = (typeof INVESTMENT_KINDS)[number]
/** Uma aplicação, como o banco a informa. */
export type Investment = {
  investmentId: string
  name: string
  kind: InvestmentKind
  currency: string
  /** O que se receberia hoje, já sem os impostos. */
  cents: number
  /** Antes dos impostos, como o banco mostra. Ausente se ele não informou ou se a leitura é de antes de o app o guardar. */
  gross?: number
  /** O que foi aplicado e ainda não saiu. Nulo se o banco não informou. */
  invested: number | null
  /** Nulo no que não vence ou quando o banco não disse. */
  dueDay: string | null
}
/** Tudo o que uma conexão mostrou de uma vez. */
export type BankInvestments = { institution: string; day: string; investments: Investment[] }
/** Pelo ID da conexão. */
export type Investments = Record<string, BankInvestments>

const isText = (value: unknown) => typeof value === 'string'
const CHECKS: Record<keyof Investment, (value: unknown) => boolean> = {
  gross: (value) => value === undefined || Number.isSafeInteger(value),
  investmentId: isText,
  name: isText,
  kind: (value) => INVESTMENT_KINDS.some((kind) => kind === value),
  currency: isText,
  cents: Number.isSafeInteger,
  invested: (value) => value === null || Number.isSafeInteger(value),
  dueDay: (value) => value === null || (typeof value === 'string' && isDay(value)),
}
const FIELDS = Object.keys(CHECKS) as (keyof Investment)[]

/** O valor que o banco mostra. Sem ele, o líquido. */
export const grossOf = ({ gross, cents }: Investment) => gross ?? cents

const isInvestment = (value: unknown) =>
  typeof value === 'object' &&
  value !== null &&
  FIELDS.every((field) => CHECKS[field]((value as Record<string, unknown>)[field]))
export const isInvestmentList = (value: unknown): value is Investment[] =>
  Array.isArray(value) && value.every(isInvestment)

export function applyToInvestments(current: Investments, fact: Fact): Investments {
  if (fact.type !== 'InvestmentsRecorded') return current
  const { connectionId, institution, day, investments } = fact
  const known = current[connectionId]
  return known && known.day > day ? current : { ...current, [connectionId]: { institution, day, investments } }
}

function isSameList(known: Investment[], seen: Investment[]) {
  const byId = new Map(known.map((investment) => [investment.investmentId, investment]))
  return (
    known.length === seen.length &&
    seen.every((investment) => {
      const same = byId.get(investment.investmentId)
      return same && FIELDS.every((field) => same[field] === investment[field])
    })
  )
}

/** Vazio quando nada mudou desde o que se sabia. A lista vazia só importa se antes havia algo nela. */
export function newInvestments(current: Investments, connectionId: string, seen: BankInvestments): Fact[] {
  const known = current[connectionId]
  if (!known && !seen.investments.length) return []
  if (known && known.day > seen.day) return []
  if (known?.institution === seen.institution && isSameList(known.investments, seen.investments)) return []
  return [{ type: 'InvestmentsRecorded', connectionId, ...seen }]
}

/** As aplicações de mesmo nome num banco. Um CDB comprado aos poucos chega como dezenas delas. */
export type InvestmentGroup = {
  connectionId: string
  institution: string
  name: string
  kind: InvestmentKind
  currency: string
  /** A soma do que o banco mostra, antes dos impostos. */
  cents: number
  /** Da que vence primeiro à que não vence. */
  investments: Investment[]
}

const byDueDay = (a: Investment, b: Investment) => (a.dueDay ?? '9999').localeCompare(b.dueDay ?? '9999')

/** Da maior para a menor, com o nome de banco que o dono vê. */
export function groupInvestments(investments: Investments, names: BankNames): InvestmentGroup[] {
  const groups = new Map<string, InvestmentGroup>()
  for (const [connectionId, bank] of Object.entries(investments)) {
    const institution = names[connectionId] ?? bank.institution
    for (const investment of [...bank.investments].sort(byDueDay)) {
      const { name, kind, currency } = investment
      const key = JSON.stringify([connectionId, kind, currency, name])
      const group = groups.get(key) ?? { connectionId, institution, name, kind, currency, cents: 0, investments: [] }
      group.cents += grossOf(investment)
      group.investments.push(investment)
      groups.set(key, group)
    }
  }
  return [...groups.values()].sort((a, b) => b.cents - a.cents)
}

/** Junta os grupos por banco, por moeda ou pelo que `keyOf` disser, na ordem em que aparecem. */
export function gather(groups: InvestmentGroup[], keyOf: (group: InvestmentGroup) => string): InvestmentGroup[][] {
  const gathered = new Map<string, InvestmentGroup[]>()
  for (const group of groups) gathered.set(keyOf(group), [...(gathered.get(keyOf(group)) ?? []), group])
  return [...gathered.values()]
}

export const sumOfGroups = (groups: InvestmentGroup[]) => groups.reduce((sum, { cents }) => sum + cents, 0)

export type InvestmentTotals = {
  /** Antes dos impostos. */
  gross: number
  /** O que se receberia hoje, e o que entra no patrimônio. */
  net: number
  /** Só das aplicações em que o banco informou quanto foi aplicado. */
  invested: number
  /** O que elas valem a mais do que se aplicou, ou a menos, antes dos impostos. */
  gain: number
  /** Quantas ficaram fora das duas contas acima. */
  unknown: number
  /** O próximo vencimento, a partir de hoje. */
  nextDue?: string
}
export function investmentTotals(investments: Investment[], today: string): InvestmentTotals {
  const totals: InvestmentTotals = { gross: 0, net: 0, invested: 0, gain: 0, unknown: 0 }
  for (const investment of investments) {
    const { cents, invested, dueDay } = investment
    const gross = grossOf(investment)
    totals.gross += gross
    totals.net += cents
    if (invested === null) totals.unknown++
    else {
      totals.invested += invested
      totals.gain += gross - invested
    }
    if (dueDay && dueDay >= today && (!totals.nextDue || dueDay < totals.nextDue)) totals.nextDue = dueDay
  }
  return totals
}
