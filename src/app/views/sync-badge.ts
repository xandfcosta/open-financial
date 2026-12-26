import { html } from 'hono/html'
import { countdownLabel, durationLabel, instantLabel } from '../format.ts'
import type { PendingChanges } from '../pending.ts'
import { SYNC_EVERY_MS } from '../sync.ts'
import { pendingList } from './changes.ts'
import { googleLink } from './feedback.ts'

export type SyncBadgeData = {
  isRunning: boolean
  /** O que está sendo feito agora, como "Lendo o banco…". */
  step?: string
  /** Fim da última que deu certo. */
  lastAt?: number
  nextAt: number
  banks: { isConnected: boolean; lastAt?: number }
  /** Ausente quando este aparelho não está conectado ao Drive. */
  drive?: {
    lastAt?: number
    /** O Google não aceita mais o acesso, e nada vai nem vem até renovar. */
    isExpired: boolean
    /** Para onde voltar depois de renovar. */
    screen: string
    /** Quando o app volta a tentar sozinho, depois de uma falha do Drive. */
    retryAt?: number
    changes?: PendingChanges
  }
  problems: string[]
  isOnline: boolean
  now: number
}

function lastLabel({ lastAt, now }: SyncBadgeData) {
  if (lastAt === undefined) return 'Ainda não sincronizado'
  return now - lastAt < 60_000 ? 'Sincronizado agora' : `Sincronizado há ${durationLabel(now - lastAt)}`
}
function nextLabel({ nextAt, isOnline, now }: SyncBadgeData) {
  if (!isOnline) return 'Sem internet'
  return nextAt > now ? `Próxima em ${countdownLabel(nextAt - now)}` : 'Próxima em instantes'
}

/** Um anel que se esvazia até a próxima sincronização, gira durante ela e vira um sinal amarelo se algo pede atenção. */
function ring(data: SyncBadgeData) {
  const { isRunning, nextAt, now } = data
  if (!isRunning && warningLabel(data))
    return html`<span class="grid size-6 shrink-0 place-items-center rounded-full bg-attention text-sm font-bold text-on-attention" aria-hidden="true">!</span>`
  const left = Math.min(100, Math.max(0, Math.round((100 * (nextAt - now)) / SYNC_EVERY_MS)))
  return html`<svg viewBox="0 0 24 24" class="size-6 shrink-0 -rotate-90 ${isRunning ? 'animate-spin' : ''}" fill="none" stroke-width="2.5" aria-hidden="true"><circle cx="12" cy="12" r="9" class="stroke-line"/><circle cx="12" cy="12" r="9" pathLength="100" stroke-dasharray="${isRunning ? 30 : left} 100" class="stroke-ink"/></svg>`
}

function warningLabel({ drive, problems }: SyncBadgeData) {
  if (drive?.isExpired) return 'Drive parado'
  if (problems.length > 1) return `${problems.length} avisos`
  return problems.length ? '1 aviso' : ''
}

/** No celular só cabe a primeira linha; os detalhes trazem as duas. */
function lines(data: SyncBadgeData): { first: string; second: string; isWarning?: boolean } {
  if (data.isRunning) return { first: 'Sincronizando…', second: data.step ?? '' }
  const warning = warningLabel(data)
  if (warning) return { first: warning, second: nextLabel(data), isWarning: true }
  if (!data.isOnline) return { first: nextLabel(data), second: lastLabel(data) }
  return { first: lastLabel(data), second: nextLabel(data) }
}

function expiredDrive(screen: string, isOnline: boolean) {
  const href = `/drive/connect?from=${encodeURIComponent(screen)}`
  const link = html` ${googleLink({ id: 'renew-access', href, look: 'button mt-2' }, 'Renovar acesso')}`
  return html`<p class="attention">O acesso ao Google venceu. Suas mudanças ficam só neste aparelho até você renovar.</p>${isOnline ? link : ''}`
}

function details({ banks, drive, problems, isOnline, now }: SyncBadgeData) {
  const bankLabel = banks.lastAt ? `lidos em ${instantLabel(banks.lastAt)}` : 'ainda não lidos'
  return html`<p>Bancos: ${banks.isConnected ? bankLabel : 'nenhum conectado neste aparelho'}</p>
${drive ? html`<p id="drive-exchange">Google Drive: ${drive.lastAt ? `última troca em ${instantLabel(drive.lastAt)}` : 'nada foi trocado ainda'}</p>` : ''}
${drive?.isExpired ? expiredDrive(drive.screen, isOnline) : ''}
${problems.map((problem) => html`<p class="problem attention break-words">${problem}</p>`)}
${drive?.changes ? pendingList(drive.changes, (drive.retryAt ?? 0) - now) : ''}`
}

/**
 * O estado da sincronização, no menu de todas as telas. Um toque abre os detalhes e os avisos.
 * Sem nada conectado, some. Leva junto o que a tela já mostra (`revision`), para a próxima
 * conexão mandar só o que mudar.
 */
export function syncBadge(data: SyncBadgeData | undefined, revision = '') {
  const signals = `{revision: '${revision}', changes: '${data?.drive?.changes?.key ?? ''}'}`
  if (!data) return html`<details id="sync-badge" hidden data-signals="${signals}"></details>`
  const { first, second, isWarning } = lines(data)
  // O estado é trocado a cada segundo: sem preservar o `open`, os detalhes se fechariam sozinhos.
  return html`<details id="sync-badge" class="text-sm text-muted max-md:fixed max-md:right-0 max-md:top-[env(safe-area-inset-top)] md:mt-auto md:border-t md:border-line md:pt-2" data-preserve-attr="open" data-signals="${signals}">
<summary class="flex min-h-14 cursor-pointer list-none items-center gap-2.5 px-4 md:px-3">
${ring(data)}
<span class="min-w-0"><span class="${isWarning ? 'rounded-sm bg-attention px-1 font-medium text-on-attention' : 'font-medium text-ink'}">${first}</span> <span class="block truncate tabular-nums max-md:hidden">${second}</span></span>
</summary>
<div class="max-h-[60dvh] space-y-2 overflow-y-auto px-4 pb-4 max-md:fixed max-md:inset-x-0 max-md:border-b max-md:border-line max-md:bg-panel max-md:pt-3 max-md:shadow-lg md:px-3">
<p class="tabular-nums ${isWarning ? '' : 'md:hidden'}">${data.isRunning ? second : `${lastLabel(data)}. ${nextLabel(data)}.`}</p>
${details(data)}</div></details>`
}

export const LIVE_RETRY_MS = 250

/**
 * O badge e a conexão por onde o service worker manda as novidades. Ela termina de tempos em
 * tempos, ou quando o navegador encerra o app, e a tela abre outra. Em segundo plano, fecha.
 * O evento `live` a recomeça, para quando o endereço muda sem sair da tela.
 */
export const liveUpdates = (data: SyncBadgeData | undefined, revision: string) =>
  html`<div id="live" class="contents" data-on:live="@post('/live' + location.pathname + location.search, {requestCancellation: 'cleanup', openWhenHidden: false, retry: 'always', retryInterval: ${LIVE_RETRY_MS}, retryMaxCount: Infinity})" data-init="el.dispatchEvent(new CustomEvent('live'))">${syncBadge(data, revision)}</div>`
