import { type DBSchema, openDB } from 'idb'
import type { Event } from './events.ts'

interface Schema extends DBSchema {
  values: { key: string; value: unknown }
  events: { key: string; value: Event }
}

const open = () =>
  openDB<Schema>('prototype', 1, {
    upgrade(db) {
      db.createObjectStore('values')
      db.createObjectStore('events', { keyPath: 'id' })
    },
  })
let connection: ReturnType<typeof open> | undefined
export const database = () => (connection ??= open())

export const readValue = async <T>(key: string) => (await (await database()).get('values', key)) as T | undefined
export const writeValue = async (key: string, value: unknown) => void (await (await database()).put('values', value, key))
export const deleteValue = async (key: string) => void (await (await database()).delete('values', key))

export async function increment(key: string) {
  const tx = (await database()).transaction('values', 'readwrite')
  const total = (((await tx.store.get(key)) as number | undefined) ?? 0) + 1
  await tx.store.put(total, key)
  await tx.done
  return total
}

export async function replaceEvents(events: Event[]) {
  const tx = (await database()).transaction('events', 'readwrite')
  await tx.store.clear()
  for (const event of events) tx.store.put(event)
  await tx.done
}
export const allEvents = async () => (await database()).getAll('events')
