import type { AccountDetail } from './account-detail.ts'
import type { Shares } from './budgets.ts'
import type { BankBill, BillDays } from './card-bills.ts'
import type { BankInvestments } from './investments.ts'
import type { SplitPart } from './split.ts'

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
  /** Tudo o que o banco informou da conta naquele dia. Substitui o que se sabia. */
  | { type: 'AccountDetailRecorded'; accountId: string; day: string; detail: AccountDetail }
  | ({ type: 'TransactionImported' } & TransactionDetails)
  | { type: 'TransactionRemoved'; transactionId: string; accountId: string }
  /** Uma fatura fechada, como o banco a informa. Outra do mesmo mês a substitui. */
  | ({ type: 'CardBillRecorded'; accountId: string } & BankBill)
  /** A fatura que o banco deu à transação, pelo mês em que vence. */
  | { type: 'TransactionBillRecorded'; transactionId: string; accountId: string; month: string }
  /** O tipo da operação e quem está na outra ponta. Nulo é o que o banco não disse. */
  | {
      type: 'TransactionOperationRecorded'
      transactionId: string
      accountId: string
      operation: string | null
      counterparty: string | null
    }
  /** Os dias que o dono cadastrou, para o banco que não os informa. */
  | ({ type: 'CardBillDaysSet'; accountId: string } & BillDays)
  /** Todas as aplicações que o banco mostrou naquele dia. Substitui as que se conheciam da conexão. */
  | ({ type: 'InvestmentsRecorded'; connectionId: string } & BankInvestments)
  /** O nome que o dono deu a uma conexão. Nulo volta ao que veio do banco. */
  | { type: 'BankNamed'; connectionId: string; name: string | null }
  /** O nome que o dono deu a uma conta ou a um cartão. Nulo volta ao que veio do banco. */
  | { type: 'AccountNamed'; accountId: string; name: string | null }
  | { type: 'TagCreated'; tagId: string; name: string }
  /** `tagId` nulo tira a tag. */
  | { type: 'TagSet'; transactionId: string; accountId: string; tagId: string | null }
  /** Quanto dela vai para outras tags. O resto fica na de `TagSet`. Sem partes, desfaz a divisão. */
  | { type: 'TransactionSplit'; transactionId: string; accountId: string; parts: SplitPart[] }
  | { type: 'TagColorSet'; tagId: string; color: string }
  /** Como o mês (AAAA-MM) é dividido. `shares` são centésimos de por cento; `base` nula é o que entrou no mês. */
  | { type: 'BudgetPlanSet'; month: string; shares: Shares; base: number | null }
  /** O orçamento padrão da tag, de `month` em diante. */
  | { type: 'TagBudgetSet'; tagId: string; budgetId: string; month: string }
  /** Só desta transação. Nulo volta ao orçamento da tag. */
  | { type: 'TransactionBudgetSet'; transactionId: string; accountId: string; budgetId: string | null }
  /** O mês (AAAA-MM) em que a sobra começa a ser contada, do zero. */
  | { type: 'CarryStartSet'; month: string }
  /** O dono disse se o gasto se repete todo mês. Vale para todos com este nome, comparado sem os números. */
  | { type: 'RecurrenceSet'; description: string; recurring: boolean }
  /** O dono disse se as da conta com este nome, comparado sem os números, nunca contam no mês. */
  | { type: 'IgnoredNameSet'; accountId: string; description: string; ignored: boolean }
  /** As da conta com este nome saem da lista e dos orçamentos, mas pesam no que sobra. Substitui `IgnoredNameSet`. */
  | { type: 'NameHidden'; accountId: string; description: string }
  /** Sai da lista e dos orçamentos, mas pesa no que sobra. Substitui `MonthCountSet`. */
  | { type: 'TransactionHidden'; transactionId: string; accountId: string }
  /** A transação que o dono criou, inteira. Outra com o mesmo ID é a correção dela. */
  | ({ type: 'ManualTransactionRecorded' } & Omit<TransactionDetails, 'pending'>)
  /** O dono apagou a que criou. É definitivo, mesmo se outro aparelho a corrigir depois. */
  | { type: 'ManualTransactionDeleted'; transactionId: string; accountId: string }
  /** `transactionId` é a do banco, que ficou no lugar da do dono. */
  | { type: 'TransactionsMerged'; transactionId: string; accountId: string; manualId: string }
  /** A do dono e `otherId`, do banco, são compras diferentes. */
  | { type: 'TwinDismissed'; transactionId: string; accountId: string; otherId: string }
  /** O banco apagou `previousId` e a mandou de novo com este ID. */
  | { type: 'TransactionRelinked'; transactionId: string; accountId: string; previousId: string }
  /** O dono disse que a que o banco apagou não voltou com outro ID. */
  | { type: 'TransactionLossAccepted'; transactionId: string; accountId: string }
  /** O nome que o dono deu a ela. Nulo volta ao que veio do banco. */
  | { type: 'TransactionRenamed'; transactionId: string; accountId: string; name: string | null }
  /** O mês (AAAA-MM) em que ela conta. Nulo volta ao do dia dela, que não muda. */
  | { type: 'ReferenceMonthSet'; transactionId: string; accountId: string; month: string | null }
  /** Quanto dela conta no mês, com o sinal dela. Nulo volta a contar inteira. O valor do banco não muda. */
  | { type: 'CountedAmountSet'; transactionId: string; accountId: string; cents: number | null }
  /** O que o dono anotou sobre ela. Nulo apaga a anotação. */
  | { type: 'TransactionNoteSet'; transactionId: string; accountId: string; note: string | null }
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
