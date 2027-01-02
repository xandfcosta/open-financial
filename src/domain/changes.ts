import { byClock, type Fact, type LedgerEvent } from './events.ts'

/**
 * O que só o dono faz. O resto vem dos bancos e volta sozinho na próxima leitura, ou o app faz junto com uma mudança dele.
 * Tem todos os tipos: o que faltasse iria ao Drive sem o dono ver que estava na fila.
 */
const IS_OWNERS = {
  AccountImported: false,
  BalanceRecorded: false,
  AccountDetailRecorded: false,
  TransactionImported: false,
  TransactionRemoved: false,
  CardBillRecorded: false,
  TransactionBillRecorded: false,
  TransactionOperationRecorded: false,
  InvestmentsRecorded: false,
  TransactionRelinked: false,
  // A cor nasce junto com a tag.
  TagColorSet: false,
  TagCreated: true,
  TagSet: true,
  TransactionSplit: true,
  MonthCountSet: true,
  BankNamed: true,
  AccountNamed: true,
  BudgetPlanSet: true,
  CarryStartSet: true,
  TagBudgetSet: true,
  TransactionBudgetSet: true,
  CardBillDaysSet: true,
  RecurrenceSet: true,
  IgnoredNameSet: true,
  NameHidden: true,
  TransactionHidden: true,
  TransactionRenamed: true,
  CountedAmountSet: true,
  TransactionNoteSet: true,
  ReferenceMonthSet: true,
  ManualTransactionRecorded: true,
  ManualTransactionDeleted: true,
  TransactionsMerged: true,
  TwinDismissed: true,
  TransactionLossAccepted: true,
} as const satisfies Record<Fact['type'], boolean>
type OwnerType = { [Type in Fact['type']]: (typeof IS_OWNERS)[Type] extends true ? Type : never }[Fact['type']]
export type OwnerChange = Extract<LedgerEvent, { type: OwnerType }>

const isOwnerChange = (event: LedgerEvent): event is OwnerChange => IS_OWNERS[event.type]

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
    // O primeiro orçamento nasce junto com a tag, então não aparece como outra mudança.
    if (event.type === 'TagBudgetSet' && created.has(event.tagId)) continue
    latest.set(questionOf(event) + subjectOf(event), event)
  }
  return [...latest.values()].sort(byClock).reverse()
}
