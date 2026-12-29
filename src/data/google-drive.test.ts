import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { DriveAccessRefused, DriveAppRefused, DriveOverloaded } from '../domain/ports.ts'
import { createGoogleDrive } from './google-drive.ts'

afterEach(() => mock.restoreAll())
const drive = createGoogleDrive({
  clientId: 'cliente',
  redirectUri: 'http://localhost/drive',
  loginUrl: 'https://login.test/auth',
  apiUrl: 'https://api.test',
})
const scope = 'https://www.googleapis.com/auth/drive.file'
const answer = (fields: Record<string, string>) =>
  drive.readLogin(String(new URLSearchParams({ state: 's', ...fields })))

test('só a permissão drive.file é pedida', () => {
  const query = new URL(drive.loginUrl({ state: 's', silent: false })).searchParams
  assert.equal(query.get('scope'), scope)
  assert.ok(!query.has('prompt') && !query.has('login_hint'))
})

test('a renovação pede silêncio e indica a conta', () => {
  const query = new URL(drive.loginUrl({ state: 's', silent: true, account: 'pessoa@example.com' })).searchParams
  assert.equal(query.get('prompt'), 'none')
  assert.equal(query.get('login_hint'), 'pessoa@example.com')
})

test('trocar de conta pede a escolha dela', () => {
  const query = new URL(drive.loginUrl({ state: 's', silent: false, choose: true })).searchParams
  assert.equal(query.get('prompt'), 'select_account')
})

test('só uma resposta completa e com a permissão marcada libera o acesso', () => {
  const complete = { access_token: 't', expires_in: '3599', scope: 'email ' + scope }
  assert.deepEqual(answer(complete), { state: 's', token: 't', lifetimeMs: 3_599_000 })
  for (const change of [{ scope: 'email' }, { access_token: '' }, { expires_in: 'x' }, { error: 'access_denied' }])
    assert.ok('refusal' in answer({ ...complete, ...change }), JSON.stringify(change))
})

/** Um Drive que guarda o que se cria e só acha pelas marcas. */
function fakeDrive() {
  const created: { id: string; name: string; parents?: string[]; appProperties: Record<string, string> }[] = []
  mock.method(globalThis, 'fetch', async (address: string, init: RequestInit) => {
    if (init.method === 'POST') {
      const body = init.body as string
      const metadata = JSON.parse(body.startsWith('{') ? body : body.split('\r\n\r\n')[1].split('\r\n--')[0])
      created.push({ ...metadata, id: String(created.length + 1) })
      return Response.json({ id: String(created.length) })
    }
    const wanted = [...new URL(address).searchParams.get('q')!.matchAll(/key='(.*?)' and value='((?:\\.|[^'])*)'/g)]
    const files = created.filter((file) =>
      wanted.every(([, key, value]) => file.appProperties[key] === value.replace(/\\(.)/g, '$1')),
    )
    return Response.json({ files })
  })
  return created
}

test('cada aparelho tem a sua pasta, e só se cria o que falta', async () => {
  const created = fakeDrive()
  const phone = await drive.openFolder('t', 'phone')
  assert.deepEqual(
    created.map(({ name, parents }) => [name, parents?.[0]]),
    [
      ['open-financial', undefined],
      ['LEIA-ME.md', '1'],
      ['eventos', '1'],
      ['phone', '3'],
    ],
  )
  assert.equal(await drive.openFolder('t', 'phone'), phone)
  assert.equal(created.length, 4)
  await drive.openFolder('t', "d'esktop")
  assert.equal(await drive.openFolder('t', "d'esktop"), '5')
  assert.deepEqual(created[4].parents, ['3'])
})

test('o arquivo vai inteiro, com acentos, na pasta do app', async () => {
  let sent: RequestInit = {}
  mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => {
    sent = init
    return Response.json({ id: 'f' })
  })
  await drive.createEventFile('t', 'pasta', 'a-000000-000001.json', '{"note":"pão"}')
  const [, boundary] = (sent.headers as Record<string, string>)['Content-Type'].split('boundary=')
  const [, metadata, content, end] = (sent.body as string).split('--' + boundary)
  const json = (part: string) => JSON.parse(part.split('\r\n\r\n')[1])
  assert.deepEqual(json(metadata).parents, ['pasta'])
  assert.deepEqual(json(content), { note: 'pão' })
  assert.equal(end, '--')
})

test('acesso recusado e Drive sobrecarregado se distinguem das outras falhas', async () => {
  let answer = { status: 401, reason: '' }
  mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: { errors: [{ reason: answer.reason }] } }, { status: answer.status }),
  )
  const failure = async (status: number, reason = '') => {
    answer = { status, reason }
    return drive.newsMarker('t').then(
      () => assert.fail('não falhou'),
      (error) => error,
    )
  }
  assert.ok((await failure(401)) instanceof DriveAccessRefused)
  for (const [status, reason] of [[429], [500], [403, 'userRateLimitExceeded'], [403, 'rateLimitExceeded']] as const)
    assert.ok((await failure(status, reason)) instanceof DriveOverloaded, status + ' ' + reason)
  for (const reason of ['accessNotConfigured', 'insufficientPermissions', 'domainPolicy'])
    assert.ok((await failure(403, reason)) instanceof DriveAppRefused, reason)
  for (const other of [await failure(404), await failure(403, 'storageQuotaExceeded')])
    assert.ok(!(other instanceof DriveOverloaded) && !(other instanceof DriveAccessRefused))
})

test('há novidade quando algo mudou desde o ponto guardado, ou quando a resposta continua', async () => {
  let page: object = { changes: [], newStartPageToken: '8' }
  const request = mock.method(globalThis, 'fetch', async (_: string) => Response.json(page))
  assert.equal(await drive.hasNews('t', '7'), false)
  assert.equal(new URL(request.mock.calls[0].arguments[0]).searchParams.get('pageToken'), '7')
  page = { changes: [{ fileId: 'f' }] }
  assert.equal(await drive.hasNews('t', '7'), true)
  page = { changes: [], nextPageToken: '9' }
  assert.equal(await drive.hasNews('t', '7'), true)
})

test('recusa também prova que há internet; só a falta de resposta diz que não', async () => {
  const request = mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 401 }))
  assert.equal(await drive.isReachable(), true)
  request.mock.mockImplementation(() => Promise.reject(new TypeError('sem rede')))
  assert.equal(await drive.isReachable(), false)
})

test('a lista de arquivos percorre todas as páginas', async () => {
  mock.method(globalThis, 'fetch', async (address: string) => {
    const page = new URL(address).searchParams.get('pageToken')
    return Response.json(
      page ? { files: [{ id: '2', name: 'b' }] } : { files: [{ id: '1', name: 'a' }], nextPageToken: '2' },
    )
  })
  assert.deepEqual(await drive.listEventFiles('t'), [
    { id: '1', name: 'a' },
    { id: '2', name: 'b' },
  ])
})

test('o endereço da pasta é o da que o app criou', async () => {
  fakeDrive()
  assert.equal(await drive.folderUrl('t'), undefined)
  await drive.openFolder('t', 'phone')
  assert.equal(await drive.folderUrl('t'), 'https://drive.google.com/drive/folders/1')
})

test('o arquivo dispensável vai para a lixeira, e não é apagado', async () => {
  const requests: { address: string; init: RequestInit }[] = []
  mock.method(globalThis, 'fetch', async (address: string, init: RequestInit) => {
    requests.push({ address, init })
    return Response.json({ id: 'a/1' })
  })
  await drive.trashEventFile('t', 'a/1')
  assert.equal(requests.length, 1)
  assert.equal(new URL(requests[0].address).pathname, '/drive/v3/files/a%2F1')
  assert.equal(requests[0].init.method, 'PATCH')
  assert.deepEqual(JSON.parse(requests[0].init.body as string), { trashed: true })
})
