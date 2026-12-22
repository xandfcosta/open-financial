import { deleteValue, readValue, writeValue } from './db.ts'

const ITERATIONS = 600_000
const SESSION_MS = 15 * 60_000
type Session = { key: CryptoKey; expiresAt: number }
export type Encrypted = { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer }

export async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export async function encrypt(key: CryptoKey, text: string): Promise<Encrypted> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const compressed = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))
  return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await new Response(compressed).arrayBuffer()) }
}

export async function decrypt(key: CryptoKey, { iv, data }: Encrypted) {
  const compressed = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data)
  return new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
}

// Arquivo que sai do aparelho: marca, sal, iv e dados. O sal vai junto porque cada
// aparelho sorteia o seu, e sem ele a mesma senha geraria outra chave.
const FILE_MARK = new TextEncoder().encode('OFE1')
const SALT_END = FILE_MARK.length + 16
const IV_END = SALT_END + 12

export function sealFile(salt: Uint8Array<ArrayBuffer>, { iv, data }: Encrypted) {
  const file = new Uint8Array(IV_END + data.byteLength)
  file.set(FILE_MARK)
  file.set(salt, FILE_MARK.length)
  file.set(iv, SALT_END)
  file.set(new Uint8Array(data), IV_END)
  return file
}

export async function openSealedFile(password: string, file: Uint8Array<ArrayBuffer>) {
  if (file.length <= IV_END || !FILE_MARK.every((byte, i) => file[i] === byte)) throw new Error('Arquivo de formato desconhecido')
  const key = await deriveKey(password, file.slice(FILE_MARK.length, SALT_END))
  return decrypt(key, { iv: file.slice(SALT_END, IV_END), data: file.slice(IV_END).buffer })
}
export const vaultSalt = () => readValue<Uint8Array<ArrayBuffer>>('vault.salt')

const startSession = (key: CryptoKey) => writeValue('vault.session', { key, expiresAt: Date.now() + SESSION_MS } satisfies Session)

/** Cria o cofre no primeiro uso; depois, só abre com a mesma senha. */
export async function unlock(password: string) {
  const savedSalt = await readValue<Uint8Array<ArrayBuffer>>('vault.salt')
  const proof = await readValue<Encrypted>('vault.proof')
  if (!savedSalt || !proof) {
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const key = await deriveKey(password, salt)
    await writeValue('vault.salt', salt)
    await writeValue('vault.proof', await encrypt(key, 'ok'))
    await startSession(key)
    return true
  }
  const key = await deriveKey(password, savedSalt)
  try {
    await decrypt(key, proof)
  } catch {
    return false
  }
  await startSession(key)
  return true
}

export async function sessionKey() {
  const session = await readValue<Session>('vault.session')
  if (!session) return
  if (session.expiresAt > Date.now()) return session.key
  await lock()
}
export const lock = () => deleteValue('vault.session')
