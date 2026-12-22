const API = 'https://api.pluggy.ai'
export type Credential = { clientId: string; clientSecret: string; itemId: string }

export class PluggyError extends Error {
  status: number
  constructor(status: number, step: string, code?: string) {
    super(`O Pluggy respondeu ${status} em ${step}${code ? ` (${code})` : ''}`)
    this.status = status
  }
}

async function request<T>(step: string, path: string, init: RequestInit): Promise<T> {
  const response = await fetch(API + path, { ...init, signal: AbortSignal.timeout(30_000) })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new PluggyError(response.status, step, body?.codeDescription)
  }
  return response.json()
}

type Transaction = { id: string; date: string; providerId?: string | null }

/** Percorre o cursor: `next` traz o endereço da próxima página, ou null no fim. */
export async function* transactionPages(accountId: string, headers: Record<string, string>) {
  let after: string | null = null
  do {
    const query = new URLSearchParams({ accountId })
    if (after) query.set('after', after)
    const page: { next: string | null; results: Transaction[] } = await request('transações', '/v2/transactions?' + query, { headers })
    yield page.results
    const nextAfter: string | null = page.next === null ? null : new URL(page.next, API).searchParams.get('after')
    // Parar em silêncio aqui deixaria o histórico incompleto sem ninguém saber.
    if (page.next !== null && (!nextAfter || nextAfter === after)) throw new Error('O Pluggy devolveu um cursor inválido')
    after = nextAfter
  } while (after)
}

/** Só conta o que veio: o protótipo não guarda nem mostra dado bancário. */
export async function* sync(credential: Credential) {
  const { apiKey } = await request<{ apiKey: string }>('autenticação', '/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId: credential.clientId, clientSecret: credential.clientSecret }),
  })
  const headers = { 'X-API-KEY': apiKey }
  const itemId = encodeURIComponent(credential.itemId)
  const item = await request<{ lastUpdatedAt?: string; status?: string }>('conexão', '/items/' + itemId, { headers })
  yield `Conexão ${item.status}; atualizada pelo Pluggy em ${item.lastUpdatedAt ?? 'data não informada'}`
  const accounts = await request<{ results: { id: string; type: string }[] }>('contas', '/accounts?itemId=' + itemId, { headers })
  yield `${accounts.results.length} conta(s)`
  for (const [i, account] of accounts.results.entries()) {
    const startedAt = performance.now()
    const ids = new Set<string>()
    const times = new Map<string, number>()
    let pageCount = 0
    let withProviderId = 0
    for await (const page of transactionPages(account.id, headers)) {
      pageCount++
      for (const transaction of page) {
        ids.add(transaction.id)
        if (transaction.providerId) withProviderId++
        const time = transaction.date.slice(11, 16) || 'sem hora'
        times.set(time, (times.get(time) ?? 0) + 1)
      }
    }
    const commonTimes = [...times].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([time, count]) => `${time} (${count})`)
    yield `Conta ${i + 1} (${account.type}): ${ids.size} transações em ${pageCount} página(s), ${withProviderId} com providerId, ${Math.round(performance.now() - startedAt)} ms; horários UTC mais comuns: ${commonTimes.join(', ') || 'nenhum'}`
  }
}
