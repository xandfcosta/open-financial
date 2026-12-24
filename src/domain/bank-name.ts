import type { Fact } from './events.ts'
import type { Account } from './projection.ts'

/** O nome que o dono deu a cada conexão, pelo ID dela. */
export type BankNames = Record<string, string>
export const BANK_NAME_LIMIT = 40

export function applyToBankNames(current: BankNames, fact: Fact): BankNames {
  if (fact.type !== 'BankNamed') return current
  const { [fact.connectionId]: _previous, ...others } = current
  return fact.name === null ? others : { ...others, [fact.connectionId]: fact.name }
}

/** Vazio quando nada muda. Um nome em branco, ou igual a `automatic`, volta ao que veio do banco. */
export function nameBank(
  names: BankNames,
  { connectionId, automatic, typed }: { connectionId: string; automatic: string | undefined; typed: string },
): Fact[] {
  const clean = typed.trim().replace(/\s+/g, ' ').slice(0, BANK_NAME_LIMIT)
  const name = clean && clean !== automatic ? clean : null
  if ((names[connectionId] ?? null) === name) return []
  return [{ type: 'BankNamed', connectionId, name }]
}

/** As contas com o nome de banco que o dono vê. */
export const withBankNames = (accounts: Account[], names: BankNames) =>
  accounts.map((account) => ({ ...account, institution: names[account.connectionId] ?? account.institution }))
