import { applyToBudgets, type Budgets, NO_BUDGETS } from '../domain/budgets.ts'
import { markClosingMonths } from '../domain/card-bills.ts'
import { applyToBankNames, type BankNames } from '../domain/chosen-names.ts'
import { joinSpans, type Span } from '../domain/event-file.ts'
import type { Fact, LedgerEvent } from '../domain/events.ts'
import { markIgnoredNames } from '../domain/ignored-names.ts'
import { applyToInvestments, type Investments } from '../domain/investments.ts'
import { markTwins } from '../domain/manual.ts'
import { markOwnMovements } from '../domain/own-movements.ts'
import type { DriveReport, DriveReports, Ledger, SyncReport, SyncReports } from '../domain/ports.ts'
import { applyToAccount, applyToTags, applyToTransaction, project, type Transaction } from '../domain/projection.ts'
import { applyToRecurring, type RecurringChoices } from '../domain/recurring.ts'
import { allTags, type CreatedTag } from '../domain/tags.ts'
import { database, readValue, writeValue } from './db.ts'

// O que já chegou dos outros. Os números de um aparelho saltam quando ele recebe eventos, então
// um salto entre eventos guardados não diz se falta algo: só o trecho do arquivo diz.
const RECEIVED = 'drive.received'
type ReceivedSpans = Record<string, Span[]>

/** Os números dos eventos que o aparelho criou, em ordem. Lê só as chaves, que são leves. */
async function clocksOf(device: string) {
  // O ponto e vírgula vem logo depois dos dois-pontos: o intervalo pega só as chaves do aparelho.
  const keys = await (await database()).getAllKeys('events', IDBKeyRange.bound(device + ':', device + ';'))
  // A chave é texto e ordenaria 10 antes de 9.
  return keys.map((key) => Number(key.slice(device.length + 1))).sort((a, b) => a - b)
}

const INVESTMENTS = 'investments'
// As tags criadas pelo dono, os nomes que ele deu aos bancos, os orçamentos, os gastos recorrentes e os últimos comandos dele.
const TAGS = 'tags'
const BANK_NAMES = 'bank.names'
const BUDGETS = 'budgets'
const RECURRING = 'recurring'
const COMMANDS = 'commands'
// A repetição chega segundos depois: não é preciso lembrar de todos para sempre.
const COMMANDS_KEPT = 100

const openForWriting = async () =>
  (await database()).transaction(['values', 'events', 'accounts', 'transactions'], 'readwrite')
type WriteTransaction = Awaited<ReturnType<typeof openForWriting>>

/** Dá aos fatos um lugar no histórico deste aparelho. */
async function append(tx: WriteTransaction, facts: Fact[]) {
  if (!facts.length) return
  const values = tx.objectStore('values')
  const device = ((await values.get('device.id')) as string | undefined) ?? crypto.randomUUID()
  let clock = ((await values.get('clock')) as number | undefined) ?? 0
  for (const fact of facts) {
    clock++
    tx.objectStore('events').add({ ...fact, id: `${device}:${clock}`, device, clock, version: 1 } satisfies LedgerEvent)
  }
  values.put(device, 'device.id')
  values.put(clock, 'clock')
}

export const ledger: Ledger = {
  async record(accountId, decide) {
    // Só o IndexedDB pode ser esperado aqui dentro: qualquer outra espera encerra a transação.
    const tx = await openForWriting()
    const accounts = tx.objectStore('accounts')
    const transactions = tx.objectStore('transactions')
    let account = await accounts.get(accountId)
    const known = new Map((await transactions.index('byAccount').getAll(accountId)).map((t) => [t.transactionId, t]))

    const facts = decide({ account, transactions: [...known.values()] })
    await append(tx, facts)
    const changed = new Map<string, Transaction>()
    for (const fact of facts) {
      if (!('transactionId' in fact)) {
        account = applyToAccount(account, fact)
        continue
      }
      const transaction = applyToTransaction(changed.get(fact.transactionId) ?? known.get(fact.transactionId), fact)
      if (transaction) changed.set(fact.transactionId, transaction)
    }
    if (facts.length && account) accounts.put(account)
    for (const transaction of changed.values()) transactions.put(transaction)
    await tx.done
    return facts.length
  },

  async recordInvestments(decide) {
    // Como em `record`, só o IndexedDB pode ser esperado aqui dentro.
    const tx = await openForWriting()
    const values = tx.objectStore('values')
    const current = ((await values.get(INVESTMENTS)) as Investments | undefined) ?? {}
    const facts = decide(current)
    await append(tx, facts)
    if (facts.length) values.put(facts.reduce(applyToInvestments, current), INVESTMENTS)
    await tx.done
    return facts.length
  },

  async perform({ commandId, transactionId, otherTransactionId }, decide) {
    // Como em `record`, só o IndexedDB pode ser esperado aqui dentro.
    const tx = await openForWriting()
    const values = tx.objectStore('values')
    const transactions = tx.objectStore('transactions')
    const commands = ((await values.get(COMMANDS)) as string[] | undefined) ?? []
    if (commands.includes(commandId)) return true
    let tags = ((await values.get(TAGS)) as CreatedTag[] | undefined) ?? []
    let bankNames = ((await values.get(BANK_NAMES)) as BankNames | undefined) ?? {}
    let budgets = ((await values.get(BUDGETS)) as Budgets | undefined) ?? NO_BUDGETS
    let recurring = ((await values.get(RECURRING)) as RecurringChoices | undefined) ?? {}
    const transaction = transactionId ? await transactions.get(transactionId) : undefined
    const otherTransaction = otherTransactionId ? await transactions.get(otherTransactionId) : undefined
    const changed = new Map(
      [transaction, otherTransaction].flatMap((each) => (each ? [[each.transactionId, each]] : [])),
    )
    const accountStore = tx.objectStore('accounts')
    const accounts = new Map((await accountStore.getAll()).map((each) => [each.accountId, each]))

    const facts = decide({
      transaction,
      otherTransaction,
      accounts: [...accounts.values()],
      tags: allTags(tags),
      bankNames,
      budgets,
      recurring,
    })
    if (!facts.length) return false
    await append(tx, facts)
    for (const fact of facts) {
      tags = applyToTags(tags, fact)
      bankNames = applyToBankNames(bankNames, fact)
      budgets = applyToBudgets(budgets, fact)
      recurring = applyToRecurring(recurring, fact)
      if ('transactionId' in fact) {
        const next = applyToTransaction(changed.get(fact.transactionId), fact)
        if (next) changed.set(fact.transactionId, next)
      } else if ('accountId' in fact) {
        const next = applyToAccount(accounts.get(fact.accountId), fact)
        if (next) accounts.set(fact.accountId, next)
      }
    }
    for (const each of accounts.values()) accountStore.put(each)
    for (const each of changed.values()) transactions.put(each)
    values.put(tags, TAGS)
    values.put(bankNames, BANK_NAMES)
    values.put(budgets, BUDGETS)
    values.put(recurring, RECURRING)
    values.put([...commands, commandId].slice(-COMMANDS_KEPT), COMMANDS)
    await tx.done
    return true
  },

  tags: async () => allTags((await readValue<CreatedTag[]>(TAGS)) ?? []),
  transaction: async (transactionId) => (await database()).get('transactions', transactionId),
  accounts: async () => (await database()).getAll('accounts'),
  bankNames: async () => (await readValue<BankNames>(BANK_NAMES)) ?? {},
  investments: async () => (await readValue<Investments>(INVESTMENTS)) ?? {},
  budgets: async () => (await readValue<Budgets>(BUDGETS)) ?? NO_BUDGETS,
  recurring: async () => (await readValue<RecurringChoices>(RECURRING)) ?? {},

  storedTransactions: async () => (await database()).getAll('transactions'),

  async transactions() {
    const db = await database()
    const [found, accounts] = await Promise.all([db.getAllFromIndex('transactions', 'byDay'), db.getAll('accounts')])
    const shown = markClosingMonths(found.filter(({ removed }) => !removed).reverse(), accounts)
    // Depois das transferências: a outra ponta de uma que nunca conta ainda precisa achar o par.
    return markTwins(markIgnoredNames(markOwnMovements(shown, accounts), accounts))
  },

  events: async () => (await database()).getAll('events'),
  size: async () => (await database()).count('events'),

  ownDevice: () => readValue<string>('device.id'),

  async heldSpans() {
    const held = new Map(Object.entries((await readValue<ReceivedSpans>(RECEIVED)) ?? {}))
    const device = await ledger.ownDevice()
    const through = device && (await clocksOf(device)).at(-1)
    if (device && through) held.set(device, [{ after: 0, through }])
    return held
  },

  async eventsOf(device, { after, through }, limit) {
    const wanted = (await clocksOf(device)).filter((clock) => clock > after && clock <= through).slice(0, limit)
    const { store } = (await database()).transaction('events')
    const found = await Promise.all(wanted.map((clock) => store.get(device + ':' + clock)))
    return found.filter((event) => event !== undefined)
  },

  async receive(files) {
    // Como em `record`, só o IndexedDB pode ser esperado aqui dentro.
    const tx = await openForWriting()
    const values = tx.objectStore('values')
    const events = tx.objectStore('events')
    const history = new Map((await events.getAll()).map((event) => [event.id, event]))
    const received = ((await values.get(RECEIVED)) as ReceivedSpans | undefined) ?? {}
    let clock = ((await values.get('clock')) as number | undefined) ?? 0

    const fresh: LedgerEvent[] = []
    for (const { device, span, events: incoming } of files) {
      received[device] = joinSpans([...(received[device] ?? []), span])
      for (const event of incoming) {
        if (history.has(event.id)) continue
        history.set(event.id, event)
        fresh.push(event)
        events.add(event)
        // O próximo evento daqui vem depois de tudo o que este aparelho já viu.
        clock = Math.max(clock, event.clock)
      }
    }
    if (fresh.length) {
      // Um evento recebido pode ser anterior aos daqui, então não basta aplicá-lo por cima.
      const { accounts, transactions, tags, bankNames, budgets, recurring, investments } = project(history.values())
      for (const id of new Set(fresh.flatMap((event) => ('accountId' in event ? [event.accountId] : [])))) {
        const account = accounts.get(id)
        if (account) tx.objectStore('accounts').put(account)
      }
      for (const id of new Set(fresh.flatMap((event) => ('transactionId' in event ? [event.transactionId] : [])))) {
        const transaction = transactions.get(id)
        if (transaction) tx.objectStore('transactions').put(transaction)
      }
      values.put(tags, TAGS)
      values.put(bankNames, BANK_NAMES)
      values.put(budgets, BUDGETS)
      values.put(recurring, RECURRING)
      values.put(investments, INVESTMENTS)
      values.put(clock, 'clock')
    }
    values.put(received, RECEIVED)
    await tx.done
  },
}

export const syncReports: SyncReports = {
  last: () => readValue<SyncReport>('sync.last'),
  save: (report) => writeValue('sync.last', report),
}

export const driveReports: DriveReports = {
  last: () => readValue<DriveReport>('drive.last'),
  save: (report) => writeValue('drive.last', report),
}
