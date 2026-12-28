import { html } from 'hono/html'
import { countdownLabel, durationLabel, instantLabel } from '../format.ts'
import type { PendingChanges } from '../pending.ts'
import type { Fragment } from '../stream.ts'
import { SYNC_EVERY_MS } from '../sync.ts'
import type { Warning } from '../warnings.ts'
import { pendingList } from './changes.ts'
import { googleLink } from './feedback.ts'

export type SyncBadgeData = {
  /** Falso sem banco nem Drive: não há o que sincronizar. */
  canSync: boolean
  /** O dono voltou do Google, e o app ainda guarda o acesso. */
  isConnecting: boolean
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
    /** Quando o app volta a tentar sozinho, depois de uma falha do Drive. */
    retryAt?: number
    changes?: PendingChanges
  }
  /** Do mais importante ao menos. */
  warnings: Warning[]
  /** A tela aberta, para onde a ida ao Google volta. */
  screen: string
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
  const { nextAt, now } = data
  const isBusy = data.isRunning || data.isConnecting
  if (!isBusy && data.warnings.length)
    return html`<span class="grid size-6 shrink-0 place-items-center rounded-full bg-attention text-sm font-bold text-on-attention" aria-hidden="true">!</span>`
  const left = Math.min(100, Math.max(0, Math.round((100 * (nextAt - now)) / SYNC_EVERY_MS)))
  return html`<svg viewBox="0 0 24 24" class="size-6 shrink-0 -rotate-90 ${isBusy ? 'animate-spin' : ''}" fill="none" stroke-width="2.5" aria-hidden="true"><circle cx="12" cy="12" r="9" class="stroke-line"/><circle cx="12" cy="12" r="9" pathLength="100" stroke-dasharray="${isBusy ? 30 : left} 100" class="stroke-ink"/></svg>`
}

const LABELS: Record<Warning['kind'], string> = {
  'drive-refused': 'Drive recusado',
  'key-refused': 'Pluggy recusado',
  'drive-expired': 'Drive sem acesso',
  bank: 'Aviso do banco',
  drive: 'Aviso do Drive',
  'drive-missing': 'Configure o Drive',
  'banks-missing': 'Configure o Pluggy',
}

/** No celular só cabe a primeira linha; os detalhes trazem as duas. */
function lines(data: SyncBadgeData): { first: string; second: string; isWarning?: boolean } {
  if (data.isConnecting) return { first: 'Conectando ao Drive…', second: '' }
  if (data.isRunning) return { first: 'Sincronizando…', second: data.step ?? '' }
  const [warning] = data.warnings
  if (warning) return { first: LABELS[warning.kind], second: data.canSync ? nextLabel(data) : '', isWarning: true }
  if (!data.isOnline) return { first: nextLabel(data), second: lastLabel(data) }
  return { first: lastLabel(data), second: nextLabel(data) }
}

const settingsLink = (label: string) => html`<a class="button mt-2" href="/settings">${label}</a>`

const withReason = ({ reason }: { reason?: string }, text: string) => (reason ? `${reason} ${text}` : text)

/** O que cada aviso diz e o que o resolve. O que falhou numa leitura se resolve sincronizando de novo. */
function warningText(warning: Warning, screen: string): { text: string; action?: Fragment } {
  const toGoogle = (id: string, label: string) =>
    googleLink({ id, href: `/drive/connect?from=${encodeURIComponent(screen)}`, look: 'button mt-2' }, label)
  switch (warning.kind) {
    case 'drive-refused':
      return {
        text: 'O Google recusou o app, e nada vai nem vem do Drive. Conecte de novo e aceite a permissão que ele pedir.',
        action: toGoogle('reconnect-drive', 'Conectar de novo'),
      }
    case 'key-refused':
      return {
        text: 'O Pluggy não aceita mais a sua chave. Seus bancos não são lidos até você trocá-la.',
        action: settingsLink('Trocar a chave'),
      }
    case 'drive-expired':
      return {
        text: withReason(warning, 'O acesso ao Google venceu. Suas mudanças ficam só neste aparelho até você renovar.'),
        action: toGoogle('renew-access', 'Renovar acesso'),
      }
    case 'drive-missing':
      return {
        text: withReason(warning, 'Sem o Google Drive, o que você muda fica só neste aparelho.'),
        action: toGoogle('badge-connect-drive', 'Conectar ao Drive'),
      }
    case 'banks-missing':
      return {
        text: 'Sem o Pluggy, suas contas não se atualizam neste aparelho.',
        action: settingsLink('Conectar ao Pluggy'),
      }
    case 'drive':
      return { text: `Google Drive: ${warning.problem}` }
    case 'bank':
      return { text: warning.problem }
  }
}

function warningItem(warning: Warning, { screen, isOnline }: SyncBadgeData) {
  const { text, action = '' } = warningText(warning, screen)
  return html`<div ${'problem' in warning ? html`class="problem"` : ''}><p class="attention break-words">${text}</p>${isOnline ? action : ''}</div>`
}

const syncButton = ({ isRunning, isConnecting, isOnline }: SyncBadgeData) =>
  html`<button type="button" id="sync" class="button-quiet w-full" data-on:click="@post('/sync/now')" ${isRunning || isConnecting || !isOnline ? 'disabled' : ''}>${isRunning ? 'Sincronizando…' : 'Sincronizar agora'}</button>`

function details(data: SyncBadgeData) {
  const { canSync, banks, drive, warnings, now } = data
  return html`${canSync ? syncButton(data) : ''}
${warnings.map((warning) => warningItem(warning, data))}
${banks.isConnected ? html`<p>Bancos: ${banks.lastAt ? `lidos em ${instantLabel(banks.lastAt)}` : 'ainda não lidos'}</p>` : ''}
${drive ? html`<p id="drive-exchange">Google Drive: ${drive.lastAt ? `última troca em ${instantLabel(drive.lastAt)}` : 'nada foi trocado ainda'}</p>` : ''}
${drive?.changes ? pendingList(drive.changes, (drive.retryAt ?? 0) - now) : ''}`
}

/** Vazio sem nada para sincronizar. */
function timing(data: SyncBadgeData, { second, isWarning }: ReturnType<typeof lines>) {
  if (!data.canSync || data.isConnecting) return ''
  const label = data.isRunning ? second : `${lastLabel(data)}. ${nextLabel(data)}.`
  return html`<p class="tabular-nums ${isWarning ? '' : 'md:hidden'}">${label}</p>`
}

/**
 * O estado da sincronização, no menu de todas as telas. Um toque abre os detalhes, o botão de sincronizar e os avisos.
 * Leva junto o que a tela já mostra (`revision`), para a próxima conexão mandar só o que mudar.
 */
export function syncBadge(data: SyncBadgeData, revision = '') {
  const signals = `{revision: '${revision}', changes: '${data.drive?.changes?.key ?? ''}'}`
  const shown = lines(data)
  const { first, second, isWarning } = shown
  // O estado é trocado a cada segundo: sem preservar o `open`, os detalhes se fechariam sozinhos.
  return html`<details id="sync-badge" class="text-sm text-muted max-md:fixed max-md:right-0 max-md:top-[env(safe-area-inset-top)] md:mt-auto md:border-t md:border-line md:pt-2" data-preserve-attr="open" data-signals="${signals}">
<summary class="flex min-h-14 cursor-pointer list-none items-center gap-2.5 px-4 md:pr-0 md:pl-3">
${ring(data)}
<span class="min-w-0"><span class="whitespace-nowrap ${isWarning ? 'inline-block rounded-sm bg-attention px-1 leading-snug font-medium text-on-attention' : 'font-medium text-ink'}">${first}</span> <span class="block truncate tabular-nums max-md:hidden">${second}</span></span>
</summary>
<div class="max-h-[60dvh] space-y-2 overflow-y-auto px-4 pb-4 max-md:fixed max-md:inset-x-0 max-md:border-b max-md:border-line max-md:bg-panel max-md:pt-3 max-md:shadow-lg md:px-3">
${timing(data, shown)}
${details(data)}</div></details>`
}

export const LIVE_RETRY_MS = 250

/**
 * O badge e a conexão por onde o service worker manda as novidades. Ela termina de tempos em
 * tempos, ou quando o navegador encerra o app, e a tela abre outra. Em segundo plano, fecha.
 * O evento `live` a recomeça, para quando o endereço muda sem sair da tela.
 * `version` é a que desenhou a tela, e fica fora do badge para nunca ser trocada por outra.
 */
export const liveUpdates = (data: SyncBadgeData, revision: string, version: string) =>
  html`<div id="live" class="contents" data-signals="{version: '${version}'}" data-on:live="@post('/live' + location.pathname + location.search, {requestCancellation: 'cleanup', openWhenHidden: false, retry: 'always', retryInterval: ${LIVE_RETRY_MS}, retryMaxCount: Infinity})" data-init="el.dispatchEvent(new CustomEvent('live'))">${syncBadge(data, revision)}<span id="outdated" hidden></span></div>`

/** Avisa a tela desenhada por outra versão, que recarrega quando o dono não estiver no meio de algo (`src/client.ts`). */
export const outdatedScreen = html`<span id="outdated" hidden data-init="window.dispatchEvent(new CustomEvent('outdated'))"></span>`
