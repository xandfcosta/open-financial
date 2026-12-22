import { html } from 'hono/html'
import type { DriveReport } from '../../domain/ports.ts'
import type { ConnectedDrive, DriveStatus } from '../drive.ts'
import { instantLabel } from '../format.ts'
import { mainClass } from './layout.ts'

function connected({ expired, account }: ConnectedDrive, { finishedAt, problem }: DriveReport) {
  const sent = finishedAt ? `Tudo enviado até ${instantLabel(finishedAt)}.` : 'Nada foi enviado ainda.'
  return html`<p class="text-sm">Conectado${account ? html` como <strong>${account}</strong>` : ''}. ${sent}${expired ? ' O acesso venceu, o que é normal depois de uma hora.' : ''}</p>
${problem ? html`<p id="drive-problem" class="text-sm font-medium text-warning">${problem}</p>` : ''}
<div class="flex flex-wrap gap-2">${
    expired
      ? html`<a id="renew-drive" class="button" href="/drive/connect?silent=1">Renovar acesso</a>`
      : html`<button type="button" id="publish-drive" class="button" data-on:click="@post('/drive/publish')" data-indicator:publishing data-attr:disabled="$publishing">Enviar agora</button>`
  }
<button type="button" id="disconnect-drive" class="button-quiet" data-on:click="@post('/drive/disconnect')">Desconectar</button></div>
<p class="text-sm text-muted">Desconectar vale só para este aparelho e não apaga nada do Drive. Para retirar a permissão de todos, use a página de segurança da sua conta Google.</p>`
}

export const driveSettings = (
  status: DriveStatus,
  report: DriveReport = {},
) => html`<div id="drive-settings" class="space-y-3">
<p class="text-sm text-muted">Opcional. O app envia o histórico deste aparelho para uma pasta no seu Drive e só alcança os arquivos que ele mesmo criou. Receber em outro aparelho ainda não está pronto.</p>
${status.connected ? connected(status, report) : html`<a id="connect-drive" class="button" href="/drive/connect">Conectar Google Drive</a>`}
</div>`

/** Para onde o Google volta. O acesso vem depois do "#", que só a página enxerga. */
export const driveCallback = () => html`<main class="${mainClass}">
<h1 class="text-2xl font-semibold tracking-tight">Google Drive</h1>
<p id="drive-message" role="status" class="mt-4">Conectando…</p>
<p id="drive-retry" class="mt-4 flex gap-2" hidden><a class="button" href="/drive/connect">Tentar de novo</a><a class="button-quiet" href="/settings">Voltar aos Ajustes</a></p>
<script type="module" src="/assets/drive-callback.js"></script>
</main>`
