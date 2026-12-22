import { type EventFile, missingSpans, parseEventFile, parseEventFileName } from '../domain/event-file.ts'
import { DriveAccessRefused } from '../domain/ports.ts'
import { type ExchangeDeps, expireAccess, readToken } from './drive.ts'

// Cada lote é gravado por inteiro antes do próximo, então interromper não perde o que já chegou.
const FILES_PER_BATCH = 20

/** Baixa só os arquivos com trechos que este aparelho não tem. Um arquivo que falta não impede os outros. */
export async function* receiveEvents(deps: ExchangeDeps): AsyncGenerator<string> {
  const { drive, driveReports, ledger, secrets } = deps
  const token = await readToken(deps)
  if (!token) return
  const problems: string[] = []
  try {
    const wanted = await missingHere(deps, token)
    for (let start = 0; start < wanted.length; start += FILES_PER_BATCH) {
      yield `Recebendo do Google Drive: ${start} de ${wanted.length} arquivos…`
      const batch = wanted.slice(start, start + FILES_PER_BATCH)
      const read = await Promise.all(
        batch.map(async ({ id, name }) => parseEventFile(name, await drive.readEventFile(token, id))),
      )
      const valid: EventFile[] = []
      for (const file of read) {
        if ('problem' in file) problems.push(file.problem)
        else valid.push(file)
      }
      await ledger.receive(valid)
    }
  } catch (error) {
    if (error instanceof DriveAccessRefused) await expireAccess(secrets)
    problems.push((error as Error).message)
  }
  await driveReports.save({ ...(await driveReports.last()), receiveProblem: problems.join(' ') || undefined })
}

async function missingHere({ drive, ledger }: ExchangeDeps, token: string) {
  const files = await drive.listEventFiles(token)
  const held = await ledger.heldSpans()
  return files.filter(({ name }) => {
    const file = parseEventFileName(name)
    return file && missingSpans(held.get(file.device) ?? [], [file.span]).length > 0
  })
}
