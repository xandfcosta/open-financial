const API = 'https://www.googleapis.com'
const FOLDER_TYPE = 'application/vnd.google-apps.folder'
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
export type DriveFile = { id: string; name: string; createdTime: string }

export class DriveError extends Error {
  status: number
  constructor(status: number, step: string, reason?: string) {
    super(status === 401 ? 'O acesso ao Drive venceu ou foi recusado (401). Conecte de novo.' : `O Drive respondeu ${status} em ${step}${reason ? ` (${reason})` : ''}`)
    this.status = status
  }
}

export function authorizationUrl(options: { clientId: string; redirectUri: string; state: string; silent: boolean; account?: string }) {
  const query = new URLSearchParams({ client_id: options.clientId, redirect_uri: options.redirectUri, response_type: 'token', scope: DRIVE_SCOPE, state: options.state })
  if (options.silent) query.set('prompt', 'none')
  // Com várias contas abertas, o Google só dispensa a escolha se souber qual usar.
  if (options.account) query.set('login_hint', options.account)
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + query
}

async function request(step: string, token: string, path: string, init: RequestInit = {}) {
  const headers = { ...init.headers, Authorization: 'Bearer ' + token }
  const response = await fetch(API + path, { ...init, headers, signal: AbortSignal.timeout(60_000) })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new DriveError(response.status, step, body?.error?.errors?.[0]?.reason)
  }
  return response
}

export async function accountEmail(token: string) {
  const response = await request('identificação da conta', token, '/drive/v3/about?fields=user(emailAddress)')
  return ((await response.json()) as { user: { emailAddress?: string } }).user.emailAddress
}

/** `kind` marca o que é nosso: a busca não depende da pasta, que dois aparelhos podem criar ao mesmo tempo. */
async function find(token: string, kind: 'folder' | 'events'): Promise<DriveFile[]> {
  const files: DriveFile[] = []
  let pageToken: string | undefined
  do {
    const query = new URLSearchParams({
      q: `appProperties has { key='openFinancial' and value='${kind}' } and trashed = false`,
      fields: 'nextPageToken,files(id,name,createdTime)',
      orderBy: 'createdTime',
      pageSize: '1000',
    })
    if (pageToken) query.set('pageToken', pageToken)
    const page: { files: DriveFile[]; nextPageToken?: string } = await (await request('listagem', token, '/drive/v3/files?' + query)).json()
    files.push(...page.files)
    pageToken = page.nextPageToken
  } while (pageToken)
  return files
}
/** Só JSON: os primeiros testes deixaram na pasta arquivos cifrados, que não se leem mais. */
export const listEventFiles = async (token: string) => (await find(token, 'events')).filter((file) => file.name.endsWith('.json'))

export async function ensureFolder(token: string) {
  const [existing] = await find(token, 'folder')
  if (existing) return existing.id
  const response = await request('criação da pasta', token, '/drive/v3/files?fields=id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'open-financial (protótipo)', mimeType: FOLDER_TYPE, appProperties: { openFinancial: 'folder' } }),
  })
  return ((await response.json()) as { id: string }).id
}

/** Só cria: nenhum arquivo de eventos é alterado depois de enviado. */
export async function uploadEventFile(token: string, folderId: string, name: string, json: string) {
  const boundary = 'of-' + crypto.randomUUID()
  const metadata = JSON.stringify({ name, parents: [folderId], appProperties: { openFinancial: 'events' } })
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
    json,
    `\r\n--${boundary}--`,
  ])
  const response = await request('envio', token, '/upload/drive/v3/files?uploadType=multipart&fields=id,name,createdTime', {
    method: 'POST',
    headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
    body,
  })
  return (await response.json()) as DriveFile
}

export async function downloadFile(token: string, id: string) {
  const response = await request('leitura', token, `/drive/v3/files/${encodeURIComponent(id)}?alt=media`)
  return response.text()
}
