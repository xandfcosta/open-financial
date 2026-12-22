import type { LedgerEvent } from '../domain/events.ts'
import type { Ledger, SyncReport, SyncReports } from '../domain/ports.ts'
import { applyToAccount, applyToTransaction, type Transaction } from '../domain/projection.ts'
import { database, readValue, writeValue } from './db.ts'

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
}

export const syncReports: SyncReports = {
  last: () => readValue<SyncReport>('sync.last'),
  save: (report) => writeValue('sync.last', report),
}
