import { type AccountDetail, cleanDetail } from '../domain/account-detail.ts'
import type { BankBill } from '../domain/card-bills.ts'
import { dayOf, isMonth } from '../domain/day.ts'
import type { TransactionDetails } from '../domain/events.ts'
import type { BankInvestments, Investment, InvestmentKind } from '../domain/investments.ts'
import { type Operation, withoutDocument } from '../domain/operation.ts'
import { type Bank, type BankCredential, type BankKey, BankKeyRefused, type Secrets } from '../domain/ports.ts'
import type { AccountSnapshot } from '../domain/reconcile.ts'
import { type Brand, bankOf } from './bank-codes.ts'

// A API key vale duas horas; dez minutos de folga evitam que ela vença no meio.
const API_KEY_MS = 110 * 60_000

export class PluggyError extends Error {
  status: number
  code?: string
  constructor(status: number, step: string, code?: string) {
    super(`o Pluggy respondeu ${status} em ${step}${code ? ` (${code})` : ''}`)
    this.status = status
    this.code = code
  }
}

export type PluggyAccount = {
  id: string
  type: 'BANK' | 'CREDIT'
  name: string
  number?: string | null
  marketingName?: string | null
  balance: number
  currencyCode: string
  updatedAt: string
  bankData?: {
    transferNumber?: string | null
    closingBalance?: number | null
    automaticallyInvestedBalance?: number | null
    overdraftContractedLimit?: number | null
    overdraftUsedLimit?: number | null
  } | null
  creditData?: {
    brand?: string | null
    level?: string | null
    creditLimit?: number | null
    availableCreditLimit?: number | null
    minimumPayment?: number | null
    balanceDueDate?: string | null
    balanceCloseDate?: string | null
  } | null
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
  operationType?: string | null
  /** Traz também CPF, CNPJ, agência e conta, que o app não lê. */
  paymentData?: { payer?: { name?: string | null } | null; receiver?: { name?: string | null } | null } | null
  creditCardMetadata?: {
    billId?: string | null
    /** AAAA-MM. Nos cartões conferidos, é sempre o mês do vencimento. */
    billForecastDate?: string | null
  } | null
}
export type PluggyBill = {
  id: string
  dueDate: string
  billClosingDate?: string | null
  totalAmount: number
  totalAmountCurrencyCode?: string | null
  payments?: { amount: number }[] | null
}
export type PluggyInvestment = {
  id: string
  name: string
  type: string
  subtype?: string | null
  status?: string | null
  currencyCode: string
  /** Líquido. */
  balance: number
  /** Bruto, o que o app do banco mostra. A diferença são os impostos. */
  amount?: number | null
  /** O que foi aplicado, sem a parte que já foi resgatada. */
  amountOriginal?: number | null
  dueDate?: string | null
}
type PluggyItem = {
  status: string
  lastUpdatedAt?: string | null
  consentExpiresAt?: string | null
  connector?: { id?: number; name?: string }
}

// O conector que repassa ao app o que o dono conectou no site do Pluggy.
const MEU_PLUGGY = 200

const toCents = (amount: number) => Math.round(amount * 100)

/** Entrou é positivo, saiu é negativo. Sem `type`, vale o sinal, que no cartão vem invertido. */
function signedCents(amount: number, transaction: PluggyTransaction, account: PluggyAccount) {
  if (transaction.type) return toCents(Math.abs(amount)) * (transaction.type === 'CREDIT' ? 1 : -1)
  return toCents(account.type === 'CREDIT' ? -amount : amount)
}

/** O ID de cada transação no app, na mesma ordem. */
function transactionIds(account: PluggyAccount, transactions: PluggyTransaction[]) {
  const uses = new Map<string, number>()
  for (const { providerId } of transactions) if (providerId) uses.set(providerId, (uses.get(providerId) ?? 0) + 1)
  return transactions.map(({ id, providerId }) => {
    // Um providerId repetido juntaria duas transações numa só e sumiria com dinheiro.
    const sourceId = providerId && uses.get(providerId) === 1 ? providerId : id
    return `${account.id}:${sourceId}`
  })
}

export function toTransactions(account: PluggyAccount, transactions: PluggyTransaction[]): TransactionDetails[] {
  const ids = transactionIds(account, transactions)
  return transactions.map((transaction, index) => {
    const converted = transaction.amountInAccountCurrency
    return {
      transactionId: ids[index],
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

const connectorBrand = (name: string, connector: PluggyItem['connector']): Brand => ({
  name,
  connector: connector?.id === undefined ? undefined : String(connector.id),
})

/** Vencimento e fechamento são datas sem hora. À meia-noite de UTC, o fuso de Brasília cairia no dia anterior. */
const plainDay = (date: string) =>
  /^\d{4}-\d{2}-\d{2}(T00:00:00(\.0+)?Z)?$/.test(date) ? date.slice(0, 10) : dayOf(date)

const isSameCurrency = (account: PluggyAccount, bill: PluggyBill) =>
  !bill.totalAmountCurrencyCode || bill.totalAmountCurrencyCode === account.currencyCode
const isDate = (date: string | null | undefined): date is string =>
  Boolean(date) && !Number.isNaN(Date.parse(date ?? ''))

export const toBills = (account: PluggyAccount, bills: PluggyBill[]): BankBill[] =>
  bills
    .filter((bill) => isDate(bill.dueDate) && isSameCurrency(account, bill))
    .map(({ dueDate, billClosingDate, totalAmount, payments }) => {
      const dueDay = plainDay(dueDate)
      return {
        month: dueDay.slice(0, 7),
        dueDay,
        closeDay: isDate(billClosingDate) ? plainDay(billClosingDate) : null,
        cents: toCents(totalAmount),
        paid: (payments ?? []).reduce((sum, { amount }) => sum + toCents(amount), 0),
      }
    })

/** A fatura já fechada diz o mês com certeza. Nas outras, vale a previsão do banco. */
export function toBillMonths(account: PluggyAccount, transactions: PluggyTransaction[], bills: PluggyBill[]) {
  const ids = transactionIds(account, transactions)
  const months = new Map(
    bills.filter(({ dueDate }) => isDate(dueDate)).map(({ id, dueDate }) => [id, plainDay(dueDate).slice(0, 7)]),
  )
  return new Map(
    transactions.flatMap(({ creditCardMetadata }, index) => {
      const month = months.get(creditCardMetadata?.billId ?? '') ?? creditCardMetadata?.billForecastDate
      return isMonth(month) ? [[ids[index], month] as const] : []
    }),
  )
}

/** O nome do próprio dono, quando vem, fica de fora: só interessa quem está na outra ponta. */
export function toOperations(account: PluggyAccount, transactions: PluggyTransaction[]) {
  const ids = transactionIds(account, transactions)
  return new Map<string, Operation>(
    transactions.map((transaction, index) => {
      const { operationType, paymentData } = transaction
      const isIncome = signedCents(transaction.amount, transaction, account) > 0
      const other = isIncome ? paymentData?.payer : paymentData?.receiver
      return [
        ids[index],
        { operation: operationType || undefined, counterparty: withoutDocument(other?.name ?? '') || undefined },
      ]
    }),
  )
}

const INVESTMENT_TYPES: Record<string, InvestmentKind> = {
  FIXED_INCOME: 'fixed_income',
  EQUITY: 'equity',
  ETF: 'equity',
  MUTUAL_FUND: 'fund',
}
function investmentKind({ type, subtype }: PluggyInvestment): InvestmentKind {
  if (subtype === 'TREASURY') return 'treasury'
  if (subtype === 'RETIREMENT') return 'retirement'
  return INVESTMENT_TYPES[type] ?? 'other'
}

/** O banco continua mandando, zerado, o que já foi todo resgatado. */
export const toInvestments = (investments: PluggyInvestment[]): Investment[] =>
  investments
    .filter(
      ({ status, balance }) => status !== 'TOTAL_WITHDRAWAL' && Number.isFinite(balance) && toCents(balance) !== 0,
    )
    .map((investment) => ({
      investmentId: investment.id,
      name: investment.name.trim(),
      kind: investmentKind(investment),
      currency: investment.currencyCode,
      cents: toCents(investment.balance),
      ...(Number.isFinite(investment.amount) && { gross: toCents(Number(investment.amount)) }),
      invested: investment.amountOriginal == null ? null : toCents(investment.amountOriginal),
      dueDay: isDate(investment.dueDate) ? plainDay(investment.dueDate) : null,
    }))

/** Só o que o banco informou. */
export function toDetail(account: PluggyAccount, brand: Brand | undefined): AccountDetail {
  const { balance, bankData, creditData } = account
  const cents = (amount: number | null | undefined) => (amount == null ? undefined : toCents(amount))
  const day = (date: string | null | undefined) => (isDate(date) ? plainDay(date) : undefined)
  const invested = cents(bankData?.automaticallyInvestedBalance)
  const closing = cents(bankData?.closingBalance)
  // Em alguns bancos o saldo já é o que está aplicado, e aí a diferença não é dinheiro bloqueado.
  const isInvestedBalance = Boolean(invested) && invested === toCents(balance)
  const blocked = closing === undefined || isInvestedBalance ? -1 : closing - toCents(balance)
  return cleanDetail({
    connector: brand?.connector,
    lastDigits: creditData ? account.number?.slice(-4) : undefined,
    creditLimit: cents(creditData?.creditLimit),
    availableLimit: cents(creditData?.availableCreditLimit),
    minimumPayment: cents(creditData?.minimumPayment),
    dueDay: day(creditData?.balanceDueDate),
    closeDay: day(creditData?.balanceCloseDate),
    brand: creditData?.brand,
    level: creditData?.level,
    blocked: blocked < 0 ? undefined : blocked,
    invested,
    overdraftLimit: cents(bankData?.overdraftContractedLimit),
    overdraftUsed: cents(bankData?.overdraftUsedLimit),
  })
}

const API_KEY_SECRET = 'pluggy.apiKey'

/** Só para o que falhou na autenticação. */
const isKeyRefusal = (error: unknown): error is PluggyError =>
  error instanceof PluggyError && (error.status === 400 || error.status === 401)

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

  async function newApiKey({ clientId, clientSecret }: BankKey) {
    const expiresAt = Date.now() + API_KEY_MS
    const { apiKey: key } = await request<{ apiKey: string }>('autenticação', '/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId, clientSecret }),
    })
    await secrets.save(API_KEY_SECRET, JSON.stringify({ clientId, key, expiresAt }))
    return key
  }

  async function apiKey(credential: BankCredential) {
    const saved = JSON.parse((await secrets.read(API_KEY_SECRET)) ?? 'null') as {
      clientId: string
      key: string
      expiresAt: number
    } | null
    if (saved?.clientId === credential.clientId && saved.expiresAt > Date.now()) return saved.key
    return newApiKey(credential).catch((error) => {
      throw isKeyRefusal(error) ? new BankKeyRefused(error.message) : error
    })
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

  /** Percorre todas as páginas de um endpoint `/v2`. */
  async function readAll<T>(credential: BankCredential, step: string, path: string, filter: Record<string, string>) {
    const found: T[] = []
    let after: string | null = null
    do {
      const query = new URLSearchParams(filter)
      if (after) query.set('after', after)
      const page: { next: string | null; results: T[] } = await get(credential, step, path + '?' + query)
      found.push(...page.results)
      const nextAfter: string | null = page.next === null ? null : new URL(page.next, apiUrl).searchParams.get('after')
      // Parar em silêncio aqui faria o app achar que algo sumiu do banco.
      if (page.next !== null && (!nextAfter || nextAfter === after))
        throw new Error('o Pluggy devolveu um cursor inválido')
      after = nextAfter
    } while (after)
    return found
  }
  const allTransactions = (credential: BankCredential, accountId: string) =>
    readAll<PluggyTransaction>(credential, 'transações', '/v2/transactions', { accountId })
  /** Ausente quando o banco ou o plano não dá acesso aos investimentos, o que não impede de ler o resto. */
  const allInvestments = (credential: BankCredential, itemId: string) =>
    readAll<PluggyInvestment>(credential, 'investimentos', '/v2/investments', { itemId }).catch((error) => {
      if (error instanceof PluggyError && [400, 403, 404].includes(error.status)) return undefined
      throw error
    })

  async function allBills(credential: BankCredential, accountId: string) {
    const found: PluggyBill[] = []
    let page = 1
    let pages = 1
    do {
      const query = new URLSearchParams({ accountId, page: String(page) })
      const answer = await get<{ results: PluggyBill[]; totalPages?: number }>(credential, 'faturas', '/bills?' + query)
      found.push(...answer.results)
      pages = answer.totalPages ?? 1
      page++
    } while (page <= pages)
    return found
  }
  /** Nem todo banco manda as faturas. Sem elas, o app usa as compras e os dias que o dono cadastrar. */
  const billsOf = (credential: BankCredential, accountId: string) =>
    allBills(credential, accountId).catch((error) => {
      if (error instanceof PluggyError && (error.status === 400 || error.status === 404)) return []
      throw error
    })

  return {
    forgetSession: () => secrets.forget(API_KEY_SECRET),

    async authenticate(key) {
      try {
        await newApiKey(key)
      } catch (error) {
        if (!isKeyRefusal(error)) throw error
        const isWrong = error.status === 400 || error.code === 'CLIENT_KEYS_UNAUTHORIZED'
        const reason = isWrong ? 'confira o Client ID e o Client Secret' : (error.code ?? 'sem dizer o motivo')
        throw new Error('o Pluggy recusou a chave: ' + reason)
      }
    },

    async open(credential, connectionId) {
      const itemId = encodeURIComponent(connectionId)
      const item = await get<PluggyItem>(credential, 'conexão', '/items/' + itemId).catch((error) => {
        // Um ID malformado chega como 400, e um que não existe, como 404.
        if (error instanceof PluggyError && (error.status === 400 || error.status === 404))
          throw new Error('o Pluggy não encontrou esse Item ID; confira se você copiou inteiro')
        throw error
      })
      const listAccounts = async () =>
        (await get<{ results: PluggyAccount[] }>(credential, 'contas', '/accounts?itemId=' + itemId)).results
      // O Meu Pluggy dá o próprio nome a todos os bancos. O de verdade só sai do código no número da conta.
      const proxied = item.connector?.id === MEU_PLUGGY ? await listAccounts() : undefined
      const bankIn = (account: PluggyAccount) => proxied && bankOf(account.bankData?.transferNumber)
      // O cartão não tem esse número: vale o banco da conta que veio com ele.
      const proxiedBank = proxied?.map(bankIn).find(Boolean)
      const institution = proxiedBank?.name ?? item.connector?.name ?? 'Banco'
      // O logo do Meu Pluggy não diz nada sobre o banco.
      const brand = proxied ? proxiedBank : connectorBrand(institution, item.connector)
      const healthy = item.status === 'UPDATED'
      async function* accounts(): AsyncGenerator<AccountSnapshot> {
        for (const account of proxied ?? (await listAccounts())) {
          const kind = account.type === 'CREDIT' ? 'credit' : 'bank'
          const transactions = await allTransactions(credential, account.id)
          const bills = kind === 'credit' ? await billsOf(credential, account.id) : []
          yield {
            account: {
              accountId: account.id,
              connectionId,
              institution: bankIn(account)?.name ?? institution,
              name: account.marketingName || account.name,
              kind,
              currency: account.currencyCode,
            },
            // No cartão o saldo é o que se deve, então entra negativo.
            balance: {
              day: dayOf(item.lastUpdatedAt ?? account.updatedAt),
              cents: toCents(kind === 'credit' ? -account.balance : account.balance) || 0,
            },
            detail: toDetail(account, bankIn(account) ?? brand),
            transactions: toTransactions(account, transactions),
            bills: toBills(account, bills),
            billMonths: toBillMonths(account, transactions, bills),
            // No cartão o tipo é "pagamento" para toda compra, e o nome não vem.
            operations: kind === 'bank' ? toOperations(account, transactions) : undefined,
            complete: healthy,
          }
        }
      }
      async function investments(): Promise<BankInvestments | undefined> {
        if (!healthy) return
        const found = await allInvestments(credential, connectionId)
        const day = dayOf(item.lastUpdatedAt ?? new Date().toISOString())
        return found && { institution, day, investments: toInvestments(found) }
      }
      const authorizedUntil = item.consentExpiresAt ? Date.parse(item.consentExpiresAt) : undefined
      const updatedAt = isDate(item.lastUpdatedAt) ? Date.parse(item.lastUpdatedAt) : undefined
      return { institution, healthy, updatedAt, authorizedUntil, accounts: accounts(), investments }
    },
  }
}
