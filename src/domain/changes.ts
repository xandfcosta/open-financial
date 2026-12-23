import { byClock, type Fact, type LedgerEvent } from './events.ts'

/** O que só o dono faz. O resto vem dos bancos e volta sozinho na próxima leitura. */
export type OwnerChange = Extract<LedgerEvent, { type: 'TagCreated' | 'TagSet' | 'MonthCountSet' }>

// A cor nasce junto com a tag, então não aparece como outra mudança.
const OWNER_TYPES: Fact['type'][] = ['TagCreated', 'TagSet', 'MonthCountSet']
const isOwnerChange = (event: LedgerEvent): event is OwnerChange => OWNER_TYPES.includes(event.type)

/** As mudanças do dono, da mais nova para a mais antiga. Da mesma escolha, só a última: é a que vale. */
export function ownerChanges(events: LedgerEvent[]): OwnerChange[] {
  const latest = new Map<string, OwnerChange>()
  for (const event of events.filter(isOwnerChange).sort(byClock)) {
    latest.set(event.type + ('transactionId' in event ? event.transactionId : event.tagId), event)
  }
  return [...latest.values()].sort(byClock).reverse()
}
