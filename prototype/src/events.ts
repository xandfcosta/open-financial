export type Event = {
  id: string
  device: string
  clock: number
  version: 1
} & (
  | { type: 'TransactionImported'; transactionId: string; day: string; cents: number; description: string }
  | { type: 'CategorySet'; transactionId: string; category: string }
  | { type: 'NoteSet'; transactionId: string; note: string }
)

export type Transaction = { id: string; day: string; cents: number; description: string; category?: string; note?: string }

// Compara por código, e não por idioma: a ordem precisa ser igual em todo aparelho.
function compareText(a: string, b: string) {
  if (a === b) return 0
  return a < b ? -1 : 1
}
export const byClock = (a: Event, b: Event) => a.clock - b.clock || compareText(a.device, b.device) || compareText(a.id, b.id)

export function project(events: Iterable<Event>): Map<string, Transaction> {
  const unique = new Map<string, Event>()
  for (const event of events) unique.set(event.id, event)
  const state = new Map<string, Transaction>()
  const entry = (id: string) => {
    let transaction = state.get(id)
    if (!transaction) state.set(id, (transaction = { id, day: '', cents: 0, description: '' }))
    return transaction
  }
  for (const event of [...unique.values()].sort(byClock)) {
    const transaction = entry(event.transactionId)
    if (event.type === 'TransactionImported') Object.assign(transaction, { day: event.day, cents: event.cents, description: event.description })
    else if (event.type === 'CategorySet') transaction.category = event.category
    else transaction.note = event.note
  }
  return state
}

/** Dados inventados: a cada quatro transações, uma ganha categoria. */
export function fakeEvents(count: number): Event[] {
  const events: Event[] = []
  for (let i = 0; events.length < count; i++) {
    const base = { device: i % 2 ? 'phone' : 'desktop', version: 1 as const, transactionId: 't' + i }
    const day = new Date(Date.UTC(2020, 0, 1 + (i % 2000))).toISOString().slice(0, 10)
    events.push({ ...base, id: 'import-' + i, clock: events.length, type: 'TransactionImported', day, cents: -(100 + (i % 50000)), description: 'Compra inventada ' + (i % 300) })
    if (i % 4 === 0 && events.length < count)
      events.push({ ...base, id: 'category-' + i, clock: events.length, type: 'CategorySet', category: 'categoria-' + (i % 12) })
  }
  return events
}
