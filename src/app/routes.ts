import { type Context, Hono } from 'hono'
import { html } from 'hono/html'
import {
  BUDGETS,
  budgetOfTag,
  budgetWith,
  isBase,
  isShares,
  type MonthPlan,
  monthBudget,
  type Shares,
  setCarryStart,
  setPlan,
  setTagBudget,
  setTransactionBudget,
  withBudget,
} from '../domain/budgets.ts'
import { billDaysOf, billMonthOf, cardBills, closingMonthOf, setBillDays } from '../domain/card-bills.ts'
import { nameAccount, nameBank, withChosenNames } from '../domain/chosen-names.ts'
import { citing, findCitable, parseCitedNames, readNote, storedNote } from '../domain/citations.ts'
import { dayOf, isDay, isMonth, monthAt, shiftMonth } from '../domain/day.ts'
import {
  isMoved,
  listedIn,
  monthRange,
  renameTransaction,
  setNote,
  setReferenceMonth,
  transactionsIn,
} from '../domain/edits.ts'
import type { Fact } from '../domain/events.ts'
import { parseExport, writeExport } from '../domain/export-file.ts'
import { answerSuggestion, countSimilar, setNameChoice, suggestIgnored } from '../domain/ignored-names.ts'
import {
  filterInvestments,
  INVESTMENT_ORDERS,
  isDueRange,
  isInvestmentOrder,
  NO_INVESTMENT_FILTER,
} from '../domain/investment-filter.ts'
import { groupInvestments, INVESTMENT_KINDS } from '../domain/investments.ts'
import { linkedGroups } from '../domain/linked-groups.ts'
import { deleteManual, keepBoth, mergeManual, saveManual } from '../domain/manual.ts'
import { isMonthChoice, needsTag, setCountedAmount, setMonthChoice } from '../domain/month-count.ts'
import {
  carryInto,
  incomeByTag,
  latestTransactions,
  monthHistory,
  netWorth,
  spentByDay,
  spentByTag,
  surplusOf,
} from '../domain/month-summary.ts'
import { LOOKS } from '../domain/ports.ts'
import type { Account, StoredTransaction, Transaction } from '../domain/projection.ts'
import { findRecurring, isConfirmed, setRecurring } from '../domain/recurring.ts'
import { acceptLoss, findLost, relink } from '../domain/relinks.ts'
import { partsOf, type SplitPart, splitTransaction } from '../domain/split.ts'
import { createTag, isTagColor, setTag, type Tag } from '../domain/tags.ts'
import { isKind, isOrder, ORDERS, type TransactionFilter } from '../domain/transaction-filter.ts'
import { createActivity } from './activity.ts'
import { forgetCredential, hasBanks, isComplete, readCredential, saveCredential } from './credential.ts'
import type { Deps } from './deps.ts'
import {
  connectDrive,
  disconnectDrive,
  driveStatus,
  isHiddenRenewalDue,
  keepLoginProblem,
  type LoginAnswer,
  readAnswer,
  readToken,
  shouldRenewAlone,
  startHiddenRenewal,
  startLogin,
} from './drive.ts'
import { createExchange } from './exchange.ts'
import { capitalize } from './format.ts'
import { isHeld, whenFree } from './locks.ts'
import { createPending } from './pending.ts'
import { type Fragment, streamFragments } from './stream.ts'
import { createSync } from './sync.ts'
import { accountSheet, accountsPage } from './views/accounts.ts'
import { initialsLogo } from './views/bank-logo.ts'
import { bankProblem, bankSettings, bankSheet, keyProblem, keySheet, newBankSheet } from './views/banks.ts'
import { billsPage } from './views/bills.ts'
import { planPage, planProblem } from './views/budget-plan.ts'
import { budgetPage, tagBudgetSheet } from './views/budgets.ts'
import { citableList } from './views/citations.ts'
import {
  driveCallback,
  driveSettings,
  leaveDriveSheet,
  missingFolder,
  switchDriveSheet,
  toSendRow,
} from './views/drive.ts'
import { toast } from './views/feedback.ts'
import { hiddenRenewal } from './views/hidden-renewal.ts'
import { importProblem, importSheet, importSummary } from './views/import.ts'
import { findGroup, investmentResults, investmentSheet, investmentsPage } from './views/investments.ts'
import { layout, mainClass, type Section, themeColors } from './views/layout.ts'
import { linkedGroupSheet } from './views/linked-group.ts'
import { lostSheet } from './views/lost.ts'
import { manualProblem, newTransactionSheet } from './views/manual.ts'
import { HISTORY_MONTHS } from './views/month-panels.ts'
import { accountNameField } from './views/names-form.ts'
import { driveRenewal, overview, recentSection } from './views/overview.ts'
import { recurringPage } from './views/recurring.ts'
import {
  carrySettings,
  connectionSettings,
  erasedSheet,
  eraseProblem,
  eraseSheet,
  lookSettings,
  settings,
} from './views/settings.ts'
import { closedSheet } from './views/sheet.ts'
import { PART_FIELD } from './views/split.ts'
import { LIVE_RETRY_MS, liveUpdates, outdatedScreen, type SyncBadgeData, syncBadge } from './views/sync-badge.ts'
import { newTagSheet, tagProblem, tagsPage } from './views/tags.ts'
import { transactionRow } from './views/transaction-list.ts'
import { transactionSheet } from './views/transaction-sheet.ts'
import { transactionResults, transactionsPage } from './views/transactions.ts'
import { versionStatus, versionUpdating } from './views/version.ts'
import { syncWarnings } from './warnings.ts'

// O navegador encerra um service worker que demora numa resposta só. Cada conexão é curta, e a
// tela abre a próxima em seguida; o intervalo entre elas também deixa uma versão nova assumir.
const CONNECTION_MS = 30_000
const TICK_MS = 1000
// A versão nova só assume com a atual parada, e o navegador leva até 30 segundos sem pedidos para
// pará-la. Reconectar antes disso a mantém acordada, e a troca pode não terminar.
const UPDATE_PAUSE_MS = 35_000
// Ao abrir, o Início começa a própria sincronização, e só ele pode renovar o acesso ao Google.
const LET_OVERVIEW_START_MS = 3000
const RECENT = 8

const SCREENS = [
  '/',
  '/transactions',
  '/transactions/recurring',
  '/budget',
  '/budget/plan',
  '/accounts',
  '/bills',
  '/investments',
  '/tags',
  '/settings',
]
/** A tela do app em `address`, com os filtros dela. Ausente se for outro endereço: a volta do Google não leva a outro site. */
function screenAt(address: string | undefined) {
  if (!address) return
  const url = URL.parse(address, location.origin)
  if (url?.origin === location.origin && SCREENS.includes(url.pathname)) return url.pathname + url.search
}

/** A trava de quem guarda o acesso que o Google acabou de dar. */
const CONNECTING = 'drive-login'

const sentence = (error: unknown) => capitalize((error as Error).message) + '.'

/** "30,5" ou "30.5" em centésimos inteiros. Vazio não é zero. */
const hundredths = (text = '') => (text.trim() ? Math.round(Number(text.replace(',', '.')) * 100) : Number.NaN)

/** O que o dono digitou na ficha. O campo que ela não mostrou vem ausente, e a escolha dele continua como estava. */
function typedDetails(transaction: StoredTransaction | undefined, fields: Record<string, string | undefined>): Fact[] {
  const { transactionName, countedAmount, note = '' } = fields
  return [
    ...(transactionName === undefined ? [] : renameTransaction(transaction, transactionName)),
    ...(countedAmount === undefined
      ? []
      : setCountedAmount(transaction, countedAmount.trim() ? hundredths(countedAmount) : null)),
    ...setNote(transaction, storedNote(note, parseCitedNames(fields.citedNames))),
  ]
}

/** Quanto vai para cada outra tag. O campo em branco não é uma parte. */
const readParts = (fields: Record<string, string | undefined>): SplitPart[] =>
  Object.entries(fields)
    .filter(([name, value]) => name.startsWith(PART_FIELD) && value?.trim())
    .map(([name, value]) => ({ tagId: name.slice(PART_FIELD.length), cents: hundredths(value) }))

function readPlan(fields: Record<string, string | undefined>): MonthPlan | undefined {
  const shares = Object.fromEntries(BUDGETS.map(({ id }) => [id, hundredths(fields['share-' + id])])) as Shares
  const base = fields.base === 'fixed' ? hundredths(fields.amount) : null
  return isShares(shares) && isBase(base) ? { shares, base } : undefined
}

/**
 * O que não serve de filtro é ignorado, como se não tivesse sido escolhido. `month` é o mês da tela, vazio
 * quando ela mostra uma fatura, que passa de um mês para o outro. Na fatura aparece tudo: o total dela é o do banco.
 */
function readFilter(query: Record<string, string | undefined>, month: string): TransactionFilter {
  const { q = '', account = '', tag = '', budget, kind, day = '', min, max, outside } = query
  const amount = (text: string | undefined) => {
    const cents = hundredths(text)
    return cents >= 0 ? cents : undefined
  }
  return {
    text: q,
    accountId: account,
    tagId: tag,
    budgetId: budgetWith(budget)?.id ?? '',
    kind: isKind(kind) ? kind : '',
    day: isDay(day) && day.startsWith(month) ? day : '',
    min: amount(min),
    max: amount(max),
    showOutside: !month || outside === 'show',
  }
}

async function readFields(c: Context): Promise<Record<string, string | undefined>> {
  return Object.fromEntries([...(await c.req.formData())].map(([name, value]) => [name, String(value)]))
}

export function createApp(deps: Deps) {
  const { bank, logos, drive, driveReports, ledger, secrets, reports, preferences, now, readDevCredential } = deps
  const app = new Hono()
  const activity = createActivity()
  const exchange = drive && createExchange({ ...deps, drive, activity })
  const sync = createSync({ ...deps, exchange, activity })
  const pending = createPending({ ...deps, isSending: () => Boolean(exchange?.isSending()) })

  type PageOptions = {
    title: string
    section: Section
    status?: 200 | 404
    /** Falso na página que só passa pela tela: ela não deve começar nenhum trabalho. */
    isLive?: boolean
    /** Só a volta do Google abre dentro de outra página, que é sempre do próprio app. */
    isFramed?: boolean
  }
  type Render = (c: Context) => Fragment | Promise<Fragment>
  async function page(
    c: Context,
    { title, section, status = 200, isLive = true, isFramed = false }: PageOptions,
    render: Render,
  ) {
    // Lida antes do conteúdo: se algo mudar no meio, a conexão ao vivo atualiza a tela.
    const revision = await readRevision()
    const content = await render(c)
    const syncStatus = await readSyncStatus(c.req.url)
    // Na volta do Google, o badge já mostra o que a tela seguinte vai mostrar.
    if (isFramed) syncStatus.isConnecting = true
    const badge = isLive ? liveUpdates(syncStatus, revision, deps.version.id) : syncBadge(syncStatus, revision)
    const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
    c.header(
      'Content-Security-Policy',
      `default-src 'self'; script-src 'self' 'nonce-${nonce}'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-src 'self' ${drive?.loginOrigin ?? ''}; frame-ancestors ${isFramed ? "'self'" : "'none'"}`,
    )
    c.header('Cache-Control', 'no-store')
    c.header('Referrer-Policy', 'no-referrer')
    return c.html(layout({ title, section, nonce, look: await preferences.look(), badge, content }), status)
  }

  /** Muda sempre que há algo novo para as telas mostrarem. */
  async function readRevision() {
    const [size, report, driveReport, driveState] = await Promise.all([
      ledger.size(),
      reports.last(),
      driveReports.last(),
      drive && driveStatus(deps),
    ])
    const hasDriveWarning = Boolean(driveReport?.problem || (driveState?.connected && driveState.expired))
    return [
      size,
      report?.attemptedAt,
      report?.finishedAt,
      Number(report?.unfinished ?? false),
      driveReport?.finishedAt,
      Number(hasDriveWarning),
      Number(driveState?.connected ?? false),
      Number(Boolean(driveReport?.loginProblem)),
    ]
      .map((part) => part ?? 0)
      .join('-')
  }

  /** `address` é a tela aberta, para onde a ida ao Google volta. */
  async function readSyncStatus(address: string): Promise<SyncBadgeData> {
    const [connected, driveState, report, driveReport, isSyncing, isExchanging, isConnecting, nextAt, changes] =
      await Promise.all([
        hasBanks(secrets),
        drive && driveStatus(deps),
        reports.last(),
        driveReports.last(),
        sync.isRunning(),
        exchange?.isRunning(),
        isHeld(CONNECTING),
        sync.nextAt(),
        pending.read(),
      ])
    const access = driveState?.connected ? driveState : undefined
    return {
      canSync: connected || Boolean(access),
      isConnecting,
      isRunning: isSyncing || Boolean(isExchanging),
      step: activity.step(),
      lastAt: connected ? report?.finishedAt : driveReport?.finishedAt,
      nextAt,
      banks: { isConnected: connected, lastAt: report?.finishedAt },
      drive: access && { lastAt: driveReport?.finishedAt, retryAt: driveReport?.pause?.until, changes },
      warnings: syncWarnings({
        hasBanks: connected,
        isKeyRefused: Boolean(report?.isKeyRefused),
        bankProblems: report?.problems ?? [],
        // Enquanto conecta, o que faltava no Drive já está sendo resolvido.
        drive: isConnecting
          ? undefined
          : driveState && {
              isConnected: Boolean(access),
              isExpired: Boolean(access?.expired),
              isRefused: Boolean(driveReport?.isRefused),
              problem: driveReport?.problem,
              loginProblem: driveReport?.loginProblem,
            },
      }),
      screen: screenAt(address) ?? '/',
      isOnline: deps.isOnline(),
      now: now(),
    }
  }

  /** O que uma linha de transação mostra além da própria transação. */
  async function readRowContext() {
    const [accounts, tags, budgets, stored, changes] = await Promise.all([
      readAccounts(),
      ledger.tags(),
      ledger.budgets(),
      ledger.storedTransactions(),
      pending.read(),
    ])
    return { accounts, tags, budgets, groups: linkedGroups(stored), marks: changes?.marks }
  }
  const latest = (transactions: Transaction[]) =>
    latestTransactions(transactions, { today: dayOf(now()), count: RECENT })
  async function readRecent() {
    const [transactions, context] = await Promise.all([ledger.transactions(), readRowContext()])
    return { transactions: latest(transactions), ...context }
  }
  async function renderOverview(c: Context, { opening = false } = {}) {
    const month = startedMonth(c.req.query('month'))
    const [transactions, investments, context, isDue, connected, driveState, unreadBanks] = await Promise.all([
      ledger.transactions(),
      readInvestments(),
      readRowContext(),
      sync.isDue(),
      hasBanks(secrets),
      drive && driveStatus(deps),
      unreadSinceTurn(month),
    ])
    const { accounts, budgets } = context
    const inMonth = transactionsIn(transactions, month)
    const today = dayOf(now())
    const carry = carryInto(budgets, transactions, accounts, { month, today })
    return overview({
      month,
      firstMonth: monthRange(transactions, thisMonth()).first,
      currentMonth: thisMonth(),
      today,
      budget: monthBudget(budgets, inMonth, month, surplusOf(carry)),
      carry,
      unreadBanks,
      hasTransactions: inMonth.length > 0,
      byDay: spentByDay(budgets, inMonth),
      byTag: {
        spent: spentByTag(budgets, inMonth),
        income: incomeByTag(inMonth),
        untagged: inMonth.filter(needsTag).length,
      },
      history: monthHistory(budgets, transactions, accounts, { month, count: HISTORY_MONTHS, today }),
      accounts,
      worth: netWorth(
        accounts,
        investments.flatMap((group) => group.investments),
      ),
      recent: { transactions: latest(transactions), ...context },
      hasBanks: connected,
      syncOnOpen: opening && isDue && deps.isOnline() && (connected || Boolean(driveState?.connected)),
    })
  }
  const monthTransactions = async (month: string) => transactionsIn(await ledger.transactions(), month)
  const findTransaction = async (id: string) =>
    (await ledger.transactions()).find(({ transactionId }) => transactionId === id)
  const thisMonth = () => monthAt(now())
  /** A fatura pedida no endereço, com as transações dela. Ausente se o endereço não pede uma ou se a conta não é um cartão. */
  function findBill(all: Transaction[], accounts: Account[], query: Record<string, string | undefined>) {
    const { bill: month } = query
    const card = accounts.find(({ accountId, kind }) => kind === 'credit' && accountId === query.account)
    if (!card || !isMonth(month)) return
    const days = billDaysOf(card)
    const bills = cardBills(card, all, dayOf(now()))
    const dueMonths = [thisMonth(), ...bills.map((bill) => bill.month)].sort()
    return {
      bill: bills.find((bill) => bill.month === month) ?? { month, closingMonth: closingMonthOf(card, month) },
      months: { first: dueMonths[0], last: dueMonths[dueMonths.length - 1] },
      transactions: all.filter(
        (transaction) => transaction.accountId === card.accountId && billMonthOf(transaction, days) === month,
      ),
    }
  }
  async function readTransactions(c: Context) {
    const asked = c.req.query('month') ?? ''
    const month = isMonth(asked) ? asked : thisMonth()
    const [all, stored, context] = await Promise.all([
      ledger.transactions(),
      ledger.storedTransactions(),
      readRowContext(),
    ])
    const order = c.req.query('order')
    const bill = findBill(all, context.accounts, c.req.query())
    return {
      month,
      bill: bill?.bill,
      months: bill?.months ?? monthRange(all, thisMonth()),
      today: dayOf(now()),
      filter: readFilter(c.req.query(), bill ? '' : month),
      order: isOrder(order) ? order : ORDERS[0],
      transactions: bill?.transactions ?? listedIn(all, month),
      suggestions: suggestIgnored(all, context.accounts),
      lost: findLost(stored).length,
      ...context,
    }
  }
  const renderTransactions = async (c: Context) => transactionsPage(await readTransactions(c))
  async function renderRecurring() {
    const [transactions, choices, budgets, accounts] = await Promise.all([
      ledger.transactions(),
      ledger.recurring(),
      ledger.budgets(),
      readAccounts(),
    ])
    return recurringPage({ ...findRecurring(transactions, { choices, budgets, today: dayOf(now()) }), accounts })
  }
  /** O mês pedido, até o atual: o orçamento de um mês que não começou ainda não existe. */
  function startedMonth(asked: string | undefined) {
    const currentMonth = thisMonth()
    return isMonth(asked) && asked < currentMonth ? asked : currentMonth
  }
  async function readBudget(month: string) {
    const [budgets, transactions, accounts, unreadBanks] = await Promise.all([
      ledger.budgets(),
      ledger.transactions(),
      ledger.accounts(),
      unreadSinceTurn(month),
    ])
    const today = dayOf(now())
    const carry = carryInto(budgets, transactions, accounts, { month, today })
    const budget = monthBudget(budgets, transactionsIn(transactions, month), month, surplusOf(carry))
    const { first: firstMonth } = monthRange(transactions, thisMonth())
    return { month, firstMonth, currentMonth: thisMonth(), today, budget, carry, unreadBanks }
  }
  const renderBudget = async (asked: string | undefined) => budgetPage(await readBudget(startedMonth(asked)))
  async function renderPlan(asked: string | undefined) {
    const month = startedMonth(asked)
    const { budget, carry, firstMonth, currentMonth } = await readBudget(month)
    const { plan, income } = budget
    return planPage({ month, firstMonth, currentMonth, plan, income, surplus: surplusOf(carry) })
  }
  const readAccounts = async () => {
    const [accounts, names] = await Promise.all([ledger.accounts(), ledger.bankNames()])
    return withChosenNames(accounts, names)
  }
  async function renderAccounts() {
    const [accounts, connected, billsOf] = await Promise.all([readAccounts(), hasBanks(secrets), readBills()])
    return accountsPage({ accounts, worth: netWorth(accounts), hasBanks: connected, billsOf })
  }
  /** Quantos bancos faltam ler desde a virada, para a sobra que o mês atual recebe. Os outros meses não esperam por eles. */
  async function unreadSinceTurn(month: string) {
    if (month !== thisMonth()) return 0
    const [credential, report] = await Promise.all([readCredential(secrets), reports.last()])
    const isRead = (readAt?: number) => readAt !== undefined && monthAt(readAt) === month
    return (credential?.itemIds ?? []).filter((id) => !isRead(report?.connections?.[id]?.readAt)).length
  }
  /** As conexões que serão lidas e que esta versão ainda não leu: não se sabe o que elas informam. */
  async function unreadBanks() {
    const [credential, report] = await Promise.all([readCredential(secrets), reports.last()])
    return (credential?.itemIds ?? []).filter((id) => report?.connections?.[id]?.readBy !== deps.version.id)
  }
  async function readInvestments() {
    const [investments, names] = await Promise.all([ledger.investments(), ledger.bankNames()])
    return groupInvestments(investments, names)
  }
  async function readInvestmentsView(c: Context) {
    const { q = '', kind, bank: connectionId = '', due, order } = c.req.query()
    const [groups, connected, unread] = await Promise.all([readInvestments(), hasBanks(secrets), unreadBanks()])
    return {
      groups,
      filter: {
        text: q,
        kind: INVESTMENT_KINDS.find((each) => each === kind) ?? '',
        connectionId,
        due: isDueRange(due) ? due : '',
      } as const,
      order: isInvestmentOrder(order) ? order : INVESTMENT_ORDERS[0],
      today: dayOf(now()),
      hasBanks: connected,
      unread: unread.length,
    }
  }
  const renderInvestments = async (c: Context) => investmentsPage(await readInvestmentsView(c))
  /** Lê as transações uma vez só, para as faturas de qualquer cartão. */
  async function readBills() {
    const transactions = await ledger.transactions()
    const today = dayOf(now())
    return (card: Account) => ({ bills: cardBills(card, transactions, today), today })
  }
  /** Sem `asked`, as de todos os cartões. */
  async function renderBills(asked: string | undefined) {
    const [accounts, billsOf, unread] = await Promise.all([readAccounts(), readBills(), unreadBanks()])
    const cards = accounts
      .filter(({ kind }) => kind === 'credit')
      .map((card) => ({
        card,
        bills: billsOf(card).bills,
        days: billDaysOf(card),
        isUnread: unread.includes(card.connectionId),
      }))
    const chosen = cards.find(({ card }) => card.accountId === asked)
    return billsPage({ cards, chosen, today: dayOf(now()) })
  }
  async function renderTags() {
    const month = thisMonth()
    const [tags, budgets, transactions] = await Promise.all([ledger.tags(), ledger.budgets(), monthTransactions(month)])
    const counts = new Map<string, number>()
    for (const transaction of transactions.filter(({ excluded }) => !excluded))
      for (const { tagId } of partsOf(transaction)) if (tagId) counts.set(tagId, (counts.get(tagId) ?? 0) + 1)
    return tagsPage(tags, counts, ({ tagId }) => budgetOfTag(budgets, tagId, month))
  }
  /** Ausente se a transação não existe. Com `month`, a folha segue pelas que estão sem tag. */
  async function renderSheet(transaction: Transaction | undefined, { month = '', isOpening = false } = {}) {
    if (!transaction) return
    const [accounts, tags, budgets, transactions, stored, choices] = await Promise.all([
      readAccounts(),
      ledger.tags(),
      ledger.budgets(),
      ledger.transactions(),
      ledger.storedTransactions(),
      ledger.recurring(),
    ])
    const triage = month ? { month, left: transactionsIn(transactions, month).filter(needsTag).length } : undefined
    return transactionSheet({
      transaction,
      accounts,
      tags,
      budgets,
      isRecurring: isConfirmed(choices, transaction),
      similar: countSimilar(transactions, transaction),
      citations: {
        note: readNote(transaction, stored),
        citing: citing(transaction, stored).map((other) => ({
          transaction: other,
          parts: readNote(other, stored).parts,
        })),
      },
      group: linkedGroups(stored).get(transaction.transactionId),
      isOpening,
      triage,
      currentMonth: thisMonth(),
    })
  }
  /** A primeira sem tag do mês ou, com `after`, a que vem depois dela, voltando ao começo no fim. */
  async function nextUntagged(month: string, after?: string) {
    const missing = (await monthTransactions(month)).filter(needsTag)
    const current = missing.findIndex(({ transactionId }) => transactionId === after)
    return missing[(current + 1) % missing.length]
  }
  async function readDrive() {
    const [status, report, changes] = await Promise.all([driveStatus(deps), driveReports.last(), pending.read()])
    return { status, report, changes }
  }
  const renderDrive = async () => driveSettings(await readDrive())
  async function readBanks(problem?: string) {
    const [credential, accounts, names, report] = await Promise.all([
      readCredential(secrets),
      ledger.accounts(),
      ledger.bankNames(),
      reports.last(),
    ])
    const connections = (credential?.itemIds ?? []).map((itemId) => ({
      itemId,
      chosenName: names[itemId],
      accounts: accounts.filter(({ connectionId }) => connectionId === itemId),
      report: report?.connections?.[itemId],
    }))
    return { hasKey: Boolean(credential), connections, hasDevCredential: Boolean(readDevCredential), problem }
  }
  const renderBanks = async (problem?: string) => bankSettings(await readBanks(problem))
  async function readConnections() {
    const [driveData, banks] = await Promise.all([drive && readDrive(), readBanks()])
    return { drive: driveData, banks }
  }
  const renderConnections = async () => connectionSettings(await readConnections())
  /** Os meses em que a sobra pode começar, do primeiro com transações até o atual. */
  async function readCarryStart() {
    const [{ carryStart }, transactions] = await Promise.all([ledger.budgets(), ledger.transactions()])
    const { first } = monthRange(transactions, thisMonth())
    const months: string[] = []
    for (let month = thisMonth(); month >= first; month = shiftMonth(month, -1)) months.push(month)
    return { months, chosen: carryStart ?? first }
  }
  async function renderSettings() {
    const [connections, carryStart, look, persistent] = await Promise.all([
      readConnections(),
      readCarryStart(),
      preferences.look(),
      deps.isStoragePersistent(),
    ])
    return settings({ connections, carryStart, look, persistent, version: deps.version })
  }
  /** Lê já o banco que acabou de entrar. Uma sincronização que começou antes dele não o conhece. */
  async function readNewBank(itemId: string) {
    await sync.run()
    if (!(await reports.last())?.connections?.[itemId]) await sync.run()
  }

  /** Leva ao Drive o que o dono acabou de mudar, sem fazer a tela esperar. */
  function sendSoon(c: Context) {
    if (exchange) c.executionCtx.waitUntil(exchange.checkSoon())
  }

  app.get('/', async (c) =>
    page(c, { title: 'Início', section: 'overview' }, () => renderOverview(c, { opening: true })),
  )
  app.get('/settings', async (c) => page(c, { title: 'Ajustes', section: 'settings' }, () => renderSettings()))
  app.get('/transactions', async (c) => page(c, { title: 'Transações', section: 'transactions' }, renderTransactions))
  app.get('/transactions/recurring', async (c) =>
    page(c, { title: 'Recorrentes', section: 'transactions' }, renderRecurring),
  )
  app.get('/transactions/list', async (c) => c.html(await transactionResults(await readTransactions(c))))
  app.get('/transactions/sheet', async (c) => {
    const { id, triage = '', after } = c.req.query()
    const month = isMonth(triage) ? triage : ''
    const transaction = month ? await nextUntagged(month, after) : await findTransaction(id ?? '')
    const content = await renderSheet(transaction, { month, isOpening: true })
    return content ? c.html(content) : c.text('Transação não encontrada.', 404)
  })

  /** As ligadas a uma pelas descrições, de todos os meses. */
  app.get('/transactions/linked', async (c) => {
    const transactionId = c.req.query('id') ?? ''
    const [transactions, { groups, tags, budgets }] = await Promise.all([ledger.transactions(), readRowContext()])
    const group = groups.get(transactionId)
    if (!group) return c.text('Transação não encontrada.', 404)
    // O grupo sai das guardadas, e a folha mostra cada uma como a lista: com as marcas da leitura.
    const marked = new Map(transactions.map((each) => [each.transactionId, each]))
    const shown = group.transactions.flatMap((each) => marked.get(each.transactionId) ?? [])
    return c.html(await linkedGroupSheet({ ...group, transactions: shown }, { transactionId, tags, budgets }))
  })

  /** As que o dono pode citar com o que digitou depois do `#`. */
  app.get('/transactions/citable', async (c) => {
    const { id = '', q = '', citedNames } = c.req.query()
    const [transactions, budgets] = await Promise.all([ledger.transactions(), ledger.budgets()])
    const from = transactions.find(({ transactionId }) => transactionId === id)
    if (!from) return c.text('Transação não encontrada.', 404)
    const names = parseCitedNames(citedNames)
    return c.html(await citableList(findCitable(q, from, transactions), budgets, { typed: q, names }))
  })

  /** Grava o que o dono escolheu numa transação e mostra o resultado na linha dela, sem esperar a conexão ao vivo. */
  async function changeTransaction(
    c: Context,
    fields: Record<string, string | undefined>,
    decide: (current: { transaction?: StoredTransaction; accounts: Account[]; tags: Tag[] }) => Fact[],
  ) {
    const { commandId, transactionId, triage = '' } = fields
    if (!commandId || !transactionId) return c.text('Pedido incompleto.', 400)
    await ledger.perform({ commandId, transactionId }, decide)
    sendSoon(c)
    // Acorda a conexão ao vivo, que refaz as somas da tela.
    activity.report(activity.step())
    const [transaction, context] = await Promise.all([findTransaction(transactionId), readRowContext()])
    if (!transaction) return c.text('Transação não encontrada.', 404)
    // A linha da que conta em outro mês depende do mês da tela, que só a conexão ao vivo conhece.
    const row = isMoved(transaction) ? '' : transactionRow(transaction, context)
    if (!isMonth(triage)) return c.html(html`${row}${renderSheet(transaction)}`)
    const next = await nextUntagged(triage)
    if (next) return c.html(html`${row}${renderSheet(next, { month: triage })}`)
    return c.html(html`${row}${closedSheet()}${toast('Tudo tem tag neste mês.')}`)
  }
  app.post('/transactions/tag', async (c) => {
    const fields = await readFields(c)
    return changeTransaction(c, fields, ({ transaction, tags }) => setTag(tags, transaction, fields.tagId || null))
  })
  app.post('/transactions/split', async (c) => {
    const fields = await readFields(c)
    const parts = fields.undo ? [] : readParts(fields)
    return changeTransaction(c, fields, ({ transaction, tags }) => splitTransaction(tags, transaction, parts))
  })
  app.post('/transactions/month-count', async (c) => {
    const fields = await readFields(c)
    const { choice } = fields
    if (!isMonthChoice(choice)) return c.text('Pedido incompleto.', 400)
    return changeTransaction(c, fields, ({ transaction }) => setMonthChoice(transaction, choice))
  })

  app.post('/transactions/ignored-name', async (c) => {
    const fields = await readFields(c)
    const { choice } = fields
    if (!isMonthChoice(choice)) return c.text('Pedido incompleto.', 400)
    return changeTransaction(c, fields, ({ transaction, accounts }) => setNameChoice(accounts, transaction, choice))
  })
  app.post('/transactions/ignore-suggestion', async (c) => {
    const { commandId, accountId, choice } = await readFields(c)
    if (!commandId || !accountId || !isMonthChoice(choice)) return c.text('Pedido incompleto.', 400)
    const [transactions, accounts] = await Promise.all([ledger.transactions(), ledger.accounts()])
    const suggestion = suggestIgnored(transactions, accounts).find((each) => each.accountId === accountId)
    await ledger.perform({ commandId }, () => (suggestion ? answerSuggestion(suggestion, choice) : []))
    return listChanged(c, choice === 'count' ? 'Certo, continuam contando.' : 'Escondidas. Elas só pesam no que sobra.')
  })

  app.post('/transactions/budget', async (c) => {
    const fields = await readFields(c)
    return changeTransaction(c, fields, ({ transaction }) => setTransactionBudget(transaction, fields.budgetId || null))
  })

  /** O que muda a lista inteira fecha a folha, e a conexão ao vivo refaz a tela. */
  function listChanged(c: Context, message: string) {
    sendSoon(c)
    activity.report(activity.step())
    return c.html(html`${closedSheet()}${toast(message)}`)
  }
  app.get('/transactions/new', async (c) => {
    const { accounts, tags } = await readRowContext()
    return c.html(await newTransactionSheet({ accounts, tags, today: dayOf(now()) }))
  })
  app.post('/transactions/manual', async (c) => {
    const fields = await readFields(c)
    const { commandId, transactionId, accountId, flow, amount, day = '', description = '', tagId } = fields
    if (!commandId || !accountId) return c.text('Pedido incompleto.', 400)
    const size = hundredths(amount)
    if (!(size > 0) || !isDay(day) || !description.trim())
      return c.html(await manualProblem('Preencha o valor, o dia e o nome.'))
    // O ID sai do comando: repetido, ele nunca cria outra.
    const id = transactionId || 'manual-' + commandId
    const entry = { day, cents: flow === 'in' ? size : -size, description }
    const saved = await ledger.perform({ commandId, transactionId: id }, ({ transaction, accounts, tags }) => {
      const account = accounts.find((each) => each.accountId === accountId)
      const facts = saveManual({ transaction, account }, id, entry)
      if (transaction) return [...facts, ...typedDetails({ ...transaction, accountId, cents: entry.cents }, fields)]
      // Só ao criar: depois, a tag se troca na ficha.
      const tag = tags.find((each) => each.tagId === tagId)
      if (!facts.length || !tag) return facts
      return [...facts, { type: 'TagSet', transactionId: id, accountId, tagId: tag.tagId }]
    })
    if (!saved) return c.html(await manualProblem('Nada foi guardado. Feche e abra de novo para ver como está.'))
    return listChanged(c, transactionId ? 'Transação corrigida.' : 'Transação criada.')
  })
  app.post('/transactions/manual/delete', async (c) => {
    const { commandId, transactionId } = await readFields(c)
    if (!commandId || !transactionId) return c.text('Pedido incompleto.', 400)
    await ledger.perform({ commandId, transactionId }, ({ transaction }) => deleteManual(transaction))
    return listChanged(c, 'Transação apagada.')
  })
  app.post('/transactions/twin', async (c) => {
    const { commandId, transactionId, otherTransactionId, choice } = await readFields(c)
    if (!commandId || !transactionId || !otherTransactionId) return c.text('Pedido incompleto.', 400)
    const isMerging = choice === 'merge'
    const decide = isMerging ? mergeManual : keepBoth
    await ledger.perform({ commandId, transactionId, otherTransactionId }, ({ transaction, otherTransaction }) =>
      decide(transaction, otherTransaction),
    )
    return listChanged(c, isMerging ? 'Juntadas. Ficou a do banco.' : 'Certo, as duas continuam contando.')
  })

  app.get('/transactions/lost', async (c) => {
    const [stored, tags] = await Promise.all([ledger.storedTransactions(), ledger.tags()])
    return c.html(await lostSheet(findLost(stored), tags))
  })
  app.post('/transactions/lost', async (c) => {
    const { commandId, transactionId, nextId } = await readFields(c)
    if (!commandId || !transactionId) return c.text('Pedido incompleto.', 400)
    await ledger.perform(
      { commandId, transactionId, otherTransactionId: nextId || undefined },
      ({ transaction, otherTransaction }) => (nextId ? relink(transaction, otherTransaction) : acceptLoss(transaction)),
    )
    return listChanged(
      c,
      nextId ? 'Pronto, a nova ficou com as suas escolhas.' : 'Certo, o app não pergunta mais dela.',
    )
  })

  /** O que o dono digita na ficha: o nome, quanto conta e a descrição. */
  app.post('/transactions/details', async (c) => {
    const fields = await readFields(c)
    return changeTransaction(c, fields, ({ transaction }) => typedDetails(transaction, fields))
  })
  app.post('/transactions/reference-month', async (c) => {
    const fields = await readFields(c)
    const { month } = fields
    if (month && !isMonth(month)) return c.text('Mês inválido.', 400)
    return changeTransaction(c, fields, ({ transaction }) => setReferenceMonth(transaction, month || null))
  })

  app.post('/transactions/recurring', async (c) => {
    const { commandId, transactionId, recurring, from } = await readFields(c)
    if (!commandId || !transactionId) return c.text('Pedido incompleto.', 400)
    await ledger.perform({ commandId, transactionId }, ({ transaction, recurring: choices }) =>
      setRecurring(choices, transaction, Boolean(recurring)),
    )
    sendSoon(c)
    // Acorda a conexão ao vivo, que refaz a lista.
    activity.report(activity.step())
    if (from === 'suggestions')
      return c.html(
        html`${renderRecurring()}${toast(recurring ? 'Entrou nos recorrentes.' : 'Não será mais sugerido.')}`,
      )
    const content = await renderSheet(await findTransaction(transactionId))
    if (!content) return c.text('Transação não encontrada.', 404)
    return c.html(html`${content}${toast(recurring ? 'Entrou nos recorrentes.' : 'Saiu dos recorrentes.')}`)
  })

  app.get('/budget', async (c) =>
    page(c, { title: 'Orçamento', section: 'budget' }, () => renderBudget(c.req.query('month'))),
  )
  app.get('/budget/plan', async (c) =>
    page(c, { title: 'Ajustar orçamento', section: 'budget' }, () => renderPlan(c.req.query('month'))),
  )
  app.post('/budget', async (c) => {
    const fields = await readFields(c)
    const { commandId, month } = fields
    if (!commandId || !isMonth(month)) return c.text('Pedido incompleto.', 400)
    const plan = readPlan(fields)
    if (!plan) return c.html(await planProblem('As fatias precisam somar 100%, e o valor fixo, ser maior que zero.'))
    await ledger.perform({ commandId }, ({ budgets }) => setPlan(budgets, { month, currentMonth: thisMonth(), plan }))
    sendSoon(c)
    return c.html(html`${renderPlan(month)}${toast('Divisão salva.')}`)
  })

  app.get('/accounts', async (c) => page(c, { title: 'Contas', section: 'accounts' }, renderAccounts))
  app.get('/accounts/sheet', async (c) => {
    const id = c.req.query('id')
    const [accounts, names, billsOf] = await Promise.all([ledger.accounts(), ledger.bankNames(), readBills()])
    const account = accounts.find(({ accountId }) => accountId === id)
    if (!account) return c.text('Conta não encontrada.', 404)
    const { connectionId } = account
    const bank = { itemId: connectionId, chosenName: names[connectionId], accounts: [account] }
    return c.html(await accountSheet(account, billsOf(account), bank))
  })
  app.get('/bills', async (c) =>
    page(c, { title: 'Faturas', section: 'bills' }, () => renderBills(c.req.query('card'))),
  )
  app.post('/bills/days', async (c) => {
    const { commandId, accountId, closeDay, dueDay } = await readFields(c)
    if (!commandId || !accountId) return c.text('Pedido incompleto.', 400)
    await ledger.perform({ commandId }, ({ accounts }) =>
      setBillDays(
        accounts.find((each) => each.accountId === accountId),
        { closeDay: Number(closeDay), dueDay: Number(dueDay) },
      ),
    )
    sendSoon(c)
    return c.html(html`${renderBills(c.req.query('card'))}${toast('Dias da fatura salvos.')}`)
  })
  app.get('/investments', async (c) => page(c, { title: 'Investimentos', section: 'investments' }, renderInvestments))
  app.get('/investments/list', async (c) => c.html(await investmentResults(await readInvestmentsView(c))))
  app.get('/investments/sheet', async (c) => {
    const query = c.req.query()
    const due = isDueRange(query.due) ? query.due : ''
    const today = dayOf(now())
    const group = findGroup(filterInvestments(await readInvestments(), { ...NO_INVESTMENT_FILTER, due }, today), query)
    return group ? c.html(await investmentSheet(group, today, due)) : c.text('Investimento não encontrado.', 404)
  })
  app.get('/bank-logos/:connector{\\d+}', async (c) => {
    const svg = await logos.read(c.req.param('connector'))
    // Aberto direto no endereço, um SVG de fora poderia rodar um script: a CSP dele não deixa nada.
    c.header('Content-Security-Policy', "default-src 'none'; sandbox")
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('Content-Type', 'image/svg+xml')
    c.header('Cache-Control', svg ? 'max-age=86400' : 'no-store')
    return c.body(svg ?? String(await initialsLogo(c.req.query('name') ?? '')))
  })
  app.get('/tags', async (c) => page(c, { title: 'Tags', section: 'tags' }, renderTags))
  app.get('/tags/budget', async (c) => {
    const [tags, budgets] = await Promise.all([ledger.tags(), ledger.budgets()])
    const tag = tags.find(({ tagId }) => tagId === c.req.query('id'))
    if (!tag) return c.text('Tag não encontrada.', 404)
    const month = thisMonth()
    return c.html(await tagBudgetSheet({ tag, budget: budgetOfTag(budgets, tag.tagId, month), month }))
  })
  app.post('/tags/budget', async (c) => {
    const { commandId, tagId = '', budgetId = '' } = await readFields(c)
    if (!commandId) return c.text('Pedido incompleto.', 400)
    await ledger.perform({ commandId }, ({ tags, budgets }) =>
      tags.some((tag) => tag.tagId === tagId) ? setTagBudget(budgets, { tagId, budgetId, month: thisMonth() }) : [],
    )
    sendSoon(c)
    return c.html(html`${renderTags()}${closedSheet()}${toast('Orçamento da tag salvo.')}`)
  })
  app.get('/tags/new', async (c) => c.html(await newTagSheet(c.req.query('transaction'))))
  app.post('/tags', async (c) => {
    const { commandId, name = '', color, budgetId = '', transactionId } = await readFields(c)
    if (!commandId || !isTagColor(color) || !budgetWith(budgetId)) return c.text('Pedido incompleto.', 400)
    const created = await ledger.perform({ commandId, transactionId }, ({ tags, transaction }) => {
      const [tag, ...rest] = withBudget(createTag(tags, name, color), { budgetId, month: thisMonth() })
      if (tag?.type !== 'TagCreated') return []
      const { tagId } = tag
      return [tag, ...rest, ...setTag([...tags, { tagId, name, color }], transaction, tagId)]
    })
    if (!created) return c.html(await tagProblem('Escolha outro nome: este está vazio, é longo demais ou já existe.'))
    sendSoon(c)
    const transaction = transactionId && (await findTransaction(transactionId))
    if (!transaction) return c.html(html`${renderTags()}${closedSheet()}${toast('Tag criada.')}`)
    activity.report(activity.step())
    return c.html(html`${renderSheet(transaction, { isOpening: true })}${toast('Tag criada.')}`)
  })

  app.post('/sync', (c) =>
    streamFragments(
      async (show) => {
        // Com o acesso a caminho, espera: o que outro aparelho já leu do banco chega antes pelo Drive.
        await whenFree(CONNECTING, async () => {})
        if (drive && (await shouldRenewAlone({ ...deps, drive }))) return show(driveRenewal())
        await sync.run()
        await show(renderOverview(c))
      },
      (work) => c.executionCtx.waitUntil(work),
    ),
  )

  /** O botão do badge lê tudo de novo. A conexão ao vivo mostra o andamento e o que mudar, em qualquer tela. */
  app.post('/sync/now', (c) => {
    c.executionCtx.waitUntil(sync.run({ isFull: true }))
    return c.body(null, 204)
  })

  // As telas que se atualizam sozinhas. Nas outras, só o badge muda.
  const liveScreens: Record<string, Render> = {
    '/': (c) => renderOverview(c),
    '/transactions': renderTransactions,
    '/transactions/recurring': renderRecurring,
    '/budget': (c) => renderBudget(c.req.query('month')),
    '/accounts': renderAccounts,
    '/bills': (c) => renderBills(c.req.query('card')),
    '/investments': renderInvestments,
    '/tags': renderTags,
    '/settings': renderConnections,
  }
  // Só a parte que mostra onde está cada mudança. Pode ser trocada até durante uma sincronização.
  const liveLists: Record<string, Render> = {
    '/': async () => recentSection(await readRecent()),
    '/transactions': renderTransactions,
    '/settings': async () => toSendRow(await pending.read()),
  }
  app.post('/live/*', async (c) => {
    const { pathname, search } = new URL(c.req.url)
    const screen = pathname.slice('/live'.length)
    const render = liveScreens[screen]
    const renderList = liveLists[screen]
    const signals = await c.req.json<{ version?: string; revision?: string; changes?: string }>()
    const keepAlive = (work: Promise<void>) => c.executionCtx.waitUntil(work)
    // A tela é de outra versão: o HTML desta não serve para ela, nem os estilos dela para ele.
    if (signals.version !== deps.version.id)
      return streamFragments(async (show, _, reconnectIn) => {
        await show(outdatedScreen)
        reconnectIn(UPDATE_PAUSE_MS)
      }, keepAlive)
    const openedAt = now()
    const canGoOn = () => now() - openedAt < CONNECTION_MS && !deps.isUpdateWaiting()

    return streamFragments(async (show, isWatched, reconnectIn) => {
      let shownRevision = signals.revision
      let shownChanges = signals.changes
      let shownBadge = ''
      let hasAskedRenewal = false
      if (exchange && deps.isOnline() && canGoOn()) keepAlive(exchange.check())

      while (isWatched() && canGoOn()) {
        // Pedido antes de ler: um aviso dado durante a leitura também conta.
        const changed = activity.changed()
        const [revision, status] = await Promise.all([readRevision(), readSyncStatus(screen + search)])
        const isBusy = status.isRunning || status.isConnecting
        const isDue = status.canSync && status.isOnline && !isBusy && status.now >= status.nextAt
        if (isDue && isWatched() && status.now - openedAt >= LET_OVERVIEW_START_MS) {
          // Não vai ao Google renovar o acesso: isso tiraria o dono da tela no meio do uso.
          keepAlive(sync.run())
          status.isRunning = true
        }
        // Só depois de o Início ter a vez dele: ao abrir, é ele que vai ao Google.
        const canRenew =
          !hasAskedRenewal && !status.isConnecting && deps.isOnline() && now() - openedAt >= LET_OVERVIEW_START_MS
        if (canRenew && isWatched() && (await isHiddenRenewalDue(deps))) {
          hasAskedRenewal = true
          await show(hiddenRenewal(now()))
        }
        const changesKey = status.drive?.changes?.key ?? ''
        if (!status.isRunning && revision !== shownRevision) {
          if (render) await show(await render(c))
          shownRevision = revision
        } else if (changesKey !== shownChanges && renderList) await show(await renderList(c))
        shownChanges = changesKey
        const badge = await syncBadge(status, shownRevision)
        if (String(badge) !== shownBadge) await show(badge)
        shownBadge = String(badge)
        await Promise.race([changed, new Promise((resolve) => setTimeout(resolve, TICK_MS))])
      }
      reconnectIn(deps.isUpdateWaiting() ? UPDATE_PAUSE_MS : LIVE_RETRY_MS)
    }, keepAlive)
  })

  app.get('/credential', async (c) => c.html(await keySheet(Boolean(await readCredential(secrets)))))
  app.post('/credential', async (c) => {
    const { clientId = '', clientSecret = '' } = await readFields(c)
    const key = { clientId: clientId.trim(), clientSecret: clientSecret.trim() }
    if (!key.clientId || !key.clientSecret) return c.html(await keyProblem('Preencha os dois campos.'))
    try {
      await bank.authenticate(key)
    } catch (error) {
      return c.html(await keyProblem(sentence(error)))
    }
    // Lida depois da conferência, que demora: os bancos podem ter mudado nesse meio-tempo.
    const itemIds = (await readCredential(secrets))?.itemIds ?? []
    await saveCredential(secrets, { ...key, itemIds })
    if (itemIds.length) {
      // Se a anterior tinha sido recusada, o aviso sai assim que os bancos forem lidos.
      c.executionCtx.waitUntil(sync.run())
      return c.html(html`${renderBanks()}${closedSheet()}${toast('Chave do Pluggy trocada.')}`)
    }
    return c.html(html`${renderBanks()}${newBankSheet()}${toast('Pluggy conectado. Falta adicionar um banco.')}`)
  })
  app.post('/credential/forget', async (c) => {
    await Promise.all([forgetCredential(secrets), bank.forgetSession()])
    return c.html(
      html`${renderBanks()}${closedSheet()}${toast('Desconectado. Suas contas e transações continuam aqui.')}`,
    )
  })

  app.get('/banks/new', async (c) => c.html(await newBankSheet()))
  app.post('/banks', async (c) => {
    const itemId = ((await readFields(c)).itemId ?? '').trim()
    if (!itemId) return c.html(await bankProblem('Cole o Item ID.'))
    const before = await readCredential(secrets)
    if (!before) return c.html(await bankProblem('Conecte o Pluggy primeiro.'))
    if (before.itemIds.includes(itemId)) return c.html(await bankProblem('Este banco já está no app.'))
    let institution: string
    try {
      institution = (await bank.open(before, itemId)).institution
    } catch (error) {
      return c.html(await bankProblem(sentence(error)))
    }
    // Lida depois da conferência, que demora: a chave pode ter mudado ou saído nesse meio-tempo.
    const credential = await readCredential(secrets)
    if (!credential) return c.html(await bankProblem('Conecte o Pluggy primeiro.'))
    await saveCredential(secrets, { ...credential, itemIds: [...new Set([...credential.itemIds, itemId])] })
    c.executionCtx.waitUntil(readNewBank(itemId))
    return c.html(html`${renderBanks()}${closedSheet()}${toast(`${institution} adicionado. Lendo as contas…`)}`)
  })
  app.post('/banks/sheet', async (c) => {
    const { itemId } = await readFields(c)
    const connection = (await readBanks()).connections.find((each) => each.itemId === itemId)
    return connection ? c.html(await bankSheet(connection)) : c.text('Banco não encontrado.', 404)
  })
  /** O nome do banco e os das contas e cartões que vieram no pedido, cada um no campo com o ID dela. */
  app.post('/banks/names', async (c) => {
    const { commandId, itemId, bankName: typed = '', ...typedNames } = await readFields(c)
    if (!commandId || !itemId) return c.text('Pedido incompleto.', 400)
    await ledger.perform({ commandId }, ({ accounts, bankNames }) => {
      const ofBank = accounts.filter(({ connectionId }) => connectionId === itemId)
      return [
        ...nameBank(bankNames, { connectionId: itemId, automatic: ofBank[0]?.institution, typed }),
        // A que não tem campo na folha não muda.
        ...ofBank.flatMap((account) => {
          const name = typedNames[accountNameField(account)]
          return name === undefined ? [] : nameAccount(account, name)
        }),
      ]
    })
    return listChanged(c, 'Nomes guardados.')
  })
  app.post('/banks/remove', async (c) => {
    const { itemId } = await readFields(c)
    const credential = await readCredential(secrets)
    if (credential)
      await saveCredential(secrets, { ...credential, itemIds: credential.itemIds.filter((each) => each !== itemId) })
    return c.html(
      html`${renderBanks()}${closedSheet()}${toast('Banco removido. As transações que já vieram continuam aqui.')}`,
    )
  })

  app.post('/carry-start', async (c) => {
    const { commandId, month } = await readFields(c)
    if (!commandId || !isMonth(month)) return c.text('Pedido incompleto.', 400)
    await ledger.perform({ commandId }, ({ budgets }) => setCarryStart(budgets, month, thisMonth()))
    sendSoon(c)
    return c.html(html`${carrySettings(await readCarryStart())}${toast('Começo da sobra salvo.')}`)
  })

  app.post('/look', async (c) => {
    const { look: asked } = await readFields(c)
    const look = LOOKS.find((each) => each === asked)
    if (!look) return c.text('Aparência desconhecida.', 400)
    await preferences.saveLook(look)
    return c.html(html`${lookSettings(look)}${themeColors(look)}`)
  })

  app.get('/version', async (c) => c.html(await versionStatus(deps.version, await deps.latestVersion())))
  app.post('/version/update', async (c) => {
    const updating = await deps.updateApp().then(
      () => true,
      () => false,
    )
    return c.html(await (updating ? versionUpdating() : versionStatus(deps.version, undefined)))
  })

  app.get('/erase', async (c) => c.html(await eraseSheet()))
  app.post('/erase', async (c) => {
    // Sem sincronização nem troca junto, nada regrava o que acabou de sair.
    const erased = await sync.unlessRunning(() => (exchange ? exchange.whenIdle(deps.eraseDevice) : deps.eraseDevice()))
    if (!erased)
      return c.html(await eraseProblem('O app está sincronizando. Nada foi apagado: tente de novo quando terminar.'))
    const look = await preferences.look()
    return c.html(
      html`${renderConnections()}${lookSettings(look)}${themeColors(look)}${erasedSheet()}${toast('Tudo foi apagado deste aparelho.')}`,
    )
  })

  if (drive && exchange) {
    const driveDeps = { drive, driveReports, secrets, now }
    app.get('/drive/connect', async (c) => {
      c.header('Cache-Control', 'no-store')
      return c.redirect(
        await startLogin(driveDeps, {
          silent: c.req.query('silent') === '1',
          choose: c.req.query('choose') === '1',
          returnTo: screenAt(c.req.query('from')),
        }),
      )
    })
    // Endereço autorizado no Google Cloud: mudar aqui exige mudar lá.
    app.get('/drive', (c) =>
      page(c, { title: 'Google Drive', section: 'settings', isLive: false, isFramed: true }, driveCallback),
    )
    app.get('/drive/renew', async (c) => {
      c.header('Cache-Control', 'no-store')
      const url = await startHiddenRenewal(driveDeps)
      return url ? c.redirect(url) : c.body(null, 204)
    })
    /** Segue sozinha depois de o dono voltar à tela dele. O badge a mostra, menos na renovação escondida. */
    const connect = async (granted: NonNullable<LoginAnswer['granted']>, isHidden = false) => {
      const finish = () => exchange.whenIdle(() => connectDrive(driveDeps, granted))
      if (isHidden) await finish()
      else {
        const connecting = whenFree(CONNECTING, finish)
        activity.report()
        await connecting.finally(() => activity.report())
      }
      await exchange.check()
    }
    app.post('/drive/token', async (c) => {
      const answer = await c.req.text()
      const login = await readAnswer(driveDeps, answer)
      if (!login) return c.text('Esta resposta do Google não corresponde a um pedido deste app.', 400)
      const { returnTo = '/settings', isHidden, problem, granted } = login
      if (granted) c.executionCtx.waitUntil(connect(granted, isHidden))
      else if (!isHidden) await exchange.whenIdle(() => keepLoginProblem(driveDeps, problem))
      // A sincronização parou para renovar o acesso: o Início a recomeça, mesmo se o Google recusou.
      // As outras telas trocam com o Drive assim que abrem.
      if (returnTo === '/') await sync.resumeOnOpen()
      return c.text(returnTo)
    })
    app.post('/drive/disconnect', async (c) => {
      await exchange.whenIdle(() => disconnectDrive(secrets, driveReports))
      return c.html(html`${renderDrive()}${closedSheet()}${toast('Drive desconectado deste aparelho.')}`)
    })
    app.get('/drive/switch', async (c) => c.html(await switchDriveSheet()))
    app.get('/drive/leave', async (c) => c.html(await leaveDriveSheet((await pending.read())?.waiting.length ?? 0)))
    app.get('/drive/folder', async (c) => {
      const token = await readToken(deps)
      const url = token && (await drive.folderUrl(token).catch(() => undefined))
      if (url) return c.redirect(url)
      const reason = token
        ? 'O app não achou a pasta. Ela aparece depois da primeira troca com o Drive, e abrir precisa de internet.'
        : 'O acesso ao Google venceu. Renove nos Ajustes e abra a pasta de novo.'
      return page(c, { title: 'Pasta no Drive', section: 'settings', isLive: false }, () => missingFolder(reason))
    })
    app.post('/drive/sync', async (c) => {
      await exchange.run()
      const hasProblem = (await driveReports.last())?.problem
      return c.html(html`${renderDrive()}${hasProblem ? '' : toast('Este aparelho e o Drive estão iguais.')}`)
    })
  }

  app.get('/export', async (c) => {
    c.header('Content-Disposition', `attachment; filename="open-financial-${dayOf(now())}.json"`)
    c.header('Cache-Control', 'no-store')
    // Os trechos antes: o evento gravado entre as duas leituras fica fora, em vez de parecer que falta.
    const held = await ledger.heldSpans()
    return c.json(writeExport(await ledger.events(), held))
  })
  app.get('/import', async (c) => c.html(await importSheet()))
  /** O arquivo escolhido, já conferido, e quantos eventos dele não estão aqui. */
  async function readImport(c: Context) {
    const chosen = (await c.req.formData()).get('file')
    if (!(chosen instanceof File)) return { problem: 'Escolha um arquivo.' }
    const parsed = parseExport(await chosen.text())
    if ('problem' in parsed) return parsed
    const known = new Set((await ledger.events()).map(({ id }) => id))
    const ids = new Set(parsed.files.flatMap(({ events }) => events.map(({ id }) => id)))
    return { files: parsed.files, total: ids.size, fresh: [...ids].filter((id) => !known.has(id)).length }
  }
  app.post('/import/check', async (c) => {
    const found = await readImport(c)
    return c.html(await ('problem' in found ? importProblem(found.problem) : importSummary(found)))
  })
  app.post('/import', async (c) => {
    const found = await readImport(c)
    if ('problem' in found) return c.html(await importProblem(found.problem))
    await ledger.receive(found.files)
    sendSoon(c)
    activity.report(activity.step())
    return c.html(html`${carrySettings(await readCarryStart())}${closedSheet()}${toast('Arquivo importado.')}`)
  })

  if (readDevCredential) {
    app.post('/dev/credential', async (c) => {
      const credential = await readDevCredential()
      if (!credential || !isComplete(credential))
        return c.html(await renderBanks('Preencha os dados do Pluggy no .env e rode pnpm dev de novo.'))
      try {
        await bank.authenticate(credential)
      } catch (error) {
        return c.html(await renderBanks(sentence(error)))
      }
      await saveCredential(secrets, credential)
      return c.html(html`${renderBanks()}${toast('Guardado. Abra o Início para sincronizar.')}`)
    })
  }

  app.notFound((c) =>
    page(
      c,
      { title: 'Não encontrada', section: 'overview', status: 404 },
      () =>
        html`<main class="${mainClass}"><h1>Esta página não existe</h1><p class="mt-4"><a class="button" href="/">Ir para o Início</a></p></main>`,
    ),
  )
  return app
}
