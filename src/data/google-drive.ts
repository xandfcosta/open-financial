import { type Drive, DriveAccessRefused, DriveAppRefused, DriveOverloaded } from '../domain/ports.ts'

// Só alcança os arquivos que o próprio app criou (ADR 0006).
const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const REFUSALS: Record<string, string> = {
  access_denied: 'O acesso não foi autorizado na tela do Google.',
  interaction_required: 'O Google pediu que você confirme a conta.',
  login_required: 'O Google pediu que você entre na conta de novo.',
  consent_required: 'O Google pediu que você autorize o app de novo.',
}

/** O que o Google responde quando o app está desligado, sem a permissão ou barrado pela organização da conta. */
const APP_REFUSALS = ['accessNotConfigured', 'insufficientPermissions', 'domainPolicy']

// Marcam o que é do app. O protótipo usou outras, e os arquivos de teste dele não podem entrar aqui.
const FOLDER_MARK = 'ledger-folder'
const EVENTS_FOLDER_MARK = 'events-folder'
const DEVICE_FOLDER_MARK = 'device-folder'
const README_MARK = 'readme'
const EVENTS_MARK = 'ledger-events'

const README = `# Open Financial

Esta pasta é o banco de dados que os seus aparelhos dividem. O app cuida dela sozinho.

- \`eventos/\`: o histórico, com uma pasta para cada aparelho. Cada arquivo é um pedaço dele e
  nunca muda depois de enviado. Pode abrir e copiar, mas não edite: o app recusa um arquivo
  alterado. De tempos em tempos, o app junta os pequenos num só e manda os antigos para a lixeira.
- Arquivos \`.json\` soltos aqui são de versões antigas do app e continuam valendo.

Você pode mover ou renomear pastas, porque o app acha os arquivos por uma marca. Um arquivo
apagado volta enquanto algum aparelho tiver aqueles dados.
`

type Properties = Record<string, string>
const ROOT_MARKS: Properties = { openFinancial: FOLDER_MARK }
const quoted = (text: string) => "'" + text.replace(/[\\']/g, '\\$&') + "'"
/** Pede ao Drive o que tem todas estas marcas. Quem está numa pasta apagada também não conta. */
const having = (properties: Properties) =>
  Object.entries(properties)
    .map(([key, value]) => `appProperties has { key=${quoted(key)} and value=${quoted(value)} }`)
    .concat('trashed = false')
    .join(' and ')

type Options = { clientId: string; redirectUri: string; loginUrl: string; apiUrl: string }

export function createGoogleDrive({ clientId, redirectUri, loginUrl, apiUrl }: Options): Drive {
  async function request(step: string, token: string, path: string, init: RequestInit = {}) {
    const headers = { ...init.headers, Authorization: 'Bearer ' + token }
    const response = await fetch(apiUrl + path, { ...init, headers, signal: AbortSignal.timeout(60_000) }).catch(() => {
      throw new Error('Não foi possível falar com o Google Drive; confira a internet.')
    })
    if (response.ok) return response
    if (response.status === 401) throw new DriveAccessRefused('O Google recusou o acesso. Renove em Ajustes.')
    const body = await response.json().catch(() => null)
    const reason = body?.error?.errors?.[0]?.reason
    if (reason === 'storageQuotaExceeded') throw new Error('Seu Google Drive está sem espaço.')
    if (APP_REFUSALS.includes(reason)) throw new DriveAppRefused(`O Google recusou o app (${reason}).`)
    const problem = `O Drive respondeu ${response.status} em ${step}${reason ? ` (${reason})` : ''}.`
    // O limite de pedidos chega como 429 ou como 403 com este motivo.
    if (response.status === 429 || response.status >= 500 || /rateLimitExceeded/i.test(reason ?? ''))
      throw new DriveOverloaded(problem)
    throw new Error(problem)
  }

  async function find(token: string, properties: Properties) {
    // Dois aparelhos podem criar a mesma pasta juntos: todos ficam com a mais antiga.
    const query = new URLSearchParams({
      q: having(properties),
      fields: 'files(id)',
      orderBy: 'createdTime',
      pageSize: '1',
    })
    const found = await request('busca da pasta', token, '/drive/v3/files?' + query)
    return ((await found.json()) as { files: { id: string }[] }).files[0]?.id
  }

  async function createFolder(token: string, name: string, properties: Properties, parent?: string) {
    const created = await request('criação da pasta', token, '/drive/v3/files?fields=id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        mimeType: 'application/vnd.google-apps.folder',
        parents: parent && [parent],
        appProperties: properties,
      }),
    })
    return ((await created.json()) as { id: string }).id
  }

  async function upload(token: string, metadata: object, type: string, content: string) {
    const boundary = 'of-' + crypto.randomUUID()
    const part = (partType: string, text: string) =>
      `--${boundary}\r\nContent-Type: ${partType}; charset=UTF-8\r\n\r\n${text}\r\n`
    const created = await request('envio', token, '/upload/drive/v3/files?uploadType=multipart&fields=id', {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
      body: part('application/json', JSON.stringify(metadata)) + part(type, content) + `--${boundary}--`,
    })
    return ((await created.json()) as { id: string }).id
  }

  async function openEventsFolder(token: string) {
    const marks = { openFinancial: EVENTS_FOLDER_MARK }
    const found = await find(token, marks)
    if (found) return found
    const root = (await find(token, ROOT_MARKS)) ?? (await createFolder(token, 'open-financial', ROOT_MARKS))
    const readmeMarks = { openFinancial: README_MARK }
    if (!(await find(token, readmeMarks)))
      await upload(token, { name: 'LEIA-ME.md', parents: [root], appProperties: readmeMarks }, 'text/markdown', README)
    return createFolder(token, 'eventos', marks, root)
  }

  return {
    isReachable: () =>
      // Sem o acesso, a resposta é uma recusa, e ela já prova que há internet.
      fetch(apiUrl + '/drive/v3/about', { signal: AbortSignal.timeout(5000) }).then(
        () => true,
        () => false,
      ),

    loginOrigin: new URL(loginUrl).origin,

    loginUrl({ state, silent, choose, account }) {
      const query = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'token',
        scope: SCOPE,
        state,
      })
      if (silent) query.set('prompt', 'none')
      else if (choose) query.set('prompt', 'select_account')
      // Com várias contas abertas, o Google só dispensa a escolha se souber qual usar.
      if (account) query.set('login_hint', account)
      return `${loginUrl}?${query}`
    },

    readLogin(answer) {
      const fields = new URLSearchParams(answer)
      const state = fields.get('state')
      const error = fields.get('error')
      if (error) return { state, refusal: REFUSALS[error] ?? `O Google não liberou o acesso (${error}).` }
      if (!fields.get('scope')?.split(' ').includes(SCOPE))
        return { state, refusal: 'A permissão do Drive não foi marcada na tela do Google.' }
      const token = fields.get('access_token')
      const lifetimeMs = Number(fields.get('expires_in')) * 1000
      if (!token || !(lifetimeMs > 0)) return { state, refusal: 'O Google mandou uma resposta incompleta.' }
      return { state, token, lifetimeMs }
    },

    async account(token) {
      const response = await request(
        'identificação da conta',
        token,
        '/drive/v3/about?fields=user(displayName,emailAddress)',
      )
      const { user } = (await response.json()) as { user?: { displayName?: string; emailAddress?: string } }
      return user?.emailAddress ? { email: user.emailAddress, name: user.displayName || undefined } : undefined
    },

    async folderUrl(token) {
      const id = await find(token, ROOT_MARKS)
      return id && 'https://drive.google.com/drive/folders/' + encodeURIComponent(id)
    },

    async openFolder(token, device) {
      const marks = { openFinancial: DEVICE_FOLDER_MARK, device }
      return (await find(token, marks)) ?? createFolder(token, device, marks, await openEventsFolder(token))
    },

    async listEventFiles(token) {
      const files: { id: string; name: string }[] = []
      let pageToken: string | undefined
      do {
        const query = new URLSearchParams({
          q: having({ openFinancial: EVENTS_MARK }),
          fields: 'nextPageToken,files(id,name)',
          pageSize: '1000',
        })
        if (pageToken) query.set('pageToken', pageToken)
        const response = await request('listagem', token, '/drive/v3/files?' + query)
        const page = (await response.json()) as { files: typeof files; nextPageToken?: string }
        files.push(...page.files)
        pageToken = page.nextPageToken
      } while (pageToken)
      return files
    },

    async readEventFile(token, id) {
      const response = await request('leitura', token, `/drive/v3/files/${encodeURIComponent(id)}?alt=media`)
      return response.text()
    },

    createEventFile: (token, folderId, name, json) =>
      upload(
        token,
        { name, parents: [folderId], appProperties: { openFinancial: EVENTS_MARK } },
        'application/json',
        json,
      ),

    async trashEventFile(token, id) {
      await request('limpeza', token, `/drive/v3/files/${encodeURIComponent(id)}?fields=id`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }),
      })
    },

    async newsMarker(token) {
      const response = await request('consulta de novidades', token, '/drive/v3/changes/startPageToken')
      return ((await response.json()) as { startPageToken: string }).startPageToken
    },

    async hasNews(token, marker) {
      const query = new URLSearchParams({
        pageToken: marker,
        fields: 'nextPageToken,changes(fileId)',
        pageSize: '1',
        spaces: 'drive',
      })
      const response = await request('consulta de novidades', token, '/drive/v3/changes?' + query)
      const page = (await response.json()) as { changes: unknown[]; nextPageToken?: string }
      // Uma página vazia pode ter outra depois; na dúvida, há novidade.
      return page.changes.length > 0 || Boolean(page.nextPageToken)
    },
  }
}
