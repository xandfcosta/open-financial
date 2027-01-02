import type { AccountDetail } from './account-detail.ts'
import { applyToBudgets, type Budgets, NO_BUDGETS } from './budgets.ts'
import { applyToBills, type BankBill, type BillDays } from './card-bills.ts'
import { applyToBankNames, type BankNames } from './chosen-names.ts'
import { type AccountDetails, byClock, type Fact, type LedgerEvent, type TransactionDetails } from './events.ts'
import { applyToIgnoredNames, type IgnoredNames } from './ignored-names.ts'
import { applyToInvestments, type Investments } from './investments.ts'
import type { Operation } from './operation.ts'
import type { OwnMovement } from './own-movements.ts'
import { applyToRecurring, type RecurringChoices } from './recurring.ts'
import type { SplitPart } from './split.ts'
import type { CreatedTag } from './tags.ts'

export type Account = AccountDetails & {
  /** O que o dono deu. O do banco continua em `name`. Leia por `withChosenNames`. */
  chosenName?: string
  balance?: { day: string; cents: number }
  /** Ausente se o banco nunca informou nada além do nome e do saldo. */
  detail?: AccountDetail & { day: string }
  /** As faturas fechadas que o banco informou, da mais antiga para a mais nova. */
  bills?: BankBill[]
  /** O que o dono cadastrou. Só vale se o banco não disser. */
  billDays?: BillDays
  /** Os nomes que o dono mandou esconder, nunca contar no mês, ou contar. Leia por `choiceForName`. */
  ignoredNames?: IgnoredNames
}
type FromBank = TransactionDetails & Operation
/** O que o app calcula de uma transação a cada leitura e nunca grava. */
type Marks = {
  /** AAAA-MM em que fecha a fatura da compra no cartão. */
  closingMonth?: string
  /** Dinheiro que só mudou de lugar. */
  ownMovement?: OwnMovement
  /** Na lista do mês do dia dela, o outro mês em que conta. Calculado em `listedIn`. */
  movedTo?: string
  /** A que parece ser esta mesma: uma é do dono e a outra, do banco. */
  twin?: Transaction
}
/** Gravada ou marcada, tanto faz: só para o que não depende das marcas. Somar ou listar pede `Transaction`. */
export type AnyTransaction = FromBank &
  Marks & {
    removed: boolean
    /** A fatura em que o banco a pôs, pelo mês do vencimento. */
    billMonth?: string
    /** O que o dono deu. O do banco continua em `description`. */
    name?: string
    /** O que o dono anotou sobre ela. */
    note?: string
    /** Quanto dela conta no mês, se não for o valor todo. Leia por `countedCents`. */
    partialCents?: number
    /** O mês em que conta, se o dono escolheu um. Leia por `monthOf`. */
    referenceMonth?: string
    tagId?: string
    /** Quanto dela vai para outras tags. Leia por `partsOf`: ele ignora a divisão que não cabe mais no valor. */
    split?: SplitPart[]
    /** O orçamento que o dono escolheu só para ela. Sem ele, vale o da tag. */
    budgetId?: string
    /** Fora das contas do mês. */
    excluded?: boolean
    /** Só com `excluded`: fora da lista e dos orçamentos, mas pesa no que sobra. Leia por `carriedCents`. */
    hidden?: boolean
    /** O dono a criou. O banco nunca a altera nem remove. */
    manual?: true
    /** A do dono que esta, do banco, substituiu. */
    mergedWith?: string
    /** A que o banco apagou e mandou de novo como esta, com outro ID. */
    previousId?: string
    /** O banco a apagou, e o dono disse que ela não voltou. */
    lossAccepted?: true
    /** As do banco que o dono disse serem outra compra. */
    notSameAs?: string[]
  }
/** Como está no banco local. `excluded` é só a escolha do dono: verdadeiro tira, falso manda contar, ausente é sem escolha. */
export type StoredTransaction = AnyTransaction & { [Mark in keyof Marks]?: never }
/** Com as marcas de `markTransactions`. `excluded` já diz se ela conta, tenha sido o dono ou o app quem decidiu. */
export type Transaction = AnyTransaction & { excluded: boolean }

function applyToAccount(current: Account | undefined, fact: Fact): Account | undefined {
  if (fact.type === 'AccountImported') {
    const { accountId, connectionId, institution, name, kind, currency } = fact
    return { ...current, accountId, connectionId, institution, name, kind, currency }
  }
  if (fact.type === 'BalanceRecorded' && current && (!current.balance || fact.day >= current.balance.day)) {
    return { ...current, balance: { day: fact.day, cents: fact.cents } }
  }
  if (fact.type === 'AccountDetailRecorded' && current && (!current.detail || fact.day >= current.detail.day))
    return { ...current, detail: { ...fact.detail, day: fact.day } }
  if (fact.type === 'CardBillRecorded' && current) return { ...current, bills: applyToBills(current.bills, fact) }
  if (fact.type === 'AccountNamed' && current) return { ...current, chosenName: fact.name ?? undefined }
  if ((fact.type === 'IgnoredNameSet' || fact.type === 'NameHidden') && current)
    return { ...current, ignoredNames: applyToIgnoredNames(current.ignoredNames, fact) }
  if (fact.type === 'CardBillDaysSet' && current)
    return { ...current, billDays: { closeDay: fact.closeDay, dueDay: fact.dueDay } }
  return current
}

function applyToTransaction(current: StoredTransaction | undefined, fact: Fact): StoredTransaction | undefined {
  if (fact.type === 'TransactionImported') {
    const { transactionId, accountId, day, cents, currency, description, pending } = fact
    return { ...current, transactionId, accountId, day, cents, currency, description, pending, removed: false }
  }
  if (fact.type === 'ManualTransactionRecorded') {
    const { transactionId, accountId, day, cents, currency, description } = fact
    const entry = { transactionId, accountId, day, cents, currency, description, pending: false }
    return { ...current, ...entry, manual: true, removed: current?.removed ?? false }
  }
  if (fact.type === 'ManualTransactionDeleted' && current) return { ...current, removed: true }
  if (fact.type === 'TransactionsMerged' && current) return { ...current, mergedWith: fact.manualId }
  if (fact.type === 'TransactionRelinked' && current) return { ...current, previousId: fact.previousId }
  if (fact.type === 'TransactionLossAccepted' && current) return { ...current, lossAccepted: true }
  if (fact.type === 'TwinDismissed' && current)
    return { ...current, notSameAs: [...new Set([...(current.notSameAs ?? []), fact.otherId])] }
  if (fact.type === 'TransactionRemoved' && current) return { ...current, removed: true }
  if (fact.type === 'TransactionBillRecorded' && current) return { ...current, billMonth: fact.month }
  if (fact.type === 'TransactionOperationRecorded' && current)
    return { ...current, operation: fact.operation ?? undefined, counterparty: fact.counterparty ?? undefined }
  if (fact.type === 'TransactionRenamed' && current) return { ...current, name: fact.name ?? undefined }
  if (fact.type === 'CountedAmountSet' && current) return { ...current, partialCents: fact.cents ?? undefined }
  if (fact.type === 'TransactionNoteSet' && current) return { ...current, note: fact.note ?? undefined }
  if (fact.type === 'ReferenceMonthSet' && current) return { ...current, referenceMonth: fact.month ?? undefined }
  if (fact.type === 'MonthCountSet' && current) return { ...current, excluded: !fact.counts, hidden: false }
  if (fact.type === 'TransactionHidden' && current) return { ...current, excluded: true, hidden: true }
  if (fact.type === 'TransactionBudgetSet' && current) return { ...current, budgetId: fact.budgetId ?? undefined }
  if (fact.type === 'TagSet' && current) return { ...current, tagId: fact.tagId ?? undefined }
  if (fact.type === 'TransactionSplit' && current)
    return { ...current, split: fact.parts.length ? fact.parts : undefined }
  return current
}

/** Só as tags que o dono criou. */
function applyToTags(current: CreatedTag[], fact: Fact): CreatedTag[] {
  if (fact.type === 'TagColorSet')
    return current.map((tag) => (tag.tagId === fact.tagId ? { ...tag, color: fact.color } : tag))
  if (fact.type !== 'TagCreated' || current.some((tag) => tag.tagId === fact.tagId)) return current
  return [...current, { tagId: fact.tagId, name: fact.name }]
}

/** Tudo o que se sabe a partir dos eventos. */
export type Projection = {
  accounts: Map<string, Account>
  transactions: Map<string, StoredTransaction>
  /** Só as que o dono criou. */
  tags: CreatedTag[]
  bankNames: BankNames
  budgets: Budgets
  recurring: RecurringChoices
  investments: Investments
}
export const NO_PROJECTION: Projection = {
  accounts: new Map(),
  transactions: new Map(),
  tags: [],
  bankNames: {},
  budgets: NO_BUDGETS,
  recurring: {},
  investments: {},
}

/**
 * O que se passa a saber depois dos fatos, na ordem em que vêm. É o único lugar que diz o que um fato muda: gravar,
 * receber e refazer do zero passam por aqui. `current` precisa ter toda transação que os fatos citam.
 */
export function applyFacts(current: Projection, facts: Iterable<Fact>): Projection {
  const accounts = new Map(current.accounts)
  const transactions = new Map(current.transactions)
  let { tags, bankNames, budgets, recurring, investments } = current
  for (const fact of facts) {
    if ('transactionId' in fact) {
      const transaction = applyToTransaction(transactions.get(fact.transactionId), fact)
      if (transaction) transactions.set(fact.transactionId, transaction)
    } else if ('accountId' in fact) {
      const account = applyToAccount(accounts.get(fact.accountId), fact)
      if (account) accounts.set(fact.accountId, account)
    } else {
      tags = applyToTags(tags, fact)
      bankNames = applyToBankNames(bankNames, fact)
      budgets = applyToBudgets(budgets, fact)
      recurring = applyToRecurring(recurring, fact)
      investments = applyToInvestments(investments, fact)
    }
  }
  return { accounts, transactions, tags, bankNames, budgets, recurring, investments }
}

/** Refaz o estado do zero. A ordem de chegada e a repetição de eventos não importam. */
export function project(events: Iterable<LedgerEvent>): Projection {
  const unique = new Map<string, LedgerEvent>()
  for (const event of events) unique.set(event.id, event)
  return applyFacts(NO_PROJECTION, [...unique.values()].sort(byClock))
}
