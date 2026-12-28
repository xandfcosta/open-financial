import { isAccountDetail } from './account-detail.ts'
import { isBase, isShares } from './budgets.ts'
import { isMonthDay } from './card-bills.ts'
import { isDay as isCalendarDay, isMonth } from './day.ts'
import type { Fact, LedgerEvent } from './events.ts'
import { isInvestmentList } from './investments.ts'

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
  TagSet: { transactionId: isText, accountId: isText, tagId: (value) => value === null || isText(value) },
}

function isEvent(value: unknown, device: string, { after, through }: Span): value is LedgerEvent {
  const event = (value ?? {}) as Record<string, unknown>
  const clock = event.clock as number
  if (!Number.isSafeInteger(clock) || clock <= after || clock > through) return false
  if (event.device !== device || event.id !== `${device}:${clock}`) return false
  const type = event.type as Fact['type']
  return Object.hasOwn(FIELDS, type) && Object.entries(FIELDS[type]).every(([field, check]) => check(event[field]))
}

/** O arquivo que vai ao Drive. Depois de enviado ele nunca muda, então precisa passar em `parseEventFile`. */
export const writeEventFile = ({ device, span, events }: EventFile) => ({
  name: eventFileName(device, span),
  content: JSON.stringify({ format: 'open-financial', version: 1, device, ...span, events }),
})

/** Confere o arquivo inteiro antes de aceitar qualquer evento: ele pode ter sido alterado fora do app. */
export function parseEventFile(name: string, content: string): EventFile | { problem: string } {
  const invalid = { problem: `O arquivo ${name} do Drive está inválido e foi ignorado.` }
  const expected = parseEventFileName(name)
  if (!expected) return invalid
  const { device, span } = expected
  let file: Record<string, unknown> | null
  try {
    file = JSON.parse(content)
  } catch {
    return invalid
  }
  if (file?.format !== 'open-financial' || !Array.isArray(file.events)) return invalid
  const isNewer = (part: Record<string, unknown>) =>
    Number(part?.version) > 1 || (typeof part?.type === 'string' && !Object.hasOwn(FIELDS, part.type))
  if ([file, ...file.events].some(isNewer))
    return { problem: `O arquivo ${name} do Drive veio de uma versão mais nova do app. Atualize este aparelho.` }
  const { version, after, through, events } = file
  if (version !== 1 || file.device !== device || after !== span.after || through !== span.through) return invalid
  if (!events.every((event) => event?.version === 1 && isEvent(event, device, span))) return invalid
  return { device, span, events }
}
