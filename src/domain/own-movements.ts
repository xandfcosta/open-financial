import { daysApart } from './day.ts'
import type { Account, AnyTransaction } from './projection.ts'

/**
 * Dinheiro que só mudou de lugar entre contas do dono. `bill` é o pagamento da fatura, cujas compras
 * já contam uma a uma. `other` é a outra ponta; ausente quando só o texto do cartão diz que é pagamento.
 */
export type OwnMovement = { kind: 'transfer' | 'bill'; other?: { accountId: string; day: string } }

/** Um valor pode sair na sexta e só entrar na segunda. */
const MAX_DAYS_APART = 3

type Pair = { out: AnyTransaction; in: AnyTransaction; days: number }
const pairKey = ({ out, in: received }: Pair) => out.transactionId + ' ' + received.transactionId
// A ordem não pode depender de como as transações chegaram: todo aparelho forma os mesmos pares.
function byCloseness(a: Pair, b: Pair) {
  if (a.days !== b.days) return a.days - b.days
  return pairKey(a) < pairKey(b) ? -1 : 1
}

function possiblePairs(transactions: AnyTransaction[], isCard: (transaction: AnyTransaction) => boolean): Pair[] {
  const received = new Map<string, AnyTransaction[]>()
  const amountKey = ({ cents, currency }: AnyTransaction) => currency + Math.abs(cents)
  for (const transaction of transactions) {
    if (transaction.cents <= 0) continue
    const same = received.get(amountKey(transaction))
    if (same) same.push(transaction)
    else received.set(amountKey(transaction), [transaction])
  }
  return transactions
    .filter((transaction) => transaction.cents < 0 && !isCard(transaction))
    .flatMap((out) =>
      (received.get(amountKey(out)) ?? [])
        .filter((other) => other.accountId !== out.accountId)
        .map((other) => ({ out, in: other, days: daysApart(out.day, other.day) })),
    )
    .filter(({ days }) => days <= MAX_DAYS_APART)
    .sort(byCloseness)
}

/**
 * Cada transação entra num par só. Ganha o par mais próximo, a menos que trocar o parceiro de um dê par a mais uma: o
 * dinheiro que vai da conta A à C passando pela B tem quatro pontas iguais, e juntar A com C deixaria a B contando.
 */
function choosePairs(pairs: Pair[]): Pair[] {
  const byOut = new Map<string, Pair[]>()
  const chosen = new Map<string, Pair>()
  const paired = new Set<string>()
  for (const pair of pairs) {
    const [out, received] = [pair.out.transactionId, pair.in.transactionId]
    byOut.set(out, [...(byOut.get(out) ?? []), pair])
    if (paired.has(out) || chosen.has(received)) continue
    chosen.set(received, pair)
    paired.add(out)
  }
  function place(out: string, tried: Set<string>): boolean {
    for (const pair of byOut.get(out) ?? []) {
      const received = pair.in.transactionId
      if (tried.has(received)) continue
      tried.add(received)
      const current = chosen.get(received)
      if (current && !place(current.out.transactionId, tried)) continue
      chosen.set(received, pair)
      return true
    }
    return false
  }
  for (const out of byOut.keys()) if (!paired.has(out)) place(out, new Set())
  return [...chosen.values()]
}

const endOf = ({ accountId, day }: AnyTransaction) => ({ accountId, day })

const isPaymentText = (text: string) => /\b(pagamento|pagto|pgto)\b/i.test(text) && !/estorno|devolu/i.test(text)

/** Pode ser meta, investimento ou o dinheiro de uma conta a pagar: só o dono sabe. */
const isInvestmentText = (text: string) => /\b(aplica[cç][aã]o|aplic|resgate|resg)\b/i.test(text)

/**
 * Marca o que é só dinheiro mudando de lugar e o deixa fora do mês, menos quando o dono já decidiu.
 * Precisa de todas as transações: com só um mês, a outra ponta poderia faltar.
 */
export function markOwnMovements(transactions: AnyTransaction[], accounts: Account[]): AnyTransaction[] {
  const cards = new Set(accounts.filter(({ kind }) => kind === 'credit').map(({ accountId }) => accountId))
  const isCard = ({ accountId }: AnyTransaction) => cards.has(accountId)
  // A que o dono mandou contar ou esconder não é transferência, então a outra ponta também não tem par nela.
  // A criada à mão nunca forma par: o dono a fez para contar, e a do banco pode estar a caminho.
  const candidates = transactions.filter(
    ({ excluded, hidden, description, manual }) =>
      excluded !== false && !hidden && !manual && !isInvestmentText(description),
  )
  const movements = new Map<string, OwnMovement>()
  for (const { out, in: received } of choosePairs(possiblePairs(candidates, isCard))) {
    const kind = isCard(received) ? 'bill' : 'transfer'
    movements.set(out.transactionId, { kind, other: endOf(received) })
    movements.set(received.transactionId, { kind, other: endOf(out) })
  }
  for (const transaction of candidates) {
    const { transactionId, cents, description } = transaction
    if (cents > 0 && isCard(transaction) && !movements.has(transactionId) && isPaymentText(description))
      movements.set(transactionId, { kind: 'bill' })
  }
  return transactions.map((transaction) => {
    const ownMovement = movements.get(transaction.transactionId)
    return ownMovement ? { ...transaction, ownMovement, excluded: true } : transaction
  })
}
