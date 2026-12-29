import {
  type EventFile,
  joinSpans,
  missingSpans,
  parseEventFile,
  parseEventFileName,
  type Span,
  writeEventFile,
} from '../domain/event-file.ts'
import { DriveAccessRefused, DriveAppRefused, DriveOverloaded } from '../domain/ports.ts'
import type { Activity } from './activity.ts'
import { type ExchangeDeps as DriveExchangeDeps, expireAccess, readToken } from './drive.ts'
import { isHeld, whenFree } from './locks.ts'

const LOCK = 'drive'
// Cada lote é gravado por inteiro antes do próximo, então interromper não perde o que já chegou.
const FILES_PER_BATCH = 20
// Um de cada vez leva quase um segundo por arquivo, e a sincronização espera.
const TRASHED_PER_BATCH = 5
// Mantém o arquivo bem abaixo dos 5 MB que o Drive aceita num envio simples.
const EVENTS_PER_FILE = 5000
// Com quantos arquivos dispensáveis vale juntar. Os de outro aparelho esperam mais: quem está em uso junta os seus
// antes disso, e só sobram os do que foi abandonado.
const OWN_FILES_TO_JOIN = 20
const OTHER_FILES_TO_JOIN = 40
// Junta num arquivo só as escolhas feitas em seguida.
const SEND_AFTER_MS = 3000
const FIRST_PAUSE_MS = 60_000
const LONGEST_PAUSE_MS = 15 * 60_000

type ExchangeDeps = DriveExchangeDeps & { activity?: Activity }
type DriveFile = { id: string; name: string }

export type Exchange = {
  isRunning(): Promise<boolean>
  /** Há eventos daqui a caminho do Drive agora? */
  isSending(): boolean
  /**
   * Recebe o que falta aqui e envia o que falta no Drive. Não falha: o resultado vai para o
   * relatório da troca.
   */
  run(): Promise<void>
  /**
   * Troca só se algo mudou aqui ou no Drive. É o app que pede, e não o dono: uma falha não vira
   * aviso, porque a próxima consulta tenta de novo.
   */
  check(): Promise<void>
  /** Como `check`, alguns segundos depois. Chame a cada mudança do dono. */
  checkSoon(): Promise<void>
  /** Espera a troca em andamento e segura as próximas até `work` terminar. */
  whenIdle<T>(work: () => Promise<T>): Promise<T>
}

export function createExchange(deps: ExchangeDeps, sendAfterMs = SEND_AFTER_MS): Exchange {
  // A rodada em andamento pode já ter passado da mudança que motivou o pedido, então ele espera
  // a próxima, e todos esperam a mesma. Se o app morrer, nada se perde: a troca seguinte compara
  // o Drive com o histórico e acha o que falta.
  let next: Promise<void> | undefined
  let nextIsQuiet = true
  let soon: Promise<void> | undefined
  // Como em `activity`: se o navegador encerrar o app, o envio para junto.
  let sending = false
  const whileSending = async (work: () => Promise<void>) => {
    sending = true
    await work().finally(() => {
      sending = false
    })
  }

  function run(isQuiet: boolean) {
    // Basta um pedido do dono para a rodada avisar o que der errado.
    nextIsQuiet &&= isQuiet
    // O `then` garante que `next` já esteja anotado quando a rodada começar e o limpar.
    next ??= Promise.resolve().then(() =>
      whenFree(LOCK, () => {
        const quiet = nextIsQuiet
        next = undefined
        nextIsQuiet = true
        deps.activity?.report()
        return exchangeOnce(deps, { quiet, whileSending })
      }).finally(() => deps.activity?.report()),
    )
    return next
  }

  async function check() {
    const { drive, driveReports, ledger, now } = deps
    const token = await readToken(deps)
    if (!token) return
    const { settled, pause } = (await driveReports.last()) ?? {}
    if (pause && pause.until > now()) return
    if (settled && settled.held === asText(await ledger.heldSpans())) {
      try {
        if (!(await drive.hasNews(token, settled.marker))) return
      } catch (error) {
        return whenFree(LOCK, () => reportFailure(deps, token, error as Error, { quiet: true }))
      }
    }
    await run(true)
  }

  return {
    isRunning: () => isHeld(LOCK),
    isSending: () => sending,
    run: () => run(false),
    check,
    checkSoon() {
      soon ??= new Promise((resolve) => setTimeout(resolve, sendAfterMs)).then(() => {
        soon = undefined
        return check()
      })
      return soon
    },
    whenIdle: (work) => whenFree(LOCK, work),
  }
}

const asText = (held: Map<string, Span[]>) => JSON.stringify([...held])

/** O Drive recusou o acesso ou o app, ou pediu calma: insistir agora não adianta. */
const stopsExchange = (error: unknown) =>
  [DriveAccessRefused, DriveAppRefused, DriveOverloaded].some((kind) => error instanceof kind)

/** Os trechos que os arquivos do Drive cobrem, de cada aparelho. */
function spansIn(files: DriveFile[]) {
  const spans = new Map<string, Span[]>()
  for (const { name } of files) {
    const file = parseEventFileName(name)
    if (file) spans.set(file.device, joinSpans([...(spans.get(file.device) ?? []), file.span]))
  }
  return spans
}

async function exchangeOnce(
  deps: ExchangeDeps,
  { quiet, whileSending }: { quiet: boolean; whileSending: (work: () => Promise<void>) => Promise<void> },
) {
  const { drive, driveReports, ledger, now } = deps
  const token = await readToken(deps)
  if (!token) return
  const problems: string[] = []
  try {
    // Antes da lista: o que chegar ao Drive depois dela aparece na próxima consulta.
    const marker = await drive.newsMarker(token)
    const files = await drive.listEventFiles(token)
    const inDrive = spansIn(files)
    // Se o envio falhar, a tela ainda sabe o que falta.
    await driveReports.save({ ...(await driveReports.last()), delivered: [...inDrive] })
    const received = await receive(deps, token, files)
    problems.push(...received.problems)
    // Não receber não impede de enviar.
    const held = await ledger.heldSpans()
    await whileSending(() => send(deps, { token, inDrive, held }))
    if (received.failure) throw received.failure
    const finishedAt = problems.length ? (await driveReports.last())?.finishedAt : now()
    const settled = { marker, held: asText(held) }
    await driveReports.save({ finishedAt, problem: problems.join(' ') || undefined, settled, delivered: [...held] })
    if (!problems.length) await tidy(deps, { token, files, held })
  } catch (error) {
    await reportFailure(deps, token, error as Error, { quiet, problems })
  }
}

async function reportFailure(
  { driveReports, secrets, now }: ExchangeDeps,
  token: string,
  error: Error,
  { quiet, problems = [] }: { quiet: boolean; problems?: string[] },
) {
  if (error instanceof DriveAccessRefused) await expireAccess(secrets, token)
  const last = (await driveReports.last()) ?? {}
  let pause = last.pause
  if (error instanceof DriveOverloaded) {
    const ms = pause ? Math.min(pause.ms * 2, LONGEST_PAUSE_MS) : FIRST_PAUSE_MS
    pause = { until: now() + ms, ms }
  }
  // Esta não passa sozinha: avisa mesmo quando foi o app que pediu a troca.
  const isRefused = error instanceof DriveAppRefused
  const problem = quiet && !isRefused ? last.problem : [...problems, error.message].join(' ')
  // Sem `settled`, a próxima consulta refaz a troca inteira.
  await driveReports.save({ ...last, problem, pause, isRefused: isRefused || last.isRefused, settled: undefined })
}

/**
 * Baixa só os arquivos com trechos que este aparelho não tem. `problems` fala dos arquivos
 * recusados, e `failure` é o que interrompeu os downloads.
 */
async function receive(
  { drive, ledger, activity }: ExchangeDeps,
  token: string,
  files: DriveFile[],
): Promise<{ problems: string[]; failure?: Error }> {
  const held = await ledger.heldSpans()
  const wanted = files.filter(({ name }) => {
    const file = parseEventFileName(name)
    return file && missingSpans(held.get(file.device) ?? [], [file.span]).length > 0
  })
  const problems: string[] = []
  try {
    for (let start = 0; start < wanted.length; start += FILES_PER_BATCH) {
      activity?.report(`Recebendo do Google Drive: ${start} de ${wanted.length} arquivos…`)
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
    if (stopsExchange(error)) throw error
    return { problems, failure: error as Error }
  }
  return { problems }
}

/**
 * Compara os nomes dos arquivos do Drive com o histórico que está aqui e envia só o que
 * falta. Novidade, arquivo apagado, pasta apagada e conta trocada são o mesmo caso, e
 * vale também para o que veio de outros aparelhos.
 */
async function send(
  deps: ExchangeDeps,
  { token, inDrive, held }: { token: string; inDrive: Map<string, Span[]>; held: Map<string, Span[]> },
) {
  const missing = [...held].flatMap(([device, spans]) =>
    missingSpans(inDrive.get(device) ?? [], spans).map((span) => ({ device, span })),
  )
  if (missing.length) deps.activity?.report('Enviando ao Google Drive…')
  for (const { device, span } of missing) await sendSpan(deps, { token, device, span })
}

async function sendSpan(
  { drive, ledger }: ExchangeDeps,
  { token, device, span }: { token: string; device: string; span: Span },
) {
  const folderId = await drive.openFolder(token, device)
  for await (const { name, content } of filesFor(ledger, device, span))
    await drive.createEventFile(token, folderId, name, content)
}

/** Os arquivos que cobrem o trecho. O mesmo começo dá sempre os mesmos arquivos cheios. */
async function* filesFor(ledger: ExchangeDeps['ledger'], device: string, span: Span) {
  let { after } = span
  while (after < span.through) {
    const events = await ledger.eventsOf(device, { after, through: span.through }, EVENTS_PER_FILE)
    const last = events.at(-1)
    // Cada arquivo começa onde o anterior terminou: um salto nos nomes é sempre um arquivo que falta.
    const through = last && events.length === EVENTS_PER_FILE ? last.clock : span.through
    yield { span: { after, through }, ...writeEventFile({ device, span: { after, through }, events }) }
    after = through
  }
}

/** Junta os arquivos pequenos. A troca já terminou: o que falhar aqui fica para outra vez, sem aviso. */
async function tidy(
  deps: ExchangeDeps,
  { token, files, held }: { token: string; files: DriveFile[]; held: Map<string, Span[]> },
) {
  const own = await deps.ledger.ownDevice()
  try {
    for (const [device, spans] of held) {
      const enough = device === own ? OWN_FILES_TO_JOIN : OTHER_FILES_TO_JOIN
      await joinFiles(deps, { token, device, spans, files, enough })
    }
  } catch (error) {
    if (stopsExchange(error)) throw error
  }
}

/**
 * Põe o histórico do aparelho no menor número de arquivos e manda para a lixeira os que ficaram dispensáveis. Só
 * tira algum depois de reler no Drive, por inteiro, tudo o que o substitui. Interromper não perde nada: a próxima
 * vez acha o que já foi criado.
 */
async function joinFiles(
  { drive, ledger, activity }: ExchangeDeps,
  request: { token: string; device: string; spans: Span[]; files: DriveFile[]; enough: number },
) {
  const { token, device, spans, enough } = request
  const listed = request.files
    .flatMap(({ id, name }) => {
      const file = parseEventFileName(name)
      // O que este aparelho não tem por inteiro ele não consegue refazer.
      return file?.device === device && !missingSpans(spans, [file.span]).length ? [{ id, name, span: file.span }] : []
    })
    // Com nomes repetidos, todos os aparelhos ficam com o mesmo.
    .sort((a, b) => (a.id < b.id ? -1 : 1))
  if (listed.length < enough) return

  const joined: { name: string; content: string; span: Span; id?: string }[] = []
  for (const span of spans)
    for await (const file of filesFor(ledger, device, span))
      joined.push({ ...file, id: listed.find(({ name }) => name === file.name)?.id })
  const replaced = listed.filter(({ id }) => !joined.some((file) => file.id === id))
  if (replaced.length < enough) return

  activity?.report('Juntando arquivos no Google Drive…')
  for (const { name, content, span, id } of joined) {
    const isNeeded = replaced.some((file) => file.span.after < span.through && file.span.through > span.after)
    if (!isNeeded) continue
    const saved = id ?? (await drive.createEventFile(token, await drive.openFolder(token, device), name, content))
    if ((await drive.readEventFile(token, saved)) !== content) return
  }
  for (let start = 0; start < replaced.length; start += TRASHED_PER_BATCH) {
    const batch = replaced.slice(start, start + TRASHED_PER_BATCH)
    await Promise.all(batch.map(({ id }) => drive.trashEventFile(token, id)))
  }
}
