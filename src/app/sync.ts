import { monthAt } from '../domain/day.ts'
import { newInvestments } from '../domain/investments.ts'
import {
  type Bank,
  BankKeyRefused,
  type ConnectionReport,
  type Ledger,
  type Secrets,
  type SyncReport,
  type SyncReports,
} from '../domain/ports.ts'
import { reconcile } from '../domain/reconcile.ts'
import type { Activity } from './activity.ts'
import { readCredential } from './credential.ts'
import type { Exchange } from './exchange.ts'
import { isHeld, unlessBusy, whenFree } from './locks.ts'

const LOCK = 'sync'
export const SYNC_EVERY_MS = 15 * 60_000

type SyncDeps = {
  bank: Bank
  ledger: Ledger
  secrets: Secrets
  reports: SyncReports
  /** Ausente quando o app foi gerado sem o Drive. */
  exchange?: Exchange
  activity?: Activity
  version: { id: string }
  now: () => number
}

export type Sync = {
  isRunning(): Promise<boolean>
  /** Quando a próxima começa. No passado, se está na hora ou se a última não chegou ao fim. */
  nextAt(): Promise<number>
  isDue(): Promise<boolean>
  /**
   * Troca, banco, troca. Se já houver uma em andamento, só espera ela terminar. O banco que não mudou desde a última
   * leitura não é lido de novo, a não ser com `isFull` ou na primeira do mês.
   */
  run(options?: { isFull?: boolean }): Promise<void>
  /** Faz a próxima abertura do app sincronizar, mesmo antes da hora. */
  resumeOnOpen(): Promise<void>
  /** Roda `work` sem deixar nenhuma sincronização começar. Se houver uma em andamento, não roda e devolve falso. */
  unlessRunning(work: () => Promise<void>): Promise<boolean>
}

/** O mês virou desde a última tentativa: a sobra do anterior já passa adiante, e precisa do que os bancos têm agora. */
const isFirstOfMonth = (last: SyncReport, instant: number) => monthAt(last.attemptedAt) !== monthAt(instant)

export function createSync(deps: SyncDeps): Sync {
  const { reports, now, version } = deps
  async function nextAt() {
    const last = await reports.last()
    // Uma versão nova pode ler do banco o que a anterior não lia: não espera o intervalo.
    if (!last || last.unfinished || last.appVersion !== version.id || isFirstOfMonth(last, now())) return 0
    return last.attemptedAt + SYNC_EVERY_MS
  }
  return {
    isRunning: () => isHeld(LOCK),
    nextAt,
    isDue: async () => now() >= (await nextAt()),
    async run({ isFull = false } = {}) {
      const { activity } = deps
      const started = await unlessBusy(LOCK, () => {
        activity?.report()
        return syncOnce(deps, isFull)
      }).finally(() => activity?.report())
      if (!started) await whenFree(LOCK, async () => {})
    },
    resumeOnOpen: async () =>
      reports.save({ attemptedAt: now(), problems: [], ...(await reports.last()), unfinished: true }),
    unlessRunning: (work) => unlessBusy(LOCK, work),
  }
}

async function syncOnce(deps: SyncDeps, isFull: boolean) {
  const { reports, exchange, now, version } = deps
  const previous = await reports.last()
  const attemptedAt = now()
  // Anotado antes: se o navegador encerrar o app no meio, a próxima abertura recomeça.
  await reports.save({ problems: [], ...previous, attemptedAt, unfinished: true })
  // Primeiro o Drive: o que outro aparelho já leu do banco não vira evento de novo aqui.
  await exchange?.run()
  const { finished, ...read } = await readBanks(deps, {
    previous: previous?.connections,
    // A anterior parou no meio: não se sabe o que ela chegou a ler.
    isFull: isFull || Boolean(previous && (previous.unfinished || isFirstOfMonth(previous, attemptedAt))),
  })
  await exchange?.run()
  const finishedAt = finished ? now() : previous?.finishedAt
  await reports.save({ attemptedAt, finishedAt, appVersion: version.id, ...read })
}

/** Tudo o que o banco mostra hoje já foi lido, por esta versão do app e sem problema. */
const isUpToDate = (last: ConnectionReport | undefined, updatedAt: number | undefined, version: string) =>
  updatedAt !== undefined && last?.bankUpdatedAt === updatedAt && last.readBy === version && !last.problem

/**
 * Traz as novidades de todas as conexões. Cada conta é gravada por inteiro antes da
 * próxima, então interromper no meio não perde nem repete nada.
 */
async function readBanks(
  { bank, ledger, secrets, activity, now, version }: SyncDeps,
  { previous = {}, isFull }: { previous: SyncReport['connections']; isFull: boolean },
) {
  const credential = await readCredential(secrets)
  const problems: string[] = []
  // Só com o Drive também se sincroniza.
  if (!credential?.itemIds.length) return { finished: false, problems }
  activity?.report('Conectando ao Pluggy…')

  let finished = true
  let isKeyRefused = false
  const connections: Record<string, ConnectionReport> = {}
  const names = await ledger.bankNames()
  for (const connectionId of credential.itemIds) {
    let institution = names[connectionId] ?? 'Conexão'
    const report: ConnectionReport = { ...previous[connectionId], problem: undefined }
    connections[connectionId] = report
    const warn = (problem: string) => {
      report.problem = problem
      problems.push(`${institution}: ${problem}`)
    }
    try {
      const connection = await bank.open(credential, connectionId)
      institution = names[connectionId] ?? connection.institution
      report.authorizedUntil = connection.authorizedUntil
      if (!connection.healthy) warn('o banco não terminou a última atualização, então os dados podem estar incompletos')
      if (!isFull && connection.healthy && isUpToDate(previous[connectionId], connection.updatedAt, version.id)) {
        report.readAt = now()
        continue
      }
      activity?.report(`Lendo ${institution}…`)
      for await (const snapshot of connection.accounts) {
        let { name } = snapshot.account
        await ledger.record(snapshot.account.accountId, (current) => {
          name = current.account?.chosenName ?? name
          return reconcile(current, snapshot)
        })
        activity?.report(`${institution}: ${name} em dia`)
      }
      const investments = await connection.investments()
      if (investments) await ledger.recordInvestments((known) => newInvestments(known, connectionId, investments))
      report.readAt = now()
      report.readBy = version.id
      // Vista antes de ler: se o banco mudou durante a leitura, a próxima lê de novo.
      report.bankUpdatedAt = connection.updatedAt
    } catch (error) {
      finished = false
      if (error instanceof BankKeyRefused) {
        isKeyRefused = true
        // É um aviso só, e não um por banco.
        report.problem = error.message
      } else warn((error as Error).message)
    }
  }
  return { finished, problems, connections, isKeyRefused: isKeyRefused || undefined }
}
