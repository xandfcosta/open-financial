import { html } from 'hono/html'
import type { DriveReport } from '../../domain/ports.ts'
import type { ConnectedDrive, DriveStatus } from '../drive.ts'
import { instantLabel } from '../format.ts'
import { mainClass } from './layout.ts'

function connected({ expired, account }: ConnectedDrive, { finishedAt, problem, receiveProblem }: DriveReport) {
  const exchanged = finishedAt ? `Última troca em ${instantLabel(finishedAt)}.` : 'Nada foi trocado ainda.'
  // Sem internet, receber e enviar falham pelo mesmo motivo: basta dizer uma vez.
  const problems = [...new Set([receiveProblem, problem])].filter(Boolean).join(' ')
  return html`<p class="text-sm">Conectado${account ? html` como <strong>${account}</strong>` : ''}. ${exchanged}${expired ? ' O acesso venceu, o que é normal depois de uma hora.' : ''}</p>
${problems ? html`<p id="drive-problem" class="text-sm font-medium text-warning break-words">${problems}</p>` : ''}
<div class="flex flex-wrap gap-2">${
    expired
      ? html`<a id="renew-drive" class="button" href="/drive/connect?silent=1">Renovar acesso</a>`
      : html`<button type="button" id="sync-drive" class="button" data-on:click="@post('/drive/sync')" data-indicator:exchanging data-attr:disabled="$exchanging">Sincronizar agora</button>`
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
