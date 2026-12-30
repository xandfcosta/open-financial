import { budgetWith } from '../domain/budgets.ts'
import { type OwnerChange, ownerChanges } from '../domain/changes.ts'
import { nameOf } from '../domain/edits.ts'
import { missingSpans, type Span } from '../domain/event-file.ts'
import type { DriveReports, Ledger, Secrets } from '../domain/ports.ts'
import { deliveredSpans, driveStatus } from './drive.ts'
import { monthLabel } from './format.ts'

// Por quanto tempo a tela confirma que a mudança chegou ao Drive.
const CONFIRM_MS = 4000

/** Uma mudança do dono, pronta para a tela. */
export type Change = {
  /** O ID do evento. */
  id: string
  clock: number
  title: string
  what: string
  transactionId?: string
  day?: string
}
/** `local`: o acesso ao Google venceu, e a mudança só sai daqui depois de renovar. */
export type WaitingState = 'waiting' | 'sending' | 'local'
export type ChangeState = WaitingState | 'arrived'
export type PendingChanges = {
  state: WaitingState
  /** As que ainda não estão no Drive, da mais nova para a mais antiga. */
  waiting: Change[]
  /** A situação de cada transação mudada. As que não aparecem aqui não têm o que mostrar. */
  marks: Map<string, ChangeState>
  /** Muda sempre que algo acima muda. */
  key: string
}
type PendingDeps = {
  ledger: Ledger
  driveReports: DriveReports
  secrets: Secrets
  isSending: () => boolean
  now: () => number
}

/**
 * O que o dono mudou e ainda não está no Drive. Sai da comparação entre o histórico e o que se viu
 * lá, então não se perde se o navegador encerrar o app. A memória só evita refazer a conta e
 * guarda a confirmação, que dura segundos.
 */
export function createPending({ ledger, driveReports, secrets, isSending, now }: PendingDeps) {
  let last: { key: string; waiting: Change[] } | undefined
  let confirmed: { until: number; transactionIds: string[] } = { until: 0, transactionIds: [] }

  async function describe(change: OwnerChange): Promise<Change> {
    const { id, clock } = change
    if (change.type === 'TagCreated') return { id, clock, title: change.name, what: 'Tag nova' }
    if (change.type === 'BankNamed')
      return { id, clock, title: change.name ?? 'Nome automático', what: 'Nome do banco' }
    if (change.type === 'RecurrenceSet')
      return { id, clock, title: change.description, what: change.recurring ? 'Recorrente' : 'Não é recorrente' }
    if (change.type === 'IgnoredNameSet')
      return { id, clock, title: change.description, what: change.ignored ? 'Nunca conta no mês' : 'Conta no mês' }
    if (change.type === 'NameHidden') return { id, clock, title: change.description, what: 'Só esconder' }
    if (change.type === 'CarryStartSet') return { id, clock, title: monthLabel(change.month), what: 'Começo da sobra' }
    if (change.type === 'BudgetPlanSet')
      return { id, clock, title: monthLabel(change.month), what: 'Divisão do orçamento' }
    if (change.type === 'CardBillDaysSet' || change.type === 'AccountNamed') {
      const account = (await ledger.accounts()).find(({ accountId }) => accountId === change.accountId)
      const title = account?.chosenName ?? account?.name ?? 'Conta'
      if (change.type === 'CardBillDaysSet')
        return { id, clock, title, what: `Fatura: fecha dia ${change.closeDay}, vence dia ${change.dueDay}` }
      const kind = account?.kind === 'credit' ? 'do cartão' : 'da conta'
      return { id, clock, title, what: change.name === null ? `Nome ${kind}: o do banco` : `Nome ${kind}` }
    }
    const tags = await ledger.tags()
    if (change.type === 'TagBudgetSet') {
      const title = tags.find(({ tagId }) => tagId === change.tagId)?.name ?? 'Tag'
      return { id, clock, title, what: 'Orçamento da tag: ' + (budgetWith(change.budgetId)?.name ?? 'outro') }
    }
    const { transactionId } = change
    const transaction = await ledger.transaction(transactionId)
    const describeChoice = () => {
      if (change.type === 'MonthCountSet') return change.counts ? 'Conta no mês' : 'Não conta no mês'
      if (change.type === 'TransactionHidden') return 'Só escondida'
      if (change.type === 'TransactionBudgetSet')
        return 'Orçamento: ' + (budgetWith(change.budgetId ?? undefined)?.name ?? 'o da tag')
      if (change.type === 'CountedAmountSet') return change.cents === null ? 'Conta inteira' : 'Conta só uma parte'
      if (change.type === 'TransactionNoteSet') return change.note === null ? 'Sem descrição' : 'Descrição'
      if (change.type === 'TransactionRenamed') return change.name === null ? 'Nome do banco' : 'Nome novo'
      if (change.type === 'ReferenceMonthSet')
        return change.month === null ? 'Conta no mês do dia' : 'Conta em ' + monthLabel(change.month).toLowerCase()
      if (change.type === 'ManualTransactionRecorded') return 'Criada ou corrigida por você'
      if (change.type === 'ManualTransactionDeleted') return 'Apagada'
      if (change.type === 'TransactionsMerged') return 'Juntada com a que você criou'
      if (change.type === 'TwinDismissed') return 'Não é repetida'
      if (change.type === 'TransactionLossAccepted') return 'Não voltou do banco'
      if (change.type === 'TransactionSplit')
        return change.parts.length ? `Dividida entre ${change.parts.length + 1} tags` : 'Sem divisão'
      const tag = tags.find(({ tagId }) => tagId === change.tagId)
      return tag ? 'Tag: ' + tag.name : 'Sem tag'
    }
    return {
      id,
      clock,
      title: transaction ? nameOf(transaction) : 'Transação',
      what: describeChoice(),
      transactionId,
      day: transaction?.day,
    }
  }

  async function refresh(key: string, delivered: Map<string, Span[]>) {
    const missing = [...(await ledger.heldSpans())].flatMap(([device, spans]) =>
      missingSpans(delivered.get(device) ?? [], spans).map((span) => ledger.eventsOf(device, span, Infinity)),
    )
    const events = (await Promise.all(missing)).flat()
    const waiting = await Promise.all(ownerChanges(events).map(describe))
    const stillHere = new Set(events.map((event) => event.id))
    const arrived = (last?.waiting ?? []).filter((change) => !stillHere.has(change.id))
    if (arrived.length)
      confirmed = { until: now() + CONFIRM_MS, transactionIds: arrived.flatMap((change) => change.transactionId ?? []) }
    last = { key, waiting }
    return waiting
  }

  return {
    /** Ausente sem o Drive conectado: aí não há o que esperar. */
    async read(): Promise<PendingChanges | undefined> {
      const [status, size, report] = await Promise.all([
        driveStatus({ secrets, now }),
        ledger.size(),
        driveReports.last(),
      ])
      if (!status.connected) {
        last = undefined
        return
      }
      const delivered = deliveredSpans(report)
      const key = size + JSON.stringify(delivered)
      const waiting = last?.key === key ? last.waiting : await refresh(key, new Map(delivered))

      let state: WaitingState = isSending() ? 'sending' : 'waiting'
      if (status.expired) state = 'local'
      const isConfirming = now() < confirmed.until
      const marks = new Map<string, ChangeState>()
      if (isConfirming) for (const id of confirmed.transactionIds) marks.set(id, 'arrived')
      for (const { transactionId } of waiting) if (transactionId) marks.set(transactionId, state)
      return {
        state,
        waiting,
        marks,
        key: [state, waiting.length, waiting[0]?.clock ?? 0, isConfirming ? confirmed.until : 0].join('-'),
      }
    },
  }
}
