import { html } from 'hono/html'
import type { Fragment } from '../stream.ts'
import { commandInput, NEW_COMMAND } from './command.ts'
import { waiting } from './feedback.ts'

/**
 * O que o dono digita numa ficha se guarda junto, num botão fixo no pé dela. Os campos ficam espalhados entre as linhas,
 * que são outros formulários, e dizem de qual são com `form="…"`. Como o formulário não os envolve, quem nota a mudança é
 * este quadro.
 */
export function typedFields(formId: string, content: Fragment) {
  const form = `document.getElementById('${formId}')`
  const state = `String(new URLSearchParams(new FormData(${form})))`
  return html`<div class="space-y-4" data-init="$_typed_saved = ${state}; $_typed_ready = false" data-on:input="evt.target.form === ${form} && ($_typed_ready = ${form}.checkValidity() && ${state} !== $_typed_saved)">${content}</div>`
}

/** O formulário de `typedFields`, sempre à vista no pé da ficha. O botão só libera com algo diferente do que está salvo. */
export const typedForm = ({
  id,
  path,
  label,
  fields,
  problem,
}: {
  id: string
  path: string
  label: string
  fields?: Fragment
  problem?: Fragment
}) =>
  html`<form id="${id}" class="sheet-foot" autocomplete="off" data-indicator:_saving_typed data-on:submit="${NEW_COMMAND}; @post('${path}', {contentType: 'form'}); $_typed_saved = String(new URLSearchParams(new FormData(el))); $_typed_ready = false">${commandInput}${fields ?? ''}${problem ?? ''}
<button class="button w-full" ${waiting('_saving_typed', label, 'Guardando…', '_typed_ready')} disabled>${label}</button></form>`
