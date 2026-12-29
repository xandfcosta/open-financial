import { html } from 'hono/html'
import { LOOKS, type Look } from '../../domain/ports.ts'
import type { AppVersion } from '../deps.ts'
import { monthLabel } from '../format.ts'
import { type BanksData, bankSettings } from './banks.ts'
import { commandInput, NEW_COMMAND } from './command.ts'
import { type DriveData, driveSettings } from './drive.ts'
import { waiting } from './feedback.ts'
import { option } from './filters.ts'
import { mainClass } from './layout.ts'
import { chevron, problemText } from './rows.ts'
import { closedSheet, sheet } from './sheet.ts'
import { versionSettings } from './version.ts'

export type CarryStartData = { months: string[]; chosen: string }
/** `drive` é ausente quando o app foi gerado sem ele. */
export type ConnectionsData = { drive?: DriveData; banks: BanksData }
export type SettingsData = {
  connections: ConnectionsData
  carryStart: CarryStartData
  look: Look
  persistent: boolean
  version: AppVersion
}

/** A parte dos Ajustes que se atualiza sozinha. */
export const connectionSettings = ({ drive, banks }: ConnectionsData) =>
  html`<div id="connections" class="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">${drive ? driveSettings(drive) : ''}${bankSettings(banks)}</div>`

export const carrySettings = ({ months, chosen }: CarryStartData) =>
  html`<form id="carry-start" autocomplete="off" class="panel mt-4" data-on:change="${NEW_COMMAND}; @post('/carry-start', {contentType: 'form'})">${commandInput}
<h2>Sobra do mês</h2>
<p class="text-sm text-muted">O que sobra num mês passa para o seguinte. O mês escolhido começa com o que havia nas contas, menos a fatura fechada que ainda não estava paga.</p>
<label class="mt-3 block text-sm font-medium sm:max-w-xs">Começar em <select class="field min-h-11" name="month">${months.map((month) => option(month, monthLabel(month), chosen))}</select></label></form>`

const LOOK_LABELS: Record<Look, string> = { system: 'Igual ao sistema', light: 'Clara', dark: 'Escura' }

const lookChoice = (look: Look, isChosen: boolean) =>
  html`<label class="flex-auto cursor-pointer whitespace-nowrap"><input type="radio" name="look" value="${look}" class="peer sr-only" ${isChosen ? 'checked' : ''}><span class="flex min-h-11 items-center justify-center rounded-lg border border-edge px-3 text-center peer-checked:border-ink peer-checked:bg-ink peer-checked:font-semibold peer-checked:text-on-ink peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus">${LOOK_LABELS[look]}</span></label>`

/** O `data-init` roda de novo quando a escolha muda e a aplica na página aberta. */
export const lookSettings = (
  current: Look,
) => html`<form id="look" autocomplete="off" class="panel mt-4" data-init="document.documentElement.dataset.look = '${current}'" data-on:change="@post('/look', {contentType: 'form'})">
<fieldset><legend class="text-lg font-semibold [font-stretch:120%]">Aparência</legend>
<p class="text-sm text-muted">Vale só para este aparelho.</p>
<div class="mt-3 flex flex-wrap gap-2">${LOOKS.map((look) => lookChoice(look, look === current))}</div></fieldset></form>`

export const eraseProblem = (problem?: string) => problemText('erase-problem', problem)

/** O que o dono ajustou e não salvou mora na aba, fora do alcance do service worker. */
export const erasedSheet = () => closedSheet('sessionStorage.clear(); ')

export const eraseSheet = () =>
  sheet({
    key: 'erase',
    title: 'Apagar os dados deste aparelho',
    isOpening: true,
    content: html`<p>Remove daqui as contas, as transações, o histórico e os acessos ao Pluggy e ao Google.</p>
<p class="font-medium text-bad">Não dá para desfazer. O que ainda não foi para o Google Drive se perde: se quiser guardar, exporte antes.</p>
<p class="text-sm text-muted">O que já está no Drive continua lá e volta para cá se você conectar o Drive de novo.</p>
${eraseProblem()}
<button type="button" id="confirm-erase" class="button w-full bg-bad" data-on:click="@post('/erase')" data-indicator:_erasing ${waiting('_erasing', 'Apagar tudo deste aparelho', 'Apagando…')}>Apagar tudo deste aparelho</button>`,
  })

/** Páginas estáticas de src/assets: abrem também para quem não tem o app, como o Google pede. */
const ABOUT_PAGES = [
  { href: '/about.html', label: 'O que é o Open Financial' },
  { href: '/pluggy.html', label: 'Como conectar os seus bancos' },
  { href: '/privacy.html', label: 'Política de privacidade' },
  { href: '/terms.html', label: 'Termos de serviço' },
]

export const settings = ({ connections, carryStart, look, persistent, version }: SettingsData) => {
  const row = 'flex min-h-14 w-full cursor-pointer items-center gap-4 py-2 text-left hover:underline'
  return html`<main id="settings" class="${mainClass}">
<h1>Ajustes</h1>
${connectionSettings(connections)}
${carrySettings(carryStart)}
${lookSettings(look)}
<section class="panel mt-4"><h2>Este aparelho</h2>
<ul class="divide-y divide-line"><li><a id="export" class="${row}" href="/export"><span class="min-w-0 flex-1">Exportar tudo<span class="block text-sm text-muted">Um arquivo com o histórico completo, sem as chaves</span></span>${chevron}</a></li>
<li><button type="button" id="import" class="${row}" data-on:click="@get('/import')"><span class="min-w-0 flex-1">Importar um arquivo<span class="block text-sm text-muted">Junta ao que está aqui o histórico que você exportou</span></span>${chevron}</button></li>
<li class="space-y-2 py-3">${versionSettings(version)}</li>
<li class="py-3"><p id="storage-status" class="text-sm ${persistent ? 'text-muted' : 'text-bad'}">${persistent ? 'O navegador protege estes dados contra limpeza automática.' : 'O navegador pode apagar estes dados se faltar espaço. Instalar o app costuma evitar isso; exporte de vez em quando.'}</p></li>
<li><button type="button" id="erase" class="${row}" data-on:click="@get('/erase')"><span class="min-w-0 flex-1"><span class="font-medium text-bad">Apagar os dados deste aparelho</span><span class="block text-sm text-muted">O que já está no Drive continua lá</span></span>${chevron}</button></li></ul></section>
<section id="about" class="panel mt-4"><h2>Sobre o app</h2>
<ul class="divide-y divide-line">${ABOUT_PAGES.map(({ href, label }) => html`<li><a class="${row}" href="${href}"><span class="min-w-0 flex-1">${label}</span>${chevron}</a></li>`)}</ul></section>
</main>`
}
