import { eventFileName, missingSpans, parseEventFileName, type Span } from '../domain/event-file.ts'
import { DriveAccessRefused } from '../domain/ports.ts'
import { type ExchangeDeps, expireAccess, readToken } from './drive.ts'

// Mantém o arquivo bem abaixo dos 5 MB que o Drive aceita num envio simples.
const EVENTS_PER_FILE = 5000

/**
 * Compara os nomes dos arquivos do Drive com o histórico que está aqui e envia só o que
 * falta. Novidade, arquivo apagado, pasta apagada e conta trocada são o mesmo caso, e
 * vale também para o que veio de outros aparelhos.
 */
export async function* publishEvents(deps: ExchangeDeps): AsyncGenerator<string> {
  const { drive, driveReports, secrets, now } = deps
  const token = await readToken(deps)
  if (!token) return
  try {
    const missing = await missingFromDrive(deps, token)
    if (missing.length) {
      yield 'Enviando ao Google Drive…'
      const folderId = await drive.openFolder(token)
      for (const { device, span } of missing) await sendSpan(deps, { token, folderId, device, span })
    }
    await driveReports.save({
      ...(await driveReports.last()),
      finishedAt: now(),
      problem: undefined,
      renewalTried: undefined,
    })
  } catch (error) {
    if (error instanceof DriveAccessRefused) await expireAccess(secrets)
    await driveReports.save({ ...(await driveReports.last()), problem: (error as Error).message })
  }
}

async function missingFromDrive({ drive, ledger }: ExchangeDeps, token: string) {
  const held = await ledger.heldSpans()
  if (!held.size) return []
  const files = (await drive.listEventFiles(token)).map(({ name }) => parseEventFileName(name))
  return [...held].flatMap(([device, spans]) => {
    const covered = files.flatMap((file) => (file?.device === device ? [file.span] : []))
    return missingSpans(covered, spans).map((span) => ({ device, span }))
  })
}

async function sendSpan(
  { drive, ledger }: ExchangeDeps,
  { token, folderId, device, span }: { token: string; folderId: string; device: string; span: Span },
) {
  let { after } = span
  while (after < span.through) {
    const events = await ledger.eventsOf(device, { after, through: span.through }, EVENTS_PER_FILE)
    const last = events.at(-1)
    // Cada arquivo começa onde o anterior terminou: um salto nos nomes é sempre um arquivo que falta.
    const through = last && events.length === EVENTS_PER_FILE ? last.clock : span.through
    const content = JSON.stringify({ format: 'open-financial', version: 1, device, after, through, events })
    await drive.createEventFile(token, folderId, eventFileName(device, { after, through }), content)
    after = through
  }
}
