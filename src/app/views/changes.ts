import { html } from 'hono/html'
import { countdownLabel, dayLabel } from '../format.ts'
import type { Change, ChangeState, PendingChanges } from '../pending.ts'

const LISTED = 20

const spinner = html`<svg viewBox="0 0 24 24" class="size-3.5 shrink-0 animate-spin" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><circle cx="12" cy="12" r="9" pathLength="100" stroke-dasharray="30 100"/></svg>`
const dot = html`<span class="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true"></span>`
const MARKS = {
  waiting: { icon: dot, label: 'Na fila', look: '' },
  sending: { icon: spinner, label: 'Enviando…', look: '' },
  arrived: { icon: '✓', label: 'Chegou ao Drive', look: 'text-good' },
  local: { icon: '', label: 'Só neste aparelho', look: 'rounded-sm bg-attention px-1 font-medium text-on-attention' },
} satisfies Record<ChangeState, unknown>

/** Onde está a mudança que o dono fez na transação. Vazia, guarda o lugar para a próxima. */
export function changeMark(transactionId: string, state: ChangeState | undefined) {
  if (!state) return html`<span id="change-${transactionId}" class="change"></span>`
  const { icon, label, look } = MARKS[state]
  return html`<span id="change-${transactionId}" class="change inline-flex shrink-0 items-center gap-1 ${look}">${icon}${label}</span>`
}

const changeRow = ({ title, what, day }: Change) =>
  html`<li class="border-b border-line py-2 last:border-0"><p class="truncate text-ink">${title}</p><p class="truncate">${what}${day ? ` · ${dayLabel(day)}` : ''}</p></li>`

function heading({ state, waiting }: PendingChanges) {
  const count = waiting.length === 1 ? '1 mudança' : `${waiting.length} mudanças`
  if (state === 'sending') return `Enviando ${count} ao Google Drive…`
  return state === 'local' ? `${count} só neste aparelho` : `${count} na fila para o Google Drive`
}

/** O que o dono mudou e ainda não foi ao Drive, item por item. `retryIn` é a espera depois de uma falha. */
export function pendingList(changes: PendingChanges, retryIn: number) {
  const { state, waiting } = changes
  if (!waiting.length)
    return html`<p id="pending-changes">${state === 'local' ? 'Nenhuma mudança sua está esperando.' : 'Suas mudanças já estão no Drive.'}</p>`
  const hidden = waiting.length - LISTED
  return html`<section id="pending-changes"><p class="font-medium text-ink">${heading(changes)}</p>
${state === 'waiting' && retryIn > 0 ? html`<p class="tabular-nums">O Google Drive não respondeu bem. O app tenta de novo em ${countdownLabel(retryIn)}.</p>` : ''}
<ul class="mt-1">${waiting.slice(0, LISTED).map(changeRow)}</ul>${hidden > 0 ? html`<p>e mais ${hidden}</p>` : ''}</section>`
}
