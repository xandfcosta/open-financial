import { byClock, type Fact, type LedgerEvent } from './events.ts'

const OWNER_TYPES = [
  'TagCreated',
  'TagSet',
  'TransactionSplit',
  'MonthCountSet',
  'BankNamed',
  'AccountNamed',
  'BudgetPlanSet',
  'CarryStartSet',
  'TagBudgetSet',
  'TransactionBudgetSet',
  'CardBillDaysSet',
  'RecurrenceSet',
  'IgnoredNameSet',
  'NameHidden',
  'TransactionHidden',
  'TransactionRenamed',
  'CountedAmountSet',
  'TransactionNoteSet',
  'ReferenceMonthSet',
  'ManualTransactionRecorded',
  'ManualTransactionDeleted',
  'TransactionsMerged',
  'TwinDismissed',
  'TransactionLossAccepted',
] as const satisfies Fact['type'][]
/** O que só o dono faz. O resto vem dos bancos e volta sozinho na próxima leitura. */
export type OwnerChange = Extract<LedgerEvent, { type: (typeof OWNER_TYPES)[number] }>

const isOwnerChange = (event: LedgerEvent): event is OwnerChange => OWNER_TYPES.some((type) => type === event.type)

function subjectOf(event: OwnerChange) {
  if (event.type === 'BankNamed') return event.connectionId
  if (event.type === 'BudgetPlanSet') return event.month
  // É uma escolha só: a última substitui as outras.
  if (event.type === 'CarryStartSet') return ''
  if (event.type === 'CardBillDaysSet' || event.type === 'AccountNamed') return event.accountId
  if (event.type === 'RecurrenceSet') return event.description
  if (event.type === 'IgnoredNameSet' || event.type === 'NameHidden') return event.accountId + ' ' + event.description
  return 'transactionId' in event ? event.transactionId : event.tagId
}

/** Esconder e deixar de contar são respostas à mesma pergunta: a última substitui a outra. */
function questionOf({ type }: OwnerChange) {
  if (type === 'TransactionHidden') return 'MonthCountSet'
  return type === 'NameHidden' ? 'IgnoredNameSet' : type
}

/** As mudanças do dono, da mais nova para a mais antiga. Da mesma escolha, só a última: é a que vale. */
export function ownerChanges(events: LedgerEvent[]): OwnerChange[] {
  const created = new Set(events.map((event) => event.type === 'TagCreated' && event.tagId))
  const latest = new Map<string, OwnerChange>()
  for (const event of events.filter(isOwnerChange).sort(byClock)) {
    // A cor e o orçamento nascem junto com a tag, então não aparecem como outra mudança.
    if (event.type === 'TagBudgetSet' && created.has(event.tagId)) continue
    latest.set(questionOf(event) + subjectOf(event), event)
  }
  return [...latest.values()].sort(byClock).reverse()
}
