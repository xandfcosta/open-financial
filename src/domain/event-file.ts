import { isAccountDetail } from './account-detail.ts'
import { isBase, isShares } from './budgets.ts'
import { isMonthDay } from './card-bills.ts'
import { isDay as isCalendarDay, isMonth } from './day.ts'
import type { Fact, LedgerEvent } from './events.ts'
import { isInvestmentList } from './investments.ts'
import { isSplit } from './split.ts'

/** Um trecho do histórico de um aparelho: tudo depois de `after`, até `through`. */
export type Span = { after: number; through: number }
export type EventFile = { device: string; span: Span; events: LedgerEvent[] }

const pad = (clock: number) => String(clock).padStart(6, '0')

/** O nome diz o que o arquivo cobre. Assim, um arquivo que falta aparece só pela lista de nomes. */
export const eventFileName = (device: string, { after, through }: Span) =>
  `${device}-${pad(after)}-${pad(through)}.json`

export function parseEventFileName(name: string): { device: string; span: Span } | undefined {
  const [, device, after, through] = name.match(/^(.+)-(\d+)-(\d+)\.json$/) ?? []
  const span = { after: Number(after), through: Number(through) }
  return device && span.after < span.through ? { device, span } : undefined
}

const byStart = (a: Span, b: Span) => a.after - b.after

/** As partes de `wanted` que nada cobre. Trechos repetidos ou sobrepostos não atrapalham. */
export function missingSpans(covered: Span[], wanted: Span[]): Span[] {
  const sorted = [...covered].sort(byStart)
  return wanted.flatMap(({ after, through }) => {
    const missing: Span[] = []
    let reached = after
    for (const span of sorted) {
      if (span.after >= through) break
      if (span.after > reached) missing.push({ after: reached, through: span.after })
      reached = Math.max(reached, span.through)
    }
    if (reached < through) missing.push({ after: reached, through })
    return missing
  })
}

/** Os mesmos trechos, com os vizinhos e os sobrepostos unidos. */
export function joinSpans(spans: Span[]): Span[] {
  const joined: Span[] = []
  for (const span of [...spans].sort(byStart)) {
    const last = joined.at(-1)
    if (last && span.after <= last.through) last.through = Math.max(last.through, span.through)
    else joined.push({ ...span })
  }
  return joined
}

type Check = (value: unknown) => boolean
const isText: Check = (value) => typeof value === 'string'
const isDay: Check = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
const isRealDay: Check = (value) => typeof value === 'string' && isCalendarDay(value)
const isCents: Check = Number.isSafeInteger
const FIELDS: { [T in Fact['type']]: Record<Exclude<keyof Extract<Fact, { type: T }>, 'type'>, Check> } = {
  AccountImported: {
    accountId: isText,
    connectionId: isText,
    institution: isText,
    name: isText,
    kind: (value) => value === 'bank' || value === 'credit',
    currency: isText,
  },
  BalanceRecorded: { accountId: isText, day: isDay, cents: isCents },
  AccountDetailRecorded: { accountId: isText, day: isDay, detail: isAccountDetail },
  TransactionImported: {
    transactionId: isText,
    accountId: isText,
    day: isDay,
    cents: isCents,
    currency: isText,
    description: isText,
    pending: (value) => typeof value === 'boolean',
  },
  TransactionRemoved: { transactionId: isText, accountId: isText },
  CardBillRecorded: {
    accountId: isText,
    month: isMonth,
    dueDay: isRealDay,
    closeDay: (value) => value === null || isRealDay(value),
    cents: isCents,
    paid: isCents,
  },
  TransactionBillRecorded: { transactionId: isText, accountId: isText, month: isMonth },
  TransactionOperationRecorded: {
    transactionId: isText,
    accountId: isText,
    operation: (value) => value === null || isText(value),
    counterparty: (value) => value === null || isText(value),
  },
  CardBillDaysSet: { accountId: isText, closeDay: isMonthDay, dueDay: isMonthDay },
  InvestmentsRecorded: { connectionId: isText, institution: isText, day: isRealDay, investments: isInvestmentList },
  BankNamed: { connectionId: isText, name: (value) => value === null || isText(value) },
  AccountNamed: { accountId: isText, name: (value) => value === null || isText(value) },
  TagCreated: { tagId: isText, name: isText },
  TagColorSet: { tagId: isText, color: isText },
  BudgetPlanSet: { month: isMonth, shares: isShares, base: isBase },
  TagBudgetSet: { tagId: isText, budgetId: isText, month: isMonth },
  TransactionBudgetSet: {
    transactionId: isText,
    accountId: isText,
    budgetId: (value) => value === null || isText(value),
  },
  MonthCountSet: { transactionId: isText, accountId: isText, counts: (value) => typeof value === 'boolean' },
  CountedAmountSet: {
    transactionId: isText,
    accountId: isText,
    cents: (value) => value === null || isCents(value),
  },
  TransactionNoteSet: {
    transactionId: isText,
    accountId: isText,
    note: (value) => value === null || isText(value),
  },
  TransactionRenamed: {
    transactionId: isText,
    accountId: isText,
    name: (value) => value === null || isText(value),
  },
  ReferenceMonthSet: {
    transactionId: isText,
    accountId: isText,
    month: (value) => value === null || isMonth(value),
  },
  ManualTransactionRecorded: {
    transactionId: isText,
    accountId: isText,
    day: isRealDay,
    cents: isCents,
    currency: isText,
    description: isText,
  },
  ManualTransactionDeleted: { transactionId: isText, accountId: isText },
  TransactionsMerged: { transactionId: isText, accountId: isText, manualId: isText },
  TwinDismissed: { transactionId: isText, accountId: isText, otherId: isText },
  TransactionRelinked: { transactionId: isText, accountId: isText, previousId: isText },
  TransactionLossAccepted: { transactionId: isText, accountId: isText },
  CarryStartSet: { month: isMonth },
  IgnoredNameSet: { accountId: isText, description: isText, ignored: (value) => typeof value === 'boolean' },
  NameHidden: { accountId: isText, description: isText },
  TransactionHidden: { transactionId: isText, accountId: isText },
  RecurrenceSet: { description: isText, recurring: (value) => typeof value === 'boolean' },
  TransactionSplit: { transactionId: isText, accountId: isText, parts: isSplit },
  TagSet: { transactionId: isText, accountId: isText, tagId: (value) => value === null || isText(value) },
}

export function isEvent(value: unknown, device: string, { after, through }: Span): value is LedgerEvent {
  const event = (value ?? {}) as Record<string, unknown>
  const clock = event.clock as number
  if (!Number.isSafeInteger(clock) || clock <= after || clock > through) return false
  if (event.version !== 1 || event.device !== device || event.id !== `${device}:${clock}`) return false
  const type = event.type as Fact['type']
  return Object.hasOwn(FIELDS, type) && Object.entries(FIELDS[type]).every(([field, check]) => check(event[field]))
}

/** O arquivo que vai ao Drive. Depois de enviado ele nunca muda, então precisa passar em `parseEventFile`. */
export const writeEventFile = ({ device, span, events }: EventFile) => ({
  name: eventFileName(device, span),
  content: JSON.stringify({ format: 'open-financial', version: 1, device, ...span, events }),
})

type RawEvent = Record<string, unknown> | null
/** O que há no texto, ainda sem conferir cada evento. Ausente se não é um arquivo do app. */
export function readContent(content: string) {
  try {
    const file = JSON.parse(content) as (Record<string, unknown> & { events: RawEvent[] }) | null
    return file?.format === 'open-financial' && Array.isArray(file.events) ? file : undefined
  } catch {
    return
  }
}
/** Um tipo que este app não conhece só pode ter vindo de um app mais novo. */
export const isFromNewerApp = (file: { version?: unknown; events: RawEvent[] }) =>
  Number(file.version) > 1 ||
  file.events.some(
    (event) => Number(event?.version) > 1 || (typeof event?.type === 'string' && !Object.hasOwn(FIELDS, event.type)),
  )

/** Confere o arquivo inteiro antes de aceitar qualquer evento: ele pode ter sido alterado fora do app. */
export function parseEventFile(name: string, content: string): EventFile | { problem: string } {
  const invalid = { problem: `O arquivo ${name} do Drive está inválido e foi ignorado.` }
  const expected = parseEventFileName(name)
  const file = readContent(content)
  if (!expected || !file) return invalid
  const { device, span } = expected
  if (isFromNewerApp(file))
    return { problem: `O arquivo ${name} do Drive veio de uma versão mais nova do app. Atualize este aparelho.` }
  const { version, after, through } = file
  const events: unknown[] = file.events
  if (version !== 1 || file.device !== device || after !== span.after || through !== span.through) return invalid
  const isValid = (event: unknown): event is LedgerEvent => isEvent(event, device, span)
  return events.every(isValid) ? { device, span, events } : invalid
}
