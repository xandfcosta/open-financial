import { apagar, gravar, ler } from './banco.ts'

const ITERACOES = 600_000
const PRAZO_MS = 15 * 60_000
type Sessao = { chave: CryptoKey; ate: number }
export type Cifrado = { iv: Uint8Array<ArrayBuffer>; dados: ArrayBuffer }

async function derivar(senha: string, sal: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: ITERACOES }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export async function cifrar(chave: CryptoKey, texto: string): Promise<Cifrado> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const compacto = new Blob([texto]).stream().pipeThrough(new CompressionStream('gzip'))
  return { iv, dados: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, await new Response(compacto).arrayBuffer()) }
}

export async function decifrar(chave: CryptoKey, c: Cifrado) {
  const compacto = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: c.iv }, chave, c.dados)
  return new Response(new Blob([compacto]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
}

/** Cria o cofre no primeiro uso; depois, só abre com a mesma senha. */
export async function destrancar(senha: string) {
  let sal = await ler<Uint8Array<ArrayBuffer>>('cofre.sal')
  const prova = await ler<Cifrado>('cofre.prova')
  if (!sal || !prova) {
    sal = crypto.getRandomValues(new Uint8Array(16))
    const chave = await derivar(senha, sal)
    await gravar('cofre.sal', sal)
    await gravar('cofre.prova', await cifrar(chave, 'ok'))
    await gravar('cofre.sessao', { chave, ate: Date.now() + PRAZO_MS } satisfies Sessao)
    return true
  }
  const chave = await derivar(senha, sal)
  try {
    await decifrar(chave, prova)
  } catch {
    return false
  }
  await gravar('cofre.sessao', { chave, ate: Date.now() + PRAZO_MS } satisfies Sessao)
  return true
}

export async function chaveAberta() {
  const s = await ler<Sessao>('cofre.sessao')
  if (!s) return
  if (s.ate > Date.now()) return s.chave
  await trancar()
}
export const trancar = () => apagar('cofre.sessao')
