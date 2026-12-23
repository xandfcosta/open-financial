import type { Bank, Ledger, Secrets, SyncReports } from '../domain/ports.ts'
import { reconcile } from '../domain/reconcile.ts'
import { readCredential } from './credential.ts'
import type { Exchange, ShowProgress } from './exchange.ts'
import { unlessBusy, whenFree } from './locks.ts'

const LOCK = 'sync'
export const SYNC_EVERY_MS = 15 * 60_000

type SyncDeps = {
  bank: Bank
  ledger: Ledger
  secrets: Secrets
  reports: SyncReports
  /** Ausente quando o app foi gerado sem o Drive. */
  exchange?: Exchange
  now: () => number
}

export type Sync = {
  /** Está na hora, ou a última não chegou ao fim? */
  isDue(): Promise<boolean>
  /** Troca, banco, troca. Se já houver uma em andamento, só espera ela terminar. */
  run(show: ShowProgress): Promise<void>
  /** Faz a próxima abertura do app sincronizar, mesmo antes da hora. */
  resumeOnOpen(): Promise<void>
  /** Roda `work` sem deixar nenhuma sincronização começar. Se houver uma em andamento, não roda e devolve falso. */
  unlessRunning(work: () => Promise<void>): Promise<boolean>
}

export function createSync(deps: SyncDeps): Sync {
  const { reports, now } = deps
  return {
    async isDue() {
      const last = await reports.last()
      return !last || Boolean(last.unfinished) || now() - last.attemptedAt > SYNC_EVERY_MS
    },
    async run(show) {
      if (!(await unlessBusy(LOCK, () => syncOnce(deps, show)))) await whenFree(LOCK, async () => {})
    },
    resumeOnOpen: async () =>
      reports.save({ attemptedAt: now(), problems: [], ...(await reports.last()), unfinished: true }),
    unlessRunning: (work) => unlessBusy(LOCK, work),
  }
}

async function syncOnce(deps: SyncDeps, show: ShowProgress) {
  const { reports, exchange, now } = deps
  const previous = await reports.last()
  const attemptedAt = now()
  // Anotado antes: se o navegador encerrar o app no meio, a próxima abertura recomeça.
  await reports.save({ problems: [], ...previous, attemptedAt, unfinished: true })
  // Primeiro o Drive: o que outro aparelho já leu do banco não vira evento de novo aqui.
  await exchange?.run(show)
  const { finished, problems } = await readBanks(deps, show)
  await exchange?.run(show)
  await reports.save({ attemptedAt, finishedAt: finished ? now() : previous?.finishedAt, problems })
}

/**
 * Traz as novidades de todas as conexões. Cada conta é gravada por inteiro antes da
 * próxima, então interromper no meio não perde nem repete nada.
 */
async function readBanks({ bank, ledger, secrets }: SyncDeps, show: ShowProgress) {
  const credential = await readCredential(secrets)
  const problems: string[] = []
  // Só com o Drive também se sincroniza.
  if (!credential) return { finished: false, problems }
  await show('Conectando ao Pluggy…')

  let finished = true
  for (const connectionId of credential.itemIds) {
    let institution = 'Conexão'
    try {
      const connection = await bank.open(credential, connectionId)
      institution = connection.institution
      if (!connection.healthy)
        problems.push(
          `${institution}: o banco não terminou a última atualização, então os dados podem estar incompletos`,
        )
      await show(`Lendo ${institution}…`)
      for await (const snapshot of connection.accounts) {
        await ledger.record(snapshot.account.accountId, (current) => reconcile(current, snapshot))
        await show(`${institution}: ${snapshot.account.name} em dia`)
      }
    } catch (error) {
      finished = false
      problems.push(`${institution}: ${(error as Error).message}`)
    }
  }
  return { finished, problems }
}
