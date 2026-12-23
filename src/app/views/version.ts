import { html } from 'hono/html'
import type { AppVersion } from '../deps.ts'
import { instantLabel } from '../format.ts'
import type { Fragment } from '../stream.ts'
import { waiting } from './feedback.ts'

const label = ({ builtAt, commit }: AppVersion) => `${instantLabel(builtAt)} (${commit})`

const status = (content: Fragment | string) =>
  html`<div id="version-status" role="status" class="space-y-3 text-sm text-muted">${content}</div>`

/** A versão deste aparelho aparece na hora; a comparação com o site chega depois. */
export const versionSettings = (
  current: AppVersion,
) => html`<p id="app-version" class="text-sm">Versão de ${label(current)}</p>
<div data-init="@get('/version')">${status('Conferindo se é a mais recente…')}</div>`

export function versionStatus(current: AppVersion, latest: AppVersion | undefined) {
  if (!latest) return status('Não deu para conferir se há uma versão nova: o site do app não respondeu.')
  if (latest.id === current.id) return status('Este aparelho está na versão mais recente.')
  return status(html`<p class="font-medium text-ink">Há outra versão publicada, de ${label(latest)}.</p>
<button type="button" id="update-app" class="button" data-on:click="@post('/version/update')" data-indicator:_updating ${waiting('_updating', 'Atualizar', 'Baixando a versão nova…')}>Atualizar</button>
<p>Seus dados continuam aqui.</p>`)
}

export const versionUpdating = () => status('Atualizando. A página recarrega sozinha quando terminar…')
