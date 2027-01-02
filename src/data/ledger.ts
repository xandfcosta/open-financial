import { joinSpans, type Span } from '../domain/event-file.ts'
import type { Fact, LedgerEvent } from '../domain/events.ts'
import { markTransactions } from '../domain/marks.ts'
import type { DriveReport, DriveReports, Ledger, SyncReport, SyncReports } from '../domain/ports.ts'
import { applyFacts, NO_PROJECTION, type Projection, project } from '../domain/projection.ts'
import { allTags } from '../domain/tags.ts'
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

// Os últimos comandos do dono.
const COMMANDS = 'commands'
// A repetição chega segundos depois: não é preciso lembrar de todos para sempre.
const COMMANDS_KEPT = 100

const openForWriting = async () =>
  (await database()).transaction(['values', 'events', 'accounts', 'transactions'], 'readwrite')
type WriteTransaction = Awaited<ReturnType<typeof openForWriting>>

/** Dá aos fatos um lugar no histórico deste aparelho. */
async function append(tx: WriteTransaction, facts: Fact[]) {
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

/** O que a projeção tem além das contas e das transações, que têm tabelas próprias. */
type Values = Omit<Projection, 'accounts' | 'transactions'>
/** A chave de cada um no banco local. Está gravada nos aparelhos: não muda. */
const VALUE_KEYS: Record<keyof Values, string> = {
  tags: 'tags',
  bankNames: 'bank.names',
  budgets: 'budgets',
  recurring: 'recurring',
  investments: 'investments',
}
const VALUE_NAMES = Object.keys(VALUE_KEYS) as (keyof Values)[]
const readPart = async <Name extends keyof Values>(name: Name) =>
  (await readValue<Values[Name]>(VALUE_KEYS[name])) ?? NO_PROJECTION[name]

/** O que está gravado, sem as transações: são muitas, e `save` lê as que precisa. */
async function readProjection(tx: WriteTransaction): Promise<Projection> {
  const [accounts, ...values] = await Promise.all([
    tx.objectStore('accounts').getAll(),
    ...VALUE_NAMES.map((name) => tx.objectStore('values').get(VALUE_KEYS[name])),
  ])
  const known = VALUE_NAMES.map((name, i) => [name, values[i] ?? NO_PROJECTION[name]])
  return {
    ...(Object.fromEntries(known) as Values),
    accounts: new Map(accounts.map((account) => [account.accountId, account])),
    transactions: new Map(),
  }
}

const accountsIn = (facts: Fact[]) => new Set(facts.flatMap((fact) => ('accountId' in fact ? [fact.accountId] : [])))
const transactionsIn = (facts: Fact[]) =>
  new Set(facts.flatMap((fact) => ('transactionId' in fact ? [fact.transactionId] : [])))

/** Grava o que os fatos tocaram: o resto da projeção continua como está no banco. */
function writeProjection(tx: WriteTransaction, projection: Projection, facts: Fact[]) {
  for (const id of accountsIn(facts)) {
    const account = projection.accounts.get(id)
    if (account) tx.objectStore('accounts').put(account)
  }
  for (const id of transactionsIn(facts)) {
    const transaction = projection.transactions.get(id)
    if (transaction) tx.objectStore('transactions').put(transaction)
  }
  for (const name of VALUE_NAMES) tx.objectStore('values').put(projection[name], VALUE_KEYS[name])
}

/** Põe os fatos no histórico e na projeção, na mesma transação do banco. */
async function save(tx: WriteTransaction, current: Projection, facts: Fact[]) {
  await append(tx, facts)
  const cited = await Promise.all([...transactionsIn(facts)].map((id) => tx.objectStore('transactions').get(id)))
  const transactions = new Map(cited.flatMap((each) => (each ? [[each.transactionId, each]] : [])))
  writeProjection(tx, applyFacts({ ...current, transactions }, facts), facts)
}

export const ledger: Ledger = {
  async record(accountId, decide) {
    // Só o IndexedDB pode ser esperado aqui dentro: qualquer outra espera encerra a transação.
    const tx = await openForWriting()
    const current = await readProjection(tx)
    const transactions = await tx.objectStore('transactions').index('byAccount').getAll(accountId)
    const facts = decide({ account: current.accounts.get(accountId), transactions })
    if (facts.length) await save(tx, current, facts)
    await tx.done
    return facts.length
  },

  async recordInvestments(decide) {
    // Como em `record`, só o IndexedDB pode ser esperado aqui dentro.
    const tx = await openForWriting()
    const current = await readProjection(tx)
    const facts = decide(current.investments)
    if (facts.length) await save(tx, current, facts)
    await tx.done
    return facts.length
  },

  async perform({ commandId, transactionId, otherTransactionId }, decide) {
    // Como em `record`, só o IndexedDB pode ser esperado aqui dentro.
    const tx = await openForWriting()
    const values = tx.objectStore('values')
    const commands = ((await values.get(COMMANDS)) as string[] | undefined) ?? []
    if (commands.includes(commandId)) return true
    const find = async (id: string | undefined) => (id ? tx.objectStore('transactions').get(id) : undefined)
    const transaction = await find(transactionId)
    const otherTransaction = await find(otherTransactionId)
    const current = await readProjection(tx)

    const { tags, bankNames, budgets, recurring } = current
    const accounts = [...current.accounts.values()]
    const facts = decide({
      transaction,
      otherTransaction,
      accounts,
      tags: allTags(tags),
      bankNames,
      budgets,
      recurring,
    })
    if (!facts.length) return false
    await save(tx, current, facts)
    values.put([...commands, commandId].slice(-COMMANDS_KEPT), COMMANDS)
    await tx.done
    return true
  },

  tags: async () => allTags(await readPart('tags')),
  transaction: async (transactionId) => (await database()).get('transactions', transactionId),
  accounts: async () => (await database()).getAll('accounts'),
  bankNames: () => readPart('bankNames'),
  investments: () => readPart('investments'),
  budgets: () => readPart('budgets'),
  recurring: () => readPart('recurring'),

  storedTransactions: async () => (await database()).getAll('transactions'),

  async transactions() {
    const db = await database()
    const [found, accounts] = await Promise.all([db.getAllFromIndex('transactions', 'byDay'), db.getAll('accounts')])
    return markTransactions(found.reverse(), accounts)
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
      writeProjection(tx, project(history.values()), fresh)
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
