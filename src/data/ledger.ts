import { joinSpans, type Span } from '../domain/event-file.ts'
import type { LedgerEvent } from '../domain/events.ts'
import type { DriveReport, DriveReports, Ledger, SyncReport, SyncReports } from '../domain/ports.ts'
import { applyToAccount, applyToTransaction, project, type Transaction } from '../domain/projection.ts'
import { database, readValue, writeValue } from './db.ts'

// O que já chegou dos outros. Os números de um aparelho saltam quando ele recebe eventos, então
// um salto entre eventos guardados não diz se falta algo: só o trecho do arquivo diz.
const RECEIVED = 'drive.received'
type ReceivedSpans = Record<string, Span[]>

/** Os números dos eventos que o aparelho criou, em ordem. Lê só as chaves, que são leves. */
async function clocksOf(device: string) {
  // O ponto e vírgula vem logo depois dos dois-pontos: o intervalo pega só as chaves do aparelho.
  const keys = await (await database()).getAllKeys('events', IDBKeyRange.bound(device + ':', device + ';'))
  // A chave é texto e ordenaria 10 antes de 9.
  return keys.map((key) => Number(key.slice(device.length + 1))).sort((a, b) => a - b)
}

export const ledger: Ledger = {
  async record(accountId, decide) {
    // Só o IndexedDB pode ser esperado aqui dentro: qualquer outra espera encerra a transação.
    const tx = (await database()).transaction(['values', 'events', 'accounts', 'transactions'], 'readwrite')
    const values = tx.objectStore('values')
    const events = tx.objectStore('events')
    const accounts = tx.objectStore('accounts')
    const transactions = tx.objectStore('transactions')
    let account = await accounts.get(accountId)
    const known = new Map((await transactions.index('byAccount').getAll(accountId)).map((t) => [t.transactionId, t]))
    const device = ((await values.get('device.id')) as string | undefined) ?? crypto.randomUUID()
    let clock = ((await values.get('clock')) as number | undefined) ?? 0

    const facts = decide({ account, transactions: [...known.values()] })
    const changed = new Map<string, Transaction>()
    for (const fact of facts) {
      clock++
      events.add({ ...fact, id: `${device}:${clock}`, device, clock, version: 1 } satisfies LedgerEvent)
      if (fact.type === 'AccountImported' || fact.type === 'BalanceRecorded') {
        account = applyToAccount(account, fact)
        continue
      }
      const transaction = applyToTransaction(changed.get(fact.transactionId) ?? known.get(fact.transactionId), fact)
      if (transaction) changed.set(fact.transactionId, transaction)
    }
    if (facts.length) {
      if (account) accounts.put(account)
      for (const transaction of changed.values()) transactions.put(transaction)
      values.put(device, 'device.id')
      values.put(clock, 'clock')
    }
    await tx.done
    return facts.length
  },

  accounts: async () => (await database()).getAll('accounts'),

  async recentTransactions(limit) {
    const recent: Transaction[] = []
    let cursor = await (await database()).transaction('transactions').store.index('byDay').openCursor(null, 'prev')
    while (cursor && recent.length < limit) {
      if (!cursor.value.removed) recent.push(cursor.value)
      cursor = await cursor.continue()
    }
    return recent
  },

  async monthTransactions(month, accountId) {
    const range = IDBKeyRange.bound([month + '-01'], [month + '-32'])
    const found = await (await database()).getAllFromIndex('transactions', 'byDay', range)
    return found.filter((t) => !t.removed && (!accountId || t.accountId === accountId)).reverse()
  },

  events: async () => (await database()).getAll('events'),

  async heldSpans() {
    const held = new Map(Object.entries((await readValue<ReceivedSpans>(RECEIVED)) ?? {}))
    const device = await readValue<string>('device.id')
    const through = device && (await clocksOf(device)).at(-1)
    if (device && through) held.set(device, [{ after: 0, through }])
    return held
  },

  async eventsOf(device, { after, through }, limit) {
    const wanted = (await clocksOf(device)).filter((clock) => clock > after && clock <= through).slice(0, limit)
    const { store } = (await database()).transaction('events')
    const found = await Promise.all(wanted.map((clock) => store.get(device + ':' + clock)))
    return found.filter((event) => event !== undefined)
  },

  async receive(files) {
    // Como em `record`, só o IndexedDB pode ser esperado aqui dentro.
    const tx = (await database()).transaction(['values', 'events', 'accounts', 'transactions'], 'readwrite')
    const values = tx.objectStore('values')
    const events = tx.objectStore('events')
    const history = new Map((await events.getAll()).map((event) => [event.id, event]))
    const received = ((await values.get(RECEIVED)) as ReceivedSpans | undefined) ?? {}
    let clock = ((await values.get('clock')) as number | undefined) ?? 0

    const fresh: LedgerEvent[] = []
    for (const { device, span, events: incoming } of files) {
      received[device] = joinSpans([...(received[device] ?? []), span])
      for (const event of incoming) {
        if (history.has(event.id)) continue
        history.set(event.id, event)
        fresh.push(event)
        events.add(event)
        // O próximo evento daqui vem depois de tudo o que este aparelho já viu.
        clock = Math.max(clock, event.clock)
      }
    }
    if (fresh.length) {
      // Um evento recebido pode ser anterior aos daqui, então não basta aplicá-lo por cima.
      const { accounts, transactions } = project(history.values())
      for (const id of new Set(fresh.map((event) => event.accountId))) {
        const account = accounts.get(id)
        if (account) tx.objectStore('accounts').put(account)
      }
      for (const id of new Set(fresh.flatMap((event) => ('transactionId' in event ? [event.transactionId] : [])))) {
        const transaction = transactions.get(id)
        if (transaction) tx.objectStore('transactions').put(transaction)
      }
      values.put(clock, 'clock')
    }
    values.put(received, RECEIVED)
    await tx.done
  },
}

export const syncReports: SyncReports = {
  last: () => readValue<SyncReport>('sync.last'),
  save: (report) => writeValue('sync.last', report),
}

export const driveReports: DriveReports = {
  last: () => readValue<DriveReport>('drive.last'),
  save: (report) => writeValue('drive.last', report),
}
