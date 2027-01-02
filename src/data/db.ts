import { type DBSchema, deleteDB, type IDBPDatabase, type IDBPTransaction, openDB, type StoreNames } from 'idb'
import type { LedgerEvent } from '../domain/events.ts'
import type { Account, StoredTransaction } from '../domain/projection.ts'

interface Schema extends DBSchema {
  values: { key: string; value: unknown }
  events: { key: string; value: LedgerEvent }
  accounts: { key: string; value: Account }
  transactions: { key: string; value: StoredTransaction; indexes: { byAccount: string; byDay: [string, string] } }
}

const NAME = 'open-financial'

type FormatStep = (db: IDBPDatabase<Schema>, tx: IDBPTransaction<Schema, StoreNames<Schema>[], 'versionchange'>) => void

/**
 * O caminho até o formato atual. Passo publicado não muda: formato novo é um passo a mais, no fim.
 * Cada aparelho dá só os que lhe faltam, sobre os dados que já tem.
 */
const FORMAT_STEPS: FormatStep[] = [
  (db) => {
    db.createObjectStore('values')
    db.createObjectStore('events', { keyPath: 'id' })
    db.createObjectStore('accounts', { keyPath: 'accountId' })
    const transactions = db.createObjectStore('transactions', { keyPath: 'transactionId' })
    transactions.createIndex('byAccount', 'accountId')
    transactions.createIndex('byDay', ['day', 'transactionId'])
  },
]

const openCurrent = () =>
  openDB<Schema>(NAME, FORMAT_STEPS.length, {
    upgrade(db, stepsDone, _, tx) {
      for (const step of FORMAT_STEPS.slice(stepsDone)) step(db, tx)
    },
    // O dono pode apagar o banco pelo navegador com o app vivo: solta a conexão, e a próxima leitura abre outra.
    blocking(_current, _blocked, event) {
      connection = undefined
      ;(event.target as IDBDatabase).close()
    },
    terminated() {
      connection = undefined
    },
  })

async function open() {
  const db = await openCurrent()
  if (db.objectStoreNames.length) return db
  // Alguém de fora recriou o banco sem tabelas, como faz o painel do Firefox. Não há o que perder: recomeça.
  db.close()
  await deleteDB(NAME)
  return openCurrent()
}

let connection: ReturnType<typeof open> | undefined
export const database = () =>
  (connection ??= open().catch((error) => {
    // Sem isto, uma abertura que falhou uma vez falharia até o service worker morrer.
    connection = undefined
    throw error
  }))

export const readValue = async <T>(key: string) => (await (await database()).get('values', key)) as T | undefined
export const writeValue = async (key: string, value: unknown) =>
  void (await (await database()).put('values', value, key))
export const deleteValue = async (key: string) => void (await (await database()).delete('values', key))

/** Esvazia tudo numa transação só, inclusive a identidade do aparelho, para nenhum número de evento se repetir. */
export async function eraseDatabase() {
  const stores = ['values', 'events', 'accounts', 'transactions'] as const
  const tx = (await database()).transaction(stores, 'readwrite')
  await Promise.all([...stores.map((name) => tx.objectStore(name).clear()), tx.done])
}
