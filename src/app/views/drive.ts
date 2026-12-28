import { html } from 'hono/html'
import type { DriveReport } from '../../domain/ports.ts'
import type { ConnectedDrive, DriveStatus } from '../drive.ts'
import { instantLabel } from '../format.ts'
import type { PendingChanges } from '../pending.ts'
import { googleLink, waiting } from './feedback.ts'
import { mainClass } from './layout.ts'
import { infoRow, initials } from './rows.ts'
import { sheet } from './sheet.ts'

export type DriveData = { status: DriveStatus; report?: DriveReport; changes?: PendingChanges }

const changeCount = (count: number) => (count === 1 ? '1 mudança' : `${count} mudanças`)

/** Muda sozinha enquanto as mudanças vão ao Drive. */
export function toSendRow(changes: PendingChanges | undefined) {
  const count = changes?.waiting.length ?? 0
  const label = count ? changeCount(count) : 'Nada'
  return infoRow('drive-to-send', {
    label: 'A enviar',
    value: count && changes?.state === 'sending' ? `Enviando ${label}…` : label,
  })
}

const openSheet = (path: string) => html`data-on:click="@get('${path}')"`

const loginProblem = (problem: string) => html`<p id="drive-login-problem" class="attention text-sm">${problem}</p>`

function connected({ expired, account }: ConnectedDrive, { report = {}, changes }: DriveData) {
  const { problem, finishedAt } = report
  return html`${account ? html`<div class="flex items-center gap-3">${initials(account.name ?? account.email)}<p class="min-w-0"><span class="block truncate font-medium">${account.name ?? account.email}</span>${account.name ? html`<span class="block truncate text-sm text-muted">${account.email}</span>` : ''}</p></div>` : ''}
${expired ? html`<p class="text-sm">Isso é normal depois de uma hora. Suas mudanças ficam neste aparelho até você renovar.</p>` : ''}
${report.loginProblem ? loginProblem(report.loginProblem) : ''}
${problem ? html`<p id="drive-problem" class="attention text-sm break-words">${problem}</p>` : ''}
<ul>${infoRow('drive-last', { label: 'Última troca', value: finishedAt ? instantLabel(finishedAt) : 'Ainda não' })}
${toSendRow(changes)}
${expired ? '' : infoRow('drive-folder', { label: 'Pasta no Drive', value: html`<a class="link" href="/drive/folder" target="_blank" rel="noopener">open-financial</a>` })}</ul>
<div class="flex flex-wrap gap-2">${
    expired
      ? // Recusado sem tela, o próximo pedido precisa poder mostrar uma.
        googleLink(
          {
            id: 'renew-drive',
            href: report.loginProblem ? '/drive/connect' : '/drive/connect?silent=1',
            look: 'button',
          },
          'Renovar acesso',
        )
      : html`<button type="button" id="sync-drive" class="button" data-on:click="@post('/drive/sync')" data-indicator:_exchanging ${waiting('_exchanging', 'Enviar e receber agora', 'Trocando com o Drive…')}>Enviar e receber agora</button>`
  }
<button type="button" id="switch-drive" class="button-quiet" ${openSheet('/drive/switch')}>Trocar de conta</button>
<button type="button" id="leave-drive" class="button-quiet" ${openSheet('/drive/leave')}>Desconectar</button></div>`
}

function statusLabel(status: DriveStatus) {
  if (!status.connected) return html`<p class="text-sm text-muted">Desconectado</p>`
  if (status.expired)
    return html`<p class="rounded-sm bg-attention px-1 text-sm font-medium text-on-attention">Acesso vencido</p>`
  return html`<p class="text-sm font-medium text-good">✓ Conectado</p>`
}

export const driveSettings = (data: DriveData) => html`<section id="drive-settings" class="panel space-y-3">
<div class="flex items-center justify-between gap-4"><h2>Google Drive</h2>${statusLabel(data.status)}</div>
${
  data.status.connected
    ? connected(data.status, data)
    : html`<p class="text-sm text-muted">Opcional. Seus aparelhos trocam o histórico por uma pasta no seu Drive. O app só alcança os arquivos que ele mesmo criou.</p>
${data.report?.loginProblem ? loginProblem(data.report.loginProblem) : ''}
${googleLink({ id: 'connect-drive', href: '/drive/connect', look: 'button' }, 'Conectar Google Drive')}`
}</section>`

export const switchDriveSheet = () =>
  sheet({
    key: 'switch-drive',
    title: 'Trocar de conta',
    isOpening: true,
    content: html`<p>O Google vai perguntar qual conta usar. O histórico deste aparelho vai para o Drive da conta nova, e o que está na antiga continua lá.</p>
<p>Se a conta nova já tiver dados deste app, os dois históricos se juntam aqui. Troque a conta também nos seus outros aparelhos, para eles continuarem iguais a este.</p>
${googleLink({ id: 'confirm-switch-drive', href: '/drive/connect?choose=1', look: 'button w-full' }, 'Escolher conta no Google')}`,
  })

export const leaveDriveSheet = (waitingCount: number) =>
  sheet({
    key: 'leave-drive',
    title: 'Desconectar o Drive',
    isOpening: true,
    content: html`<p>Este aparelho para de trocar mudanças com os outros. Nada é apagado, nem aqui nem no Drive.</p>
${waitingCount ? html`<p id="leave-waiting" class="font-medium text-bad">${changeCount(waitingCount)} ainda não ${waitingCount === 1 ? 'foi enviada e fica' : 'foram enviadas e ficam'} só aqui.</p>` : ''}
<p class="text-sm text-muted">Para retirar a permissão de todos os aparelhos, use a página de segurança da sua conta Google.</p>
<button type="button" id="disconnect-drive" class="button w-full" data-on:click="@post('/drive/disconnect')" data-indicator:_leaving_drive ${waiting('_leaving_drive', 'Desconectar', 'Desconectando…')}>Desconectar</button>`,
  })

/** Quando não dá para abrir a pasta no Google. */
export const missingFolder = (reason: string) => html`<main class="${mainClass}">
<h1>Pasta no Drive</h1><p class="mt-4">${reason}</p><p class="mt-4"><a class="button" href="/settings">Voltar aos Ajustes</a></p></main>`

/**
 * Para onde o Google volta. O acesso vem depois do "#", que só a página enxerga. Ela devolve o dono na hora à tela em que
 * ele estava, e só diz algo se não der.
 */
export const driveCallback = () => html`<main class="${mainClass}">
<h1 id="drive-title" hidden>Google Drive</h1>
<p id="drive-message" role="status" class="mt-4"></p>
<p id="drive-retry" class="mt-4 flex gap-2" hidden><a class="button" href="/drive/connect">Tentar de novo</a><a class="button-quiet" href="/settings">Voltar aos Ajustes</a></p>
<script type="module" src="/assets/drive-callback.js"></script>
</main>`
