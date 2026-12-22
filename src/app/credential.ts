import type { BankCredential, Secrets } from '../domain/ports.ts'

const SECRET = 'pluggy.credential'

export const hasCredential = (secrets: Secrets) => secrets.has(SECRET)
export const saveCredential = (secrets: Secrets, credential: BankCredential) =>
  secrets.save(SECRET, JSON.stringify(credential))
export const forgetCredential = (secrets: Secrets) => secrets.forget(SECRET)
export async function readCredential(secrets: Secrets) {
  const text = await secrets.read(SECRET)
  return text === undefined ? undefined : (JSON.parse(text) as BankCredential)
}

export const isComplete = ({ clientId, clientSecret, itemIds }: BankCredential) =>
  Boolean(clientId && clientSecret && itemIds.length)
export const parseItemIds = (text: string) => [...new Set(text.split(/[\s,]+/).filter(Boolean))]
