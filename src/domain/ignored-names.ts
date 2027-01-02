import type { Fact } from './events.ts'
import { type MonthChoice, setMonthChoice } from './month-count.ts'
import { hasDocument, isInvestmentOperation, isVagueOperation } from './operation.ts'
import type { Account, AnyTransaction, StoredTransaction, Transaction } from './projection.ts'
import { comparable, nameKey } from './text.ts'

/**
 * O que o dono disse de cada nome, numa conta: verdadeiro nunca conta no mês, `hidden` só esconde, falso conta, e ausente
 * deixa o app sugerir.
 */
export type IgnoredNames = Record<string, boolean | 'hidden'>

export function applyToIgnoredNames(current: IgnoredNames | undefined, fact: Fact): IgnoredNames | undefined {
  if (fact.type === 'NameHidden') return { ...current, [nameKey(fact.description)]: 'hidden' }
  if (fact.type !== 'IgnoredNameSet') return current
  return { ...current, [nameKey(fact.description)]: fact.ignored }
}

/** A criada à mão fica fora da regra: o dono a fez para contar. */
export function choiceForName(
  account: Account | undefined,
  { description, manual }: AnyTransaction,
): MonthChoice | undefined {
  if (manual) return 'count'
  const said = account?.ignoredNames?.[nameKey(description)]
  if (said === undefined) return
  if (said === 'hidden') return 'hide'
  return said ? 'ignore' : 'count'
}

const nameFact = (accountId: string, description: string, choice: MonthChoice): Fact =>
  choice === 'hide'
    ? { type: 'NameHidden', accountId, description }
    : { type: 'IgnoredNameSet', accountId, description, ignored: choice === 'ignore' }

const accountOf = (accounts: Account[], transaction: AnyTransaction) =>
  accounts.find(({ accountId }) => accountId === transaction.accountId)

/**
 * Vale para todas as da conta com o nome desta. A própria sai junto, mesmo que o dono já tivesse escolhido outra coisa só
 * para ela: foi nela que ele pediu. Vazio quando a escolha já era essa ou a transação foi criada à mão.
 */
export function setNameChoice(
  accounts: Account[],
  transaction: StoredTransaction | undefined,
  choice: MonthChoice,
): Fact[] {
  if (!transaction || transaction.manual) return []
  const { accountId, description, excluded } = transaction
  const account = accountOf(accounts, transaction)
  if (!account || choiceForName(account, transaction) === choice) return []
  const hasOwnChoice = excluded !== undefined
  return [
    nameFact(accountId, description, choice),
    ...(hasOwnChoice && choice !== 'count' ? setMonthChoice(transaction, choice) : []),
  ]
}

/**
 * Tira do mês o que o dono mandou esconder ou nunca contar. A escolha feita numa transação vale mais que a do nome dela.
 * Daqui em diante `excluded` está decidido em todas.
 */
export function markIgnoredNames(transactions: AnyTransaction[], accounts: Account[]): Transaction[] {
  const byId = new Map(accounts.map((account) => [account.accountId, account]))
  return transactions.map((transaction) => {
    const { excluded } = transaction
    if (excluded !== undefined) return { ...transaction, excluded }
    const choice = choiceForName(byId.get(transaction.accountId), transaction) ?? 'count'
    return choice === 'count'
      ? { ...transaction, excluded: false }
      : { ...transaction, excluded: true, hidden: choice === 'hide' }
  })
}

/** Quantas da conta têm o nome desta, com ela. */
export const countSimilar = (transactions: AnyTransaction[], { accountId, description }: AnyTransaction) =>
  transactions.filter(
    (other) => other.accountId === accountId && !other.manual && nameKey(other.description) === nameKey(description),
  ).length

/**
 * O banco aplica sozinho o dinheiro parado e o resgata quando há uma compra. Cada um chama isso de um jeito. O
 * rendimento é renda de verdade e não entra.
 *
 * O tipo da operação não basta: o dono que aplica e resgata à mão tem o mesmo. Ele só completa o texto. Se já diz que é
 * investimento, basta o texto falar em automático. Se diz que é outra coisa, como um Pix, o texto engana.
 *
 * Com CPF ou CNPJ na descrição, é pagamento a alguém, diga o tipo o que disser.
 */
function isAutomatic(transaction: AnyTransaction) {
  if (hasDocument(transaction.description)) return false
  const text = comparable(transaction.description)
  if (/\b(rend(imentos?)?|remuneracao)\b/.test(text)) return false
  const isInvestment = isInvestmentOperation(transaction)
  if (!isInvestment && !isVagueOperation(transaction)) return false
  if (isInvestment && /\b(aut(om(atic[ao])?)?|remunerad[ao]|facil)\b/.test(text)) return true
  return /\bconta remunerada\b|\b(aplicacao|aplic|resgate|resg)\b.*\baut(om(atic[ao])?)?\b|\b(rende|invest) facil\b/.test(
    text,
  )
}

/** O que parece aplicação automática numa conta e o dono ainda não disse se conta. */
export type IgnoreSuggestion = { accountId: string; descriptions: string[]; count: number }
/** Uma pergunta por conta, com todos os nomes dela. É só sugestão: enquanto o dono não responde, tudo conta. */
export function suggestIgnored(transactions: Transaction[], accounts: Account[]): IgnoreSuggestion[] {
  return accounts.flatMap((account) => {
    const { accountId } = account
    const found = transactions.filter(
      (transaction) =>
        transaction.accountId === accountId &&
        !transaction.excluded &&
        choiceForName(account, transaction) === undefined &&
        isAutomatic(transaction),
    )
    if (!found.length) return []
    const names = new Map(found.map(({ description }) => [nameKey(description), description]))
    return [{ accountId, descriptions: [...names.values()].sort(), count: found.length }]
  })
}

/** Responde de uma vez por todos os nomes sugeridos na conta. */
export const answerSuggestion = ({ accountId, descriptions }: IgnoreSuggestion, choice: MonthChoice): Fact[] =>
  descriptions.map((description) => nameFact(accountId, description, choice))
