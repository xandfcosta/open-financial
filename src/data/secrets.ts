import type { Secrets } from '../domain/ports.ts'
import { database, deleteValue, readValue, writeValue } from './db.ts'

type Encrypted = { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer }

/** A chave nasce no primeiro uso e nunca sai: o navegador a usa, mas não a mostra. */
async function encryptionKey() {
  const saved = await readValue<CryptoKey>('secrets.key')
  if (saved) return saved
  const created = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  // Outra aba pode ter criado a sua enquanto esta era gerada: vale a que já estiver gravada.
  const tx = (await database()).transaction('values', 'readwrite')
  const winner = ((await tx.store.get('secrets.key')) as CryptoKey | undefined) ?? created
  await tx.store.put(winner, 'secrets.key')
  await tx.done
  return winner
}

const slot = (name: string) => 'secrets.' + name

export const secrets: Secrets = {
  has: async (name) => (await readValue(slot(name))) !== undefined,
  async read(name) {
    const secret = await readValue<Encrypted>(slot(name))
    if (!secret) return
    return new TextDecoder().decode(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: secret.iv }, await encryptionKey(), secret.data),
    )
  },
  async save(name, text) {
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const data = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      await encryptionKey(),
      new TextEncoder().encode(text),
    )
    await writeValue(slot(name), { iv, data } satisfies Encrypted)
  },
  forget: (name) => deleteValue(slot(name)),
}
