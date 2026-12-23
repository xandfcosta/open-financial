import { html } from 'hono/html'
import type { DriveReport } from '../../domain/ports.ts'
import type { ConnectedDrive, DriveStatus } from '../drive.ts'
import { instantLabel } from '../format.ts'
import { googleLink, waiting } from './feedback.ts'
import { mainClass } from './layout.ts'

const lastExchange = ({ finishedAt }: DriveReport) =>
  finishedAt ? `Última troca em ${instantLabel(finishedAt)}.` : 'Nada foi trocado ainda.'

function connected({ expired, account }: ConnectedDrive, report: DriveReport) {
  const { problem } = report
  return html`<p class="text-sm">Conectado${account ? html` como <strong>${account}</strong>` : ''}. ${lastExchange(report)}${expired ? ' O acesso venceu, o que é normal depois de uma hora.' : ''}</p>
${problem ? html`<p id="drive-problem" class="attention text-sm break-words">${problem}</p>` : ''}
<div class="flex flex-wrap gap-2">${
    expired
      ? googleLink({ id: 'renew-drive', href: '/drive/connect?silent=1', look: 'button' }, 'Renovar acesso')
      : html`<button type="button" id="sync-drive" class="button" data-on:click="@post('/drive/sync')" data-indicator:_exchanging ${waiting('_exchanging', 'Trocar agora', 'Trocando com o Drive…')}>Trocar agora</button>`
  }
<button type="button" id="disconnect-drive" class="button-quiet" data-on:click="@post('/drive/disconnect')" data-indicator:_leaving_drive ${waiting('_leaving_drive', 'Desconectar', 'Desconectando…')}>Desconectar</button></div>
<p class="text-sm text-muted">Desconectar vale só para este aparelho e não apaga nada do Drive. Para retirar a permissão de todos, use a página de segurança da sua conta Google.</p>`
}

export const driveSettings = (
  status: DriveStatus,
  report: DriveReport = {},
) => html`<div id="drive-settings" class="space-y-3">
<p class="text-sm text-muted">Opcional. Seus aparelhos trocam o histórico por uma pasta no seu Drive. O app só alcança os arquivos que ele mesmo criou.</p>
${status.connected ? connected(status, report) : googleLink({ id: 'connect-drive', href: '/drive/connect', look: 'button' }, 'Conectar Google Drive')}
</div>`

/** Para onde o Google volta. O acesso vem depois do "#", que só a página enxerga. */
export const driveCallback = () => html`<main class="${mainClass}">
<h1>Google Drive</h1>
<p id="drive-message" role="status" class="mt-4">Conectando…</p>
<p id="drive-retry" class="mt-4 flex gap-2" hidden><a class="button" href="/drive/connect">Tentar de novo</a><a class="button-quiet" href="/settings">Voltar aos Ajustes</a></p>
<script type="module" src="/assets/drive-callback.js"></script>
</main>`
