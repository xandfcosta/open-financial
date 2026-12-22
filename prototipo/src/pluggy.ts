const API = 'https://api.pluggy.ai'
export type Credencial = { clientId: string; clientSecret: string; itemId: string }

export class ErroPluggy extends Error {
  status: number
  constructor(status: number, etapa: string, codigo?: string) {
    super(`O Pluggy respondeu ${status} em ${etapa}${codigo ? ` (${codigo})` : ''}`)
    this.status = status
  }
}

async function pedir<T>(etapa: string, caminho: string, init: RequestInit): Promise<T> {
  const r = await fetch(API + caminho, { ...init, signal: AbortSignal.timeout(30_000) })
  if (!r.ok) {
    const corpo = await r.json().catch(() => null)
    throw new ErroPluggy(r.status, etapa, corpo?.codeDescription)
  }
  return r.json()
}

type Transacao = { id: string; date: string; providerId?: string | null }

/** Percorre o cursor: `next` traz o endereço da próxima página, ou null no fim. */
export async function* transacoes(contaId: string, headers: Record<string, string>) {
  let depois: string | null = null
  do {
    const busca = new URLSearchParams({ accountId: contaId })
    if (depois) busca.set('after', depois)
    const r: { next: string | null; results: Transacao[] } = await pedir('transações', '/v2/transactions?' + busca, { headers })
    yield r.results
    const seguinte: string | null = r.next === null ? null : new URL(r.next, API).searchParams.get('after')
    // Parar em silêncio aqui deixaria o histórico incompleto sem ninguém saber.
    if (r.next !== null && (!seguinte || seguinte === depois)) throw new Error('O Pluggy devolveu um cursor inválido')
    depois = seguinte
  } while (depois)
}

/** Só conta o que veio: o protótipo não guarda nem mostra dado bancário. */
export async function* sincronizar(c: Credencial) {
  const { apiKey } = await pedir<{ apiKey: string }>('autenticação', '/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId: c.clientId, clientSecret: c.clientSecret }),
  })
  const headers = { 'X-API-KEY': apiKey }
  const item = await pedir<{ lastUpdatedAt?: string; status?: string }>('conexão', '/items/' + encodeURIComponent(c.itemId), { headers })
  yield `Conexão ${item.status}; atualizada pelo Pluggy em ${item.lastUpdatedAt ?? 'data não informada'}`
  const contas = await pedir<{ results: { id: string; type: string }[] }>('contas', '/accounts?itemId=' + encodeURIComponent(c.itemId), { headers })
  yield `${contas.results.length} conta(s)`
  for (const [i, conta] of contas.results.entries()) {
    const inicio = performance.now()
    const ids = new Set<string>()
    const horarios = new Map<string, number>()
    let paginas = 0
    let comProviderId = 0
    for await (const pagina of transacoes(conta.id, headers)) {
      paginas++
      for (const t of pagina) {
        ids.add(t.id)
        if (t.providerId) comProviderId++
        const hora = t.date.slice(11, 16) || 'sem hora'
        horarios.set(hora, (horarios.get(hora) ?? 0) + 1)
      }
    }
    const comuns = [...horarios].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([h, n]) => `${h} (${n})`)
    yield `Conta ${i + 1} (${conta.type}): ${ids.size} transações em ${paginas} página(s), ${comProviderId} com providerId, ${Math.round(performance.now() - inicio)} ms; horários UTC mais comuns: ${comuns.join(', ') || 'nenhum'}`
  }
}
