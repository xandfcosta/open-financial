export type AccountDetails = {
  accountId: string
  connectionId: string
  institution: string
  name: string
  kind: 'bank' | 'credit'
  currency: string
}
export type TransactionDetails = {
  transactionId: string
  accountId: string
  day: string
  /** Positivo quando o dinheiro entra, negativo quando sai, na conta e no cartão. */
  cents: number
  currency: string
  description: string
  pending: boolean
}

/** O que aconteceu, ainda sem lugar no histórico. */
export type Fact =
  | ({ type: 'AccountImported' } & AccountDetails)
  | { type: 'BalanceRecorded'; accountId: string; day: string; cents: number }
  | ({ type: 'TransactionImported' } & TransactionDetails)
  | { type: 'TransactionRemoved'; transactionId: string; accountId: string }
  /** O nome que o dono deu a uma conexão. Nulo volta ao que veio do banco. */
  | { type: 'BankNamed'; connectionId: string; name: string | null }
  | { type: 'TagCreated'; tagId: string; name: string }
  /** `tagId` nulo tira a tag. */
  | { type: 'TagSet'; transactionId: string; accountId: string; tagId: string | null }
  | { type: 'TagColorSet'; tagId: string; color: string }
  /** `counts` falso deixa a transação fora das contas do mês. Ela continua no histórico. */
  | { type: 'MonthCountSet'; transactionId: string; accountId: string; counts: boolean }

export type LedgerEvent = Fact & { id: string; device: string; clock: number; version: 1 }

// Compara por código, e não por idioma: a ordem precisa ser igual em todo aparelho.
function compareText(a: string, b: string) {
  if (a === b) return 0
  return a < b ? -1 : 1
}
export const byClock = (a: LedgerEvent, b: LedgerEvent) =>
  a.clock - b.clock || compareText(a.device, b.device) || compareText(a.id, b.id)
