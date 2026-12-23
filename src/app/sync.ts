import type { Bank, Ledger, Secrets, SyncReports } from '../domain/ports.ts'
import { reconcile } from '../domain/reconcile.ts'
import { readCredential } from './credential.ts'

type SyncDeps = { bank: Bank; ledger: Ledger; secrets: Secrets; reports: SyncReports; now: () => number }

/**
 * Traz as novidades de todas as conexões e conta o andamento. Cada conta é gravada
 * por inteiro antes da próxima, então interromper no meio não perde nem repete nada.
 */
export async function* syncAll({ bank, ledger, secrets, reports, now }: SyncDeps): AsyncGenerator<string> {
  const credential = await readCredential(secrets)
  const attemptedAt = now()
  const previous = await reports.last()
  // Só com o Drive também se sincroniza, e a próxima vez conta a partir daqui.
  if (!credential) return reports.save({ attemptedAt, finishedAt: previous?.finishedAt, problems: [] })
  await reports.save({ attemptedAt, finishedAt: previous?.finishedAt, problems: previous?.problems ?? [] })
  yield 'Conectando ao Pluggy…'

  const problems: string[] = []
  let failed = false
  for (const connectionId of credential.itemIds) {
    let institution = 'Conexão'
    try {
      const connection = await bank.open(credential, connectionId)
      institution = connection.institution
      if (!connection.healthy)
        problems.push(
          `${institution}: o banco não terminou a última atualização, então os dados podem estar incompletos`,
        )
      yield `Lendo ${institution}…`
      for await (const snapshot of connection.accounts) {
        await ledger.record(snapshot.account.accountId, (current) => reconcile(current, snapshot))
        yield `${institution}: ${snapshot.account.name} em dia`
      }
    } catch (error) {
      failed = true
      problems.push(`${institution}: ${(error as Error).message}`)
    }
  }
  await reports.save({ attemptedAt, finishedAt: failed ? previous?.finishedAt : now(), problems })
}
