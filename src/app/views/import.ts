import { html } from 'hono/html'
import { waiting } from './feedback.ts'
import { problemText } from './rows.ts'
import { sheet } from './sheet.ts'

const count = (total: number) => total.toLocaleString('pt-BR')

const result = (content: unknown) => html`<div id="import-result" class="space-y-4">${content}</div>`

export const importProblem = (problem: string) => result(problemText('import-problem', problem))

/** O que há no arquivo escolhido. Só com algo novo há o que importar. */
export function importSummary({ total, fresh }: { total: number; fresh: number }) {
  if (!fresh) return result(html`<p id="import-count">Tudo o que está no arquivo já está aqui.</p>`)
  const news = fresh === 1 ? '1 é novo' : `${count(fresh)} são novos`
  return result(html`<p id="import-count">O arquivo tem ${total === 1 ? '1 registro' : `${count(total)} registros`}, e <strong class="font-semibold">${news} aqui</strong>.</p>
<button class="button w-full" ${waiting('_importing', 'Importar', 'Importando…')}>Importar</button>`)
}

/** O arquivo não é guardado entre a conferência e a importação: ele vai de novo, e é conferido de novo. */
export const importSheet = () =>
  sheet({
    key: 'import',
    title: 'Importar um arquivo',
    isOpening: true,
    content: html`<p>Escolha um arquivo que você exportou deste app. O que já está aqui continua, e o que faltar entra junto.</p>
<p class="text-sm text-muted">Não dá para desfazer. Com o Google Drive conectado, o que entrar também vai para os seus outros aparelhos. As chaves dos bancos não estão no arquivo.</p>
<form id="import-form" class="space-y-4" enctype="multipart/form-data" autocomplete="off" data-on:submit="@post('/import', {contentType: 'form'})" data-indicator:_importing>
<label class="block text-sm font-medium">Arquivo<input class="field min-h-11" type="file" name="file" accept=".json,application/json" required data-on:change="el.files.length && @post('/import/check', {contentType: 'form'})"></label>
${result('')}</form>`,
  })
