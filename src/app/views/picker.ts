import { html } from 'hono/html'
import type { Fragment } from '../stream.ts'
import { commandInput, NEW_COMMAND } from './command.ts'
import { lineIcon } from './icons.ts'

/**
 * O seletor: a folha com as opções de um campo, que se abre até sobre uma ficha. É do navegador (`popover`), e por isso
 * continua aberta quando a tela embaixo se refaz, e um toque fora ou o Esc fecha só ela.
 */
export const picker = ({ id, title, content }: { id: string; title: string; content: Fragment }) =>
  html`<div id="${id}" class="picker" popover role="dialog" aria-label="${title}"><div class="mb-2 flex items-center justify-between gap-4"><h3 class="font-semibold">${title}</h3><button type="button" class="-mr-2 min-h-11 cursor-pointer rounded-lg px-2 text-sm text-muted hover:text-ink" popovertarget="${id}" popovertargetaction="hide">Fechar</button></div>
${content}</div>`

const pickerRow = ({
  id,
  label,
  value,
  content,
}: {
  id: string
  label: string
  value: Fragment | string
  content: Fragment
}) =>
  html`<div id="${id}"><button type="button" class="sheet-row w-full cursor-pointer text-left" popovertarget="${id}-picker" aria-haspopup="dialog"><span class="shrink-0 text-muted">${label}</span><span id="${id}-shown" class="ml-auto flex min-w-0 items-center gap-2 font-medium">${value}</span><span class="-mr-1 text-muted">${lineIcon('m10 7 5 5-5 5')}</span></button>
${picker({ id: id + '-picker', title: label, content })}</div>`

export type PickerOption = {
  value: string
  label: Fragment | string
  /** O que a opção faz, quando o nome não basta. */
  effect?: string
}

const optionButton = ({ value, label, effect }: PickerOption, isChosen: boolean, attributes: Fragment) =>
  html`<button value="${value}" aria-pressed="${String(isChosen)}" class="group flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-surface aria-pressed:bg-surface aria-pressed:font-semibold" ${attributes}><span class="min-w-0 flex-1"><span class="picker-label flex min-w-0 items-center gap-2">${label}</span>${effect ? html`<span class="block text-sm font-normal text-muted">${effect}</span>` : ''}</span><span class="hidden group-aria-pressed:block">${lineIcon('m5 12.5 4.5 4.5L19 7.5')}</span></button>`

/** O nome de uma opção, cortado se não couber, com a cor ou o desenho dela antes. */
export const optionLabel = (mark: Fragment, name: string) => html`${mark}<span class="truncate">${name}</span>`

/** Uma linha cuja escolha se grava ao tocar. Em `content` vão as opções, de `savedOptions`, e o que as explica. */
export const savedRow = ({
  id,
  label,
  value,
  form,
  content,
}: {
  id: string
  label: string
  value: Fragment | string
  form: { id: string; path: string; transactionId: string }
  content: Fragment
}) =>
  pickerRow({
    id,
    label,
    value,
    content: html`<form id="${form.id}" autocomplete="off" data-on:submit="${NEW_COMMAND}; document.getElementById('${id}-picker').hidePopover(); @post('${form.path}', {contentType: 'form'})">${commandInput}<input type="hidden" name="transactionId" value="${form.transactionId}">
${content}</form>`,
  })
export const savedOptions = (name: string, options: PickerOption[], chosen: string | undefined) =>
  html`${options.map((option) => optionButton(option, option.value === chosen, html`name="${name}"`))}`

/** Uma linha que só muda um campo do formulário `formId`, que se guarda depois. */
export function fieldPickerRow({
  id,
  label,
  name,
  formId,
  options,
  chosen,
}: {
  id: string
  label: string
  name: string
  formId: string
  options: PickerOption[]
  chosen: string
}) {
  const choose = `const field = document.getElementById('${id}-value'); field.value = el.value; document.getElementById('${id}-shown').replaceChildren(...el.querySelector('.picker-label').cloneNode(true).childNodes); for (const each of el.parentElement.children) each.setAttribute('aria-pressed', String(each === el)); document.getElementById('${id}-picker').hidePopover(); field.dispatchEvent(new Event('input', {bubbles: true}))`
  return pickerRow({
    id,
    label,
    value: options.find(({ value }) => value === chosen)?.label ?? '',
    content: html`<div>${options.map((option) => optionButton(option, option.value === chosen, html`type="button" data-on:click="${choose}"`))}</div><input type="hidden" id="${id}-value" name="${name}" form="${formId}" value="${chosen}">`,
  })
}
