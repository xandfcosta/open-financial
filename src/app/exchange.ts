import {
  type EventFile,
  missingSpans,
  parseEventFile,
  parseEventFileName,
  type Span,
  writeEventFile,
} from '../domain/event-file.ts'
import { DriveAccessRefused } from '../domain/ports.ts'
import { type ExchangeDeps, expireAccess, readToken } from './drive.ts'
import { whenFree } from './locks.ts'

const LOCK = 'drive'
// Cada lote é gravado por inteiro antes do próximo, então interromper não perde o que já chegou.
const FILES_PER_BATCH = 20
// Mantém o arquivo bem abaixo dos 5 MB que o Drive aceita num envio simples.
const EVENTS_PER_FILE = 5000

export type ShowProgress = (text: string) => unknown
type DriveFile = { id: string; name: string }

export type Exchange = {
  /**
   * Recebe o que falta aqui e envia o que falta no Drive. Não falha: o resultado vai para o
   * relatório da troca. Só quem começa a rodada acompanha o andamento.
   */
  run(show?: ShowProgress): Promise<void>
  /** Espera a troca em andamento e segura as próximas até `work` terminar. */
  whenIdle<T>(work: () => Promise<T>): Promise<T>
}

export function createExchange(deps: ExchangeDeps): Exchange {
  // A rodada em andamento pode já ter passado da mudança que motivou o pedido, então ele espera
  // a próxima, e todos esperam a mesma. Se o app morrer, nada se perde: a troca seguinte compara
  // o Drive com o histórico e acha o que falta.
  let next: Promise<void> | undefined
  return {
    run(show = () => {}) {
      // O `then` garante que `next` já esteja anotado quando a rodada começar e o limpar.
      next ??= Promise.resolve().then(() =>
        whenFree(LOCK, () => {
          next = undefined
          return exchangeOnce(deps, show)
        }),
      )
      return next
    },
    whenIdle: (work) => whenFree(LOCK, work),
  }
}

async function exchangeOnce(deps: ExchangeDeps, show: ShowProgress) {
  const { drive, driveReports, secrets, now } = deps
  const token = await readToken(deps)
  if (!token) return
  const problems: string[] = []
  try {
    const files = await drive.listEventFiles(token)
    problems.push(...(await receive(deps, token, files, show)))
    await send(deps, token, files, show)
    const finishedAt = problems.length ? (await driveReports.last())?.finishedAt : now()
    await driveReports.save({ finishedAt, problem: problems.join(' ') || undefined })
  } catch (error) {
    if (error instanceof DriveAccessRefused) await expireAccess(secrets, token)
    // Sem internet, receber e enviar falham pelo mesmo motivo: basta dizer uma vez.
    const problem = [...new Set([...problems, (error as Error).message])].join(' ')
    await driveReports.save({ ...(await driveReports.last()), problem })
  }
}

/** Baixa só os arquivos com trechos que este aparelho não tem, e devolve o que deu errado. */
async function receive({ drive, ledger }: ExchangeDeps, token: string, files: DriveFile[], show: ShowProgress) {
  const held = await ledger.heldSpans()
  const wanted = files.filter(({ name }) => {
    const file = parseEventFileName(name)
    return file && missingSpans(held.get(file.device) ?? [], [file.span]).length > 0
  })
  const problems: string[] = []
  try {
    for (let start = 0; start < wanted.length; start += FILES_PER_BATCH) {
      await show(`Recebendo do Google Drive: ${start} de ${wanted.length} arquivos…`)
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
    if (error instanceof DriveAccessRefused) throw error
    // Não receber não impede de enviar.
    problems.push((error as Error).message)
  }
  return problems
}

/**
 * Compara os nomes dos arquivos do Drive com o histórico que está aqui e envia só o que
 * falta. Novidade, arquivo apagado, pasta apagada e conta trocada são o mesmo caso, e
 * vale também para o que veio de outros aparelhos.
 */
async function send(deps: ExchangeDeps, token: string, files: DriveFile[], show: ShowProgress) {
  const { drive, ledger } = deps
  const inDrive = files.map(({ name }) => parseEventFileName(name))
  const missing = [...(await ledger.heldSpans())].flatMap(([device, spans]) => {
    const covered = inDrive.flatMap((file) => (file?.device === device ? [file.span] : []))
    return missingSpans(covered, spans).map((span) => ({ device, span }))
  })
  if (!missing.length) return
  await show('Enviando ao Google Drive…')
  const folderId = await drive.openFolder(token)
  for (const { device, span } of missing) await sendSpan(deps, { token, folderId, device, span })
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
    const { name, content } = writeEventFile({ device, span: { after, through }, events })
    await drive.createEventFile(token, folderId, name, content)
    after = through
  }
}
