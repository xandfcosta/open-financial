import { eventFileName, missingSpans, parseEventFileName, type Span } from '../domain/event-file.ts'
import { type Drive, DriveAccessRefused, type DriveReports, type Ledger, type Secrets } from '../domain/ports.ts'
import { expireAccess, readToken } from './drive.ts'

// Mantém o arquivo bem abaixo dos 5 MB que o Drive aceita num envio simples.
const EVENTS_PER_FILE = 5000

export type PublishDeps = {
  drive: Drive
  driveReports: DriveReports
  ledger: Ledger
  secrets: Secrets
  now: () => number
}

/**
 * Compara os nomes dos arquivos do Drive com o histórico deste aparelho e envia só o que
 * falta. Novidade, arquivo apagado, pasta apagada e conta trocada são o mesmo caso.
 */
export async function* publishEvents({
  drive,
  driveReports,
  ledger,
  secrets,
  now,
}: PublishDeps): AsyncGenerator<string> {
  const token = await readToken({ secrets, now })
  if (!token) return
  try {
    const missing = await missingFromDrive({ drive, ledger }, token)
    if (missing) {
      yield 'Enviando ao Google Drive…'
      const folderId = await drive.openFolder(token)
      for (const span of missing.spans)
        await sendSpan({ drive, ledger }, { token, folderId, device: missing.device, span })
    }
    await driveReports.save({ finishedAt: now() })
  } catch (error) {
    if (error instanceof DriveAccessRefused) await expireAccess(secrets)
    const { finishedAt } = (await driveReports.last()) ?? {}
    await driveReports.save({ finishedAt, problem: (error as Error).message })
  }
}

async function missingFromDrive({ drive, ledger }: Pick<PublishDeps, 'drive' | 'ledger'>, token: string) {
  const head = await ledger.ownHead()
  if (!head) return
  const files = (await drive.listEventFiles(token)).map(parseEventFileName)
  const covered = files.flatMap((file) => (file?.device === head.device ? [file.span] : []))
  const spans = missingSpans(covered, head.clock)
  return spans.length ? { device: head.device, spans } : undefined
}

async function sendSpan(
  { drive, ledger }: Pick<PublishDeps, 'drive' | 'ledger'>,
  { token, folderId, device, span }: { token: string; folderId: string; device: string; span: Span },
) {
  let { after } = span
  while (after < span.through) {
    const events = await ledger.ownEvents({ after, through: span.through }, EVENTS_PER_FILE)
    const last = events.at(-1)
    // Cada arquivo começa onde o anterior terminou: um salto nos nomes é sempre um arquivo que falta.
    const through = last && events.length === EVENTS_PER_FILE ? last.clock : span.through
    const content = JSON.stringify({ format: 'open-financial', version: 1, device, after, through, events })
    await drive.createEventFile(token, folderId, eventFileName(device, { after, through }), content)
    after = through
  }
}
