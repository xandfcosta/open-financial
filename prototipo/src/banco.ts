import { type DBSchema, openDB } from 'idb'
import type { Evento } from './eventos.ts'

interface Esquema extends DBSchema {
  chaves: { key: string; value: unknown }
  eventos: { key: string; value: Evento }
}

const abrir = () =>
  openDB<Esquema>('prototipo', 1, {
    upgrade(db) {
      db.createObjectStore('chaves')
      db.createObjectStore('eventos', { keyPath: 'id' })
    },
  })
let conexao: ReturnType<typeof abrir> | undefined
export const banco = () => (conexao ??= abrir())

export const ler = async <T>(chave: string) => (await (await banco()).get('chaves', chave)) as T | undefined
export const gravar = async (chave: string, valor: unknown) => void (await (await banco()).put('chaves', valor, chave))
export const apagar = async (chave: string) => void (await (await banco()).delete('chaves', chave))

export async function somar(chave: string) {
  const tx = (await banco()).transaction('chaves', 'readwrite')
  const total = (((await tx.store.get(chave)) as number | undefined) ?? 0) + 1
  await tx.store.put(total, chave)
  await tx.done
  return total
}

export async function semear(eventos: Evento[]) {
  const tx = (await banco()).transaction('eventos', 'readwrite')
  await tx.store.clear()
  for (const e of eventos) tx.store.put(e)
  await tx.done
}
export const todosEventos = async () => (await banco()).getAll('eventos')
