import { html } from 'hono/html'
import { countdownLabel, durationLabel, instantLabel } from '../format.ts'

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
function dotClass({ isRunning, drive, problems, lastAt }: SyncBadgeData) {
  if (isRunning) return 'bg-accent animate-pulse'
  if (drive?.isExpired || problems.length) return 'bg-warning'
  return lastAt === undefined ? 'bg-muted' : 'bg-income'
}

function warningLabel({ drive, problems }: SyncBadgeData) {
  if (drive?.isExpired) return 'Drive parado'
  if (problems.length > 1) return `${problems.length} avisos`
  return problems.length ? '1 aviso' : ''
}

function summary(data: SyncBadgeData) {
  const { isRunning, step } = data
  if (isRunning)
    return html`<span class="font-medium text-ink">Sincronizando…</span>${step ? html` <span class="truncate">${step}</span>` : ''}`
  const warning = warningLabel(data)
  return html`<span class="font-medium text-ink">${lastLabel(data)}</span> <span class="tabular-nums">${nextLabel(data)}</span>${warning ? html` <span class="font-medium text-warning">${warning}</span>` : ''}`
}

function expiredDrive(screen: string, isOnline: boolean) {
  const link = html` <a id="renew-access" class="button mt-2" href="/drive/connect?from=${encodeURIComponent(screen)}">Renovar acesso</a>`
  return html`<p class="font-medium text-warning">O acesso ao Google venceu. Suas mudanças ficam só neste aparelho até você renovar.</p>${isOnline ? link : ''}`
}

function details({ banks, drive, problems, isOnline }: SyncBadgeData) {
  const bankLabel = banks.lastAt ? `lidos em ${instantLabel(banks.lastAt)}` : 'ainda não lidos'
  return html`<p>Bancos: ${banks.isConnected ? bankLabel : 'nenhum conectado neste aparelho'}</p>
${drive ? html`<p id="drive-exchange">Google Drive: ${drive.lastAt ? `última troca em ${instantLabel(drive.lastAt)}` : 'nada foi trocado ainda'}</p>` : ''}
${drive?.isExpired ? expiredDrive(drive.screen, isOnline) : ''}
${problems.map((problem) => html`<p class="problem font-medium text-warning break-words">${problem}</p>`)}`
}

/**
 * O estado da sincronização, no menu de todas as telas. Um toque abre os detalhes e os avisos.
 * Sem nada conectado, some. Leva junto o que a tela já mostra (`revision`), para a próxima
 * conexão mandar só o que mudar.
 */
export function syncBadge(data: SyncBadgeData | undefined, revision = '') {
  const signals = `{revision: '${revision}'}`
  if (!data) return html`<details id="sync-badge" hidden data-signals="${signals}"></details>`
  // O estado é trocado a cada segundo: sem preservar o `open`, os detalhes se fechariam sozinhos.
  return html`<details id="sync-badge" class="basis-full border-b border-line text-xs text-muted max-md:order-first md:mt-auto md:basis-auto md:rounded-lg md:border" data-preserve-attr="open" data-signals="${signals}">
<summary class="flex min-h-8 cursor-pointer list-none items-center justify-center gap-2 px-4 py-1 md:items-start md:justify-start md:p-3">
<span class="size-2 shrink-0 rounded-full md:mt-1 ${dotClass(data)}" aria-hidden="true"></span>
<span class="flex min-w-0 gap-x-2 md:flex-col">${summary(data)}</span>
</summary>
<div class="max-h-[40dvh] space-y-1 overflow-y-auto px-4 pb-3 md:px-3">${details(data)}</div></details>`
}

/**
 * O badge e a conexão por onde o service worker manda as novidades. Ela termina de tempos em
 * tempos, ou quando o navegador encerra o app, e a tela abre outra. Em segundo plano, fecha.
 */
export const liveUpdates = (data: SyncBadgeData | undefined, revision: string) =>
  html`<div class="contents" data-init="@post('/live' + location.pathname + location.search, {openWhenHidden: false, retry: 'always', retryInterval: 250, retryMaxCount: Infinity})">${syncBadge(data, revision)}</div>`
