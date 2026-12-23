import { html } from 'hono/html'
import type { Tag } from '../../domain/tags.ts'
import type { AppVersion } from '../deps.ts'
import type { Fragment } from '../stream.ts'
import { waiting } from './feedback.ts'
import { mainClass } from './layout.ts'
import { tagSettings } from './tags.ts'
import { versionSettings } from './version.ts'

export type SettingsData = {
  hasCredential: boolean
  persistent: boolean
  hasDevCredential: boolean
  /** A seção do Google Drive, quando o app a oferece. */
  drive?: Fragment
  /** Por que o acesso não foi guardado. O que o dono digitou continua nos campos. */
  problem?: string
  /** Esvazia os campos do acesso, que acabou de ser guardado. */
  clearFields?: boolean
  eraseMessage?: string
  tags: Tag[]
  version: AppVersion
}

const credentialForm = ({
  hasCredential,
  hasDevCredential,
  problem,
  clearFields,
}: SettingsData) => html`<form id="credential-form" class="space-y-3" data-indicator:_saving data-on:input="$_credential_ready = el.checkValidity()" data-on:submit="@post('/credential', {contentType: 'form'})">
<p class="text-sm text-muted">${hasCredential ? 'Este aparelho já está conectado. Preencher de novo substitui o acesso.' : 'Os dados ficam cifrados neste aparelho e só são enviados ao Pluggy.'}</p>
<p class="text-sm"><a id="pluggy-passport" class="link" href="https://passport.pluggy.ai/" target="_blank" rel="noopener noreferrer">Abrir o Pluggy Passport</a> para conectar seus bancos e criar este acesso.</p>
<div id="credential-fields${clearFields ? `-${crypto.randomUUID()}` : ''}" class="space-y-3" data-init="$_credential_ready = el.closest('form').checkValidity()">
<label class="block text-sm font-medium">Client ID <input class="field" name="clientId" required autocomplete="off" spellcheck="false"></label>
<label class="block text-sm font-medium">Client Secret <input class="field" type="password" name="clientSecret" required autocomplete="off"></label>
<label class="block text-sm font-medium">Item IDs, um por linha <textarea class="field" name="itemIds" rows="2" required autocomplete="off" spellcheck="false"></textarea></label></div>
${problem ? html`<p role="alert" class="text-sm font-medium text-bad">${problem}</p>` : ''}
<div class="flex flex-wrap gap-2"><button class="button" ${waiting('_saving', 'Guardar', 'Guardando…', '_credential_ready')} disabled>Guardar</button>
${hasDevCredential ? html`<button type="button" id="dev-credential" class="button-quiet" data-on:click="@post('/dev/credential')">Usar o .env</button>` : ''}
${hasCredential ? html`<button type="button" id="disconnect" class="button-quiet" data-on:click="@post('/credential/forget')">Desconectar</button>` : ''}</div>
</form>`

export function settings(data: SettingsData) {
  const { persistent, drive, eraseMessage, version } = data
  const block = 'panel mt-4 space-y-3'
  return html`<main id="settings" class="${mainClass}">
<h1>Ajustes</h1>
<section class="${block}"><h2>Acesso ao Pluggy</h2>
${credentialForm(data)}
</section>
${
  drive
    ? html`<section class="${block}"><h2>Google Drive</h2>
${drive}
</section>`
    : ''
}
<section class="${block}"><h2>Tags</h2>
${tagSettings(data.tags)}
</section>
<section class="${block}"><h2>Seus dados</h2>
<p class="text-sm text-muted">O arquivo traz o histórico completo em JSON, sem as credenciais.</p>
<a id="export" class="button-quiet" href="/export">Exportar tudo</a>
<p id="storage-status" class="text-sm ${persistent ? 'text-muted' : 'text-bad'}">${persistent ? 'O navegador protege estes dados contra limpeza automática.' : 'O navegador pode apagar estes dados se faltar espaço. Instalar o app costuma evitar isso; exporte de vez em quando.'}</p>
</section>
<section class="${block}"><h2>Apagar deste aparelho</h2>
<p class="text-sm text-muted">Remove daqui as contas, as transações, o histórico e os acessos ao Pluggy e ao Google.</p>
${eraseMessage ? html`<p id="erase-message" role="status" class="text-sm font-medium text-ink">${eraseMessage}</p>` : ''}
<details id="erase" class="space-y-3"><summary class="button-quiet">Apagar os dados locais…</summary>
<p class="text-sm font-medium text-bad">Não dá para desfazer. O que ainda não foi para o Google Drive se perde: se quiser guardar, exporte antes.</p>
<p class="text-sm text-muted">O que já está no Drive continua lá e volta para cá se você conectar o Drive de novo.</p>
<button type="button" id="confirm-erase" class="button bg-bad" data-on:click="@post('/erase')" data-indicator:_erasing ${waiting('_erasing', 'Apagar tudo deste aparelho', 'Apagando…')}>Apagar tudo deste aparelho</button></details>
</section>
<section class="${block}"><h2>Versão do app</h2>
${versionSettings(version)}
</section>
</main>`
}
