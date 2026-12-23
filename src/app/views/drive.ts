import { html } from 'hono/html'
import type { DriveReport } from '../../domain/ports.ts'
import type { ConnectedDrive, DriveStatus } from '../drive.ts'
import { instantLabel } from '../format.ts'
import { mainClass } from './layout.ts'

const lastExchange = ({ finishedAt }: DriveReport) =>
  finishedAt ? `Última troca em ${instantLabel(finishedAt)}.` : 'Nada foi trocado ainda.'

function connected({ expired, account }: ConnectedDrive, report: DriveReport) {
  const { problem } = report
  return html`<p class="text-sm">Conectado${account ? html` como <strong>${account}</strong>` : ''}. ${lastExchange(report)}${expired ? ' O acesso venceu, o que é normal depois de uma hora.' : ''}</p>
${problem ? html`<p id="drive-problem" class="text-sm font-medium text-warning break-words">${problem}</p>` : ''}
<div class="flex flex-wrap gap-2">${
    expired
      ? html`<a id="renew-drive" class="button" href="/drive/connect?silent=1">Renovar acesso</a>`
      : html`<button type="button" id="sync-drive" class="button" data-on:click="@post('/drive/sync')" data-indicator:exchanging data-attr:disabled="$exchanging">Trocar agora</button>`
  }
<button type="button" id="disconnect-drive" class="button-quiet" data-on:click="@post('/drive/disconnect')">Desconectar</button></div>
<p class="text-sm text-muted">Desconectar vale só para este aparelho e não apaga nada do Drive. Para retirar a permissão de todos, use a página de segurança da sua conta Google.</p>`
}

export const driveSettings = (
  status: DriveStatus,
  report: DriveReport = {},
) => html`<div id="drive-settings" class="space-y-3">
<p class="text-sm text-muted">Opcional. Seus aparelhos trocam o histórico por uma pasta no seu Drive. O app só alcança os arquivos que ele mesmo criou.</p>
${status.connected ? connected(status, report) : html`<a id="connect-drive" class="button" href="/drive/connect">Conectar Google Drive</a>`}
</div>`

/** Para onde o Google volta. O acesso vem depois do "#", que só a página enxerga. */
export const driveCallback = () => html`<main class="${mainClass}">
<h1 class="text-2xl font-semibold tracking-tight">Google Drive</h1>
<p id="drive-message" role="status" class="mt-4">Conectando…</p>
<p id="drive-retry" class="mt-4 flex gap-2" hidden><a class="button" href="/drive/connect">Tentar de novo</a><a class="button-quiet" href="/settings">Voltar aos Ajustes</a></p>
<script type="module" src="/assets/drive-callback.js"></script>
</main>`
