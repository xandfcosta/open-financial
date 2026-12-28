import { type EventFile, isEvent, isFromNewerApp, joinSpans, readContent, type Span } from './event-file.ts'
import type { LedgerEvent } from './events.ts'

const isIn = ({ after, through }: Span, clock: number) => clock > after && clock <= through

/**
 * O histórico inteiro num arquivo só. Os trechos dizem o que ele cobre de cada aparelho: os números dos eventos pulam, e
 * sem eles não dá para saber se falta algum no meio.
 */
export function writeExport(events: LedgerEvent[], held: Map<string, Span[]>) {
  // O que foi gravado depois de os trechos serem lidos fica para a próxima.
  const isCovered = ({ device, clock }: LedgerEvent) => held.get(device)?.some((span) => isIn(span, clock))
  return {
    format: 'open-financial',
    version: 1,
    held: Object.fromEntries(held),
    events: events.filter(isCovered),
  }
}

function isSpan(value: unknown): value is Span {
  const { after, through } = (value ?? {}) as Partial<Span>
  return (
    Number.isSafeInteger(after) &&
    Number.isSafeInteger(through) &&
    Number(after) >= 0 &&
    Number(after) < Number(through)
  )
}

/** O arquivo antigo não diz os trechos que cobre: só se sabe que cada evento dele está aqui. */
const spansOfEvents = (events: { device?: unknown; clock?: unknown }[]) =>
  events.map(({ device, clock }) => [String(device), [{ after: Number(clock) - 1, through: Number(clock) }]] as const)

/** De cada aparelho, os trechos que o arquivo cobre. Ausente se algum não faz sentido. */
function readSpans(pairs: Iterable<readonly [string, unknown]>) {
  const spans = new Map<string, Span[]>()
  for (const [device, found] of pairs) {
    if (!Array.isArray(found) || !found.every(isSpan)) return
    const known = spans.get(device)
    if (known) known.push(...found)
    else spans.set(device, [...found])
  }
  return spans
}

/** Confere o arquivo inteiro antes de aceitar qualquer evento. Um só errado recusa tudo. */
export function parseExport(content: string): { files: EventFile[] } | { problem: string } {
  const invalid = { problem: 'Este arquivo não é uma exportação do app, ou foi alterado. Nada mudou.' }
  const file = readContent(content)
  if (!file) return invalid
  if (isFromNewerApp(file))
    return { problem: 'Este arquivo veio de uma versão mais nova do app. Atualize este aparelho. Nada mudou.' }
  if (file.version !== 1 || file.events.some((event) => !event)) return invalid
  const { held } = file
  const spans = readSpans(held === undefined ? spansOfEvents(file.events as object[]) : Object.entries(held ?? {}))
  if (!spans) return invalid
  const files = [...spans].flatMap(([device, found]) =>
    joinSpans(found).map((span): EventFile => ({ device, span, events: [] })),
  )
  for (const event of file.events) {
    const place = files.find(({ device, span }) => device === event?.device && isIn(span, Number(event.clock)))
    if (!place || !isEvent(event, place.device, place.span)) return invalid
    place.events.push(event)
  }
  return { files }
}
