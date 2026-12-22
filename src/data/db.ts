import { type DBSchema, openDB } from 'idb'
import type { LedgerEvent } from '../domain/events.ts'
import type { Account, Transaction } from '../domain/projection.ts'

interface Schema extends DBSchema {
  values: { key: string; value: unknown }
  events: { key: string; value: LedgerEvent }
  accounts: { key: string; value: Account }
  transactions: { key: string; value: Transaction; indexes: { byAccount: string; byDay: [string, string] } }
}

const open = () =>
  openDB<Schema>('open-financial', 1, {
    upgrade(db) {
      db.createObjectStore('values')
      db.createObjectStore('events', { keyPath: 'id' })
      db.createObjectStore('accounts', { keyPath: 'accountId' })
      const transactions = db.createObjectStore('transactions', { keyPath: 'transactionId' })
      transactions.createIndex('byAccount', 'accountId')
      transactions.createIndex('byDay', ['day', 'transactionId'])
    },
  })
let connection: ReturnType<typeof open> | undefined
export const database = () => (connection ??= open())

export const readValue = async <T>(key: string) => (await (await database()).get('values', key)) as T | undefined
export const writeValue = async (key: string, value: unknown) =>
  void (await (await database()).put('values', value, key))
export const deleteValue = async (key: string) => void (await (await database()).delete('values', key))
