import type { BankCredential, Secrets } from '../domain/ports.ts'

const SECRET = 'pluggy.credential'

export const saveCredential = (secrets: Secrets, credential: BankCredential) =>
  secrets.save(SECRET, JSON.stringify(credential))
export const forgetCredential = (secrets: Secrets) => secrets.forget(SECRET)
export async function readCredential(secrets: Secrets) {
  const text = await secrets.read(SECRET)
  return text === undefined ? undefined : (JSON.parse(text) as BankCredential)
}

/** Há algum banco para ler? Uma chave sem conexões ainda não basta. */
export const hasBanks = async (secrets: Secrets) => Boolean((await readCredential(secrets))?.itemIds.length)

export const isComplete = ({ clientId, clientSecret, itemIds }: BankCredential) =>
  Boolean(clientId && clientSecret && itemIds.length)
export const parseItemIds = (text: string) => [...new Set(text.split(/[\s,]+/).filter(Boolean))]
