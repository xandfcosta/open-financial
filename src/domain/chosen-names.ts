import type { Fact } from './events.ts'
import type { Account } from './projection.ts'

/** O nome que o dono deu a cada conexão, pelo ID dela. */
export type BankNames = Record<string, string>
export const NAME_LIMIT = 40

export function applyToBankNames(current: BankNames, fact: Fact): BankNames {
  if (fact.type !== 'BankNamed') return current
  const { [fact.connectionId]: _previous, ...others } = current
  return fact.name === null ? others : { ...others, [fact.connectionId]: fact.name }
}

const cleaned = (name: string) => name.trim().replace(/\s+/g, ' ').slice(0, NAME_LIMIT)

/** O nome digitado, ou nulo para o que veio do banco: vale para o campo em branco e para o igual a `automatic`. */
function chosen(typed: string, automatic = '') {
  // O campo já vem com o nome do banco, que pode ter espaços sobrando ou passar do limite.
  const name = cleaned(typed)
  return name && name !== cleaned(automatic) ? name : null
}

/** Vazio quando nada muda. */
export function nameBank(
  names: BankNames,
  { connectionId, automatic, typed }: { connectionId: string; automatic: string | undefined; typed: string },
): Fact[] {
  const name = chosen(typed, automatic)
  if ((names[connectionId] ?? null) === name) return []
  return [{ type: 'BankNamed', connectionId, name }]
}

/** Como `nameBank`, para uma conta ou um cartão. */
export function nameAccount({ accountId, name: automatic, chosenName }: Account, typed: string): Fact[] {
  const name = chosen(typed, automatic)
  return (chosenName ?? null) === name ? [] : [{ type: 'AccountNamed', accountId, name }]
}

/** As contas com os nomes que o dono vê: o do banco e o de cada uma. */
export const withChosenNames = (accounts: Account[], names: BankNames) =>
  accounts.map((account) => ({
    ...account,
    institution: names[account.connectionId] ?? account.institution,
    name: account.chosenName ?? account.name,
  }))
