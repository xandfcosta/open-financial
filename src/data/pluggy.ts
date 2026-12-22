import { dayOf } from '../domain/day.ts'
import type { TransactionDetails } from '../domain/events.ts'
import type { Bank, BankCredential, Secrets } from '../domain/ports.ts'
import type { AccountSnapshot } from '../domain/reconcile.ts'

// A API key vale duas horas; dez minutos de folga evitam que ela vença no meio.
const API_KEY_MS = 110 * 60_000

export class PluggyError extends Error {
  status: number
  constructor(status: number, step: string, code?: string) {
    super(`o Pluggy respondeu ${status} em ${step}${code ? ` (${code})` : ''}`)
    this.status = status
  }
}

export type PluggyAccount = {
  id: string
  type: 'BANK' | 'CREDIT'
  name: string
  marketingName?: string | null
  balance: number
  currencyCode: string
  updatedAt: string
}
export type PluggyTransaction = {
  id: string
  providerId?: string | null
  description: string
  currencyCode: string
  amount: number
  amountInAccountCurrency?: number | null
  date: string
  type?: 'DEBIT' | 'CREDIT'
  status?: 'POSTED' | 'PENDING'
}
type PluggyItem = { status: string; lastUpdatedAt?: string | null; connector?: { name?: string } }

const toCents = (amount: number) => Math.round(amount * 100)

/** Entrou é positivo, saiu é negativo. Sem `type`, vale o sinal, que no cartão vem invertido. */
function signedCents(amount: number, transaction: PluggyTransaction, account: PluggyAccount) {
  if (transaction.type) return toCents(Math.abs(amount)) * (transaction.type === 'CREDIT' ? 1 : -1)
  return toCents(account.type === 'CREDIT' ? -amount : amount)
}

export function toTransactions(account: PluggyAccount, transactions: PluggyTransaction[]): TransactionDetails[] {
  const uses = new Map<string, number>()
  for (const { providerId } of transactions) if (providerId) uses.set(providerId, (uses.get(providerId) ?? 0) + 1)
  return transactions.map((transaction) => {
    const { providerId } = transaction
    // Um providerId repetido juntaria duas transações numa só e sumiria com dinheiro.
    const sourceId = providerId && uses.get(providerId) === 1 ? providerId : transaction.id
    const converted = transaction.amountInAccountCurrency
    return {
      transactionId: `${account.id}:${sourceId}`,
      accountId: account.id,
      day: dayOf(transaction.date),
      // Zero negativo seria uma diferença falsa na próxima comparação.
      cents: signedCents(converted ?? transaction.amount, transaction, account) || 0,
      currency: converted == null ? transaction.currencyCode : account.currencyCode,
      description: transaction.description,
      pending: transaction.status === 'PENDING',
    }
  })
}

const API_KEY_SECRET = 'pluggy.apiKey'

export function createPluggy({ apiUrl, secrets }: { apiUrl: string; secrets: Secrets }): Bank {
  async function request<T>(step: string, path: string, init: RequestInit): Promise<T> {
    const response = await fetch(apiUrl + path, { ...init, signal: AbortSignal.timeout(30_000) }).catch(() => {
      throw new Error('não foi possível falar com o Pluggy; confira a internet')
    })
    if (response.ok) return response.json()
    if (response.status === 429) throw new Error('o Pluggy pediu uma pausa; tente de novo em alguns minutos')
    const body = await response.json().catch(() => null)
    throw new PluggyError(response.status, step, body?.codeDescription)
  }

  async function apiKey({ clientId, clientSecret }: BankCredential) {
    const saved = JSON.parse((await secrets.read(API_KEY_SECRET)) ?? 'null') as {
      clientId: string
      key: string
      expiresAt: number
    } | null
    if (saved?.clientId === clientId && saved.expiresAt > Date.now()) return saved.key
    const expiresAt = Date.now() + API_KEY_MS
    const { apiKey: key } = await request<{ apiKey: string }>('autenticação', '/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId, clientSecret }),
    })
    await secrets.save(API_KEY_SECRET, JSON.stringify({ clientId, key, expiresAt }))
    return key
  }

  async function get<T>(credential: BankCredential, step: string, path: string): Promise<T> {
    const send = async (key: string) => request<T>(step, path, { headers: { 'X-API-KEY': key } })
    const key = await apiKey(credential)
    try {
      return await send(key)
    } catch (error) {
      if (!(error instanceof PluggyError) || (error.status !== 401 && error.status !== 403)) throw error
      // A chave guardada pode ter sido revogada antes do prazo.
      await secrets.forget(API_KEY_SECRET)
      return send(await apiKey(credential))
    }
  }

  async function allTransactions(credential: BankCredential, accountId: string) {
    const found: PluggyTransaction[] = []
    let after: string | null = null
    do {
      const query = new URLSearchParams({ accountId })
      if (after) query.set('after', after)
      const page: { next: string | null; results: PluggyTransaction[] } = await get(
        credential,
        'transações',
        '/v2/transactions?' + query,
      )
      found.push(...page.results)
      const nextAfter: string | null = page.next === null ? null : new URL(page.next, apiUrl).searchParams.get('after')
      // Parar em silêncio aqui faria o app achar que transações sumiram do banco.
      if (page.next !== null && (!nextAfter || nextAfter === after))
        throw new Error('o Pluggy devolveu um cursor inválido')
      after = nextAfter
    } while (after)
    return found
  }

  return {
    forgetSession: () => secrets.forget(API_KEY_SECRET),

    async open(credential, connectionId) {
      const itemId = encodeURIComponent(connectionId)
      const item = await get<PluggyItem>(credential, 'conexão', '/items/' + itemId)
      const institution = item.connector?.name ?? 'Banco'
      const healthy = item.status === 'UPDATED'
      async function* accounts(): AsyncGenerator<AccountSnapshot> {
        const { results } = await get<{ results: PluggyAccount[] }>(credential, 'contas', '/accounts?itemId=' + itemId)
        for (const account of results) {
          const kind = account.type === 'CREDIT' ? 'credit' : 'bank'
          yield {
            account: {
              accountId: account.id,
              connectionId,
              institution,
              name: account.marketingName || account.name,
              kind,
              currency: account.currencyCode,
            },
            // No cartão o saldo é o que se deve, então entra negativo.
            balance: {
              day: dayOf(item.lastUpdatedAt ?? account.updatedAt),
              cents: toCents(kind === 'credit' ? -account.balance : account.balance) || 0,
            },
            transactions: toTransactions(account, await allTransactions(credential, account.id)),
            complete: healthy,
          }
        }
      }
      return { institution, healthy, accounts: accounts() }
    },
  }
}
