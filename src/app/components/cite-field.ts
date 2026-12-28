/**
 * O `#` na descrição da ficha: abre a lista de transações, e a escolhida entra no texto pelo nome. Ouve o documento
 * inteiro porque a ficha é refeita a cada vez que se guarda. O HTML é de `views/citations.ts`.
 */
const isWide = matchMedia('(min-width: 48rem)')

const find = <Found extends HTMLElement>(id: string) => document.getElementById(id) as Found | null
const field = () => find<HTMLTextAreaElement>('sheet-note')
const names = () => find<HTMLInputElement>('cited-names')
const picker = () => find('cite-picker')
const isOpen = () => Boolean(picker()?.matches(':popover-open'))

/** Onde está o `#` que o dono fechou com Esc. Ele não abre a lista de novo sozinho. */
let dismissedAt = -1

/** O que se digita depois do último `#`. Vazio se não há um, ou se ele já é de uma citada. */
function typedCitation(note: HTMLTextAreaElement) {
  const before = note.value.slice(0, note.selectionStart)
  const start = before.lastIndexOf('#')
  const text = before.slice(start + 1)
  const isCited = Object.keys(JSON.parse(names()?.value || '{}')).some(
    (name) => text.startsWith(name) && !/^[\p{L}\p{N}]/u.test(text.slice(name.length)),
  )
  if (start < 0 || isCited || /^\s|\n/.test(text)) return
  return { start, text }
}

const search = (q: string) =>
  picker()?.dispatchEvent(new CustomEvent('cite', { detail: { q, citedNames: names()?.value ?? '' } }))

function close() {
  if (isOpen()) picker()?.hidePopover()
}

function onNoteInput(note: HTMLTextAreaElement, event: Event) {
  const typed = typedCitation(note)
  if (typed?.text === '') dismissedAt = -1
  if (!typed || typed.start === dismissedAt) return close()
  const isDeleting = event instanceof InputEvent && event.inputType.startsWith('delete')
  // No celular a busca é no seletor, que só se abre ao digitar o `#`.
  if (!isWide.matches && (typed.text || isDeleting)) return
  if (!isOpen()) picker()?.showPopover({ source: note })
  search(typed.text)
  if (isWide.matches) return
  const box = find<HTMLInputElement>('cite-search')
  if (!box) return
  box.value = ''
  box.focus()
}

function cite(option: HTMLButtonElement) {
  const note = field()
  const typed = note && typedCitation(note)
  const known = names()
  const name = option.dataset.name
  if (!typed || !known || !name) return
  const problem = find('note-problem')
  const added = 1 + name.length - (note.selectionStart - typed.start)
  const hasRoom = note.value.length + added <= note.maxLength
  // O campo não barra sozinho o que não veio do teclado.
  if (problem) problem.textContent = hasRoom ? '' : `Não cabe mais nada: a descrição vai até ${note.maxLength} letras.`
  if (hasRoom) {
    known.value = JSON.stringify({ ...JSON.parse(known.value), [name]: option.value })
    note.setRangeText('#' + name, typed.start, note.selectionStart, 'end')
  }
  close()
  note.focus()
  if (hasRoom) note.dispatchEvent(new Event('input', { bubbles: true }))
}

const options = () => [...document.querySelectorAll<HTMLButtonElement>('#citable [role=option]')]

function moveChoice(step: number) {
  const all = options()
  if (!all.length) return
  const current = all.findIndex((option) => option.ariaSelected === 'true')
  const next = all[(current + step + all.length) % all.length]
  for (const option of all) option.ariaSelected = String(option === next)
  next.scrollIntoView({ block: 'nearest' })
  document.activeElement?.setAttribute('aria-activedescendant', next.id)
}

/**
 * Enter só vale para a lista do que está digitado agora, e não para a da busca anterior. Falso quando ela já chegou e
 * está vazia: aí ele é uma linha nova.
 */
function confirmChoice(typed: string) {
  if (find('citable')?.dataset.typed !== typed) return true
  const chosen = options().find((option) => option.ariaSelected === 'true')
  if (chosen) cite(chosen)
  return Boolean(chosen)
}

function startCiting(note: HTMLTextAreaElement) {
  const end = note.value.length
  note.focus()
  note.setRangeText(/\S$/.test(note.value) ? ' #' : '#', end, end, 'end')
  note.dispatchEvent(new Event('input', { bubbles: true }))
}

function editNote(note: HTMLTextAreaElement) {
  find('note-read')?.toggleAttribute('hidden', true)
  find('note-edit')?.toggleAttribute('hidden', false)
  note.focus()
  note.setSelectionRange(note.value.length, note.value.length)
}

document.addEventListener('input', (event) => {
  const note = field()
  if (note && event.target === note) onNoteInput(note, event)
  if (event.target === find('cite-search')) search((event.target as HTMLInputElement).value)
})

document.addEventListener('keydown', (event) => {
  const note = field()
  const box = find<HTMLInputElement>('cite-search')
  if (!note || !isOpen() || event.isComposing || (event.target !== note && event.target !== box)) return
  const typed = typedCitation(note)
  // O navegador fecha a lista: aqui só se lembra de qual `#` ela era.
  if (event.key === 'Escape') {
    dismissedAt = typed?.start ?? -1
    return
  }
  if (event.key === 'Enter') {
    const wanted = box && event.target === box ? box.value : (typed?.text ?? '')
    if (confirmChoice(wanted)) event.preventDefault()
    return
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  moveChoice(event.key === 'ArrowDown' ? 1 : -1)
  event.preventDefault()
})

document.addEventListener('click', (event) => {
  const note = field()
  if (!note || !(event.target instanceof Element)) return
  const option = event.target.closest<HTMLButtonElement>('#citable [role=option]')
  if (option) cite(option)
  else if (event.target.closest('#cite')) startCiting(note)
  else if (event.target.closest('#edit-note')) editNote(note)
  else if (event.target.closest('#note-read') && !event.target.closest('button') && !getSelection()?.toString())
    editNote(note)
})
