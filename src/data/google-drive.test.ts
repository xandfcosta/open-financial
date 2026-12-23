import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { DriveAccessRefused } from '../domain/ports.ts'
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

test('só uma resposta completa e com a permissão marcada libera o acesso', () => {
  const complete = { access_token: 't', expires_in: '3599', scope: 'email ' + scope }
  assert.deepEqual(answer(complete), { state: 's', token: 't', lifetimeMs: 3_599_000 })
  for (const change of [{ scope: 'email' }, { access_token: '' }, { expires_in: 'x' }, { error: 'access_denied' }])
    assert.ok('refusal' in answer({ ...complete, ...change }), JSON.stringify(change))
})

test('a pasta existente é reaproveitada, e só se cria quando falta', async () => {
  const methods: string[] = []
  let files = [{ id: 'antiga' }]
  mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => {
    methods.push(init.method ?? 'GET')
    return Response.json(init.method === 'POST' ? { id: 'nova' } : { files })
  })
  assert.equal(await drive.openFolder('t'), 'antiga')
  files = []
  assert.equal(await drive.openFolder('t'), 'nova')
  assert.deepEqual(methods, ['GET', 'GET', 'POST'])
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

test('acesso recusado se distingue das outras falhas', async () => {
  let status = 401
  mock.method(globalThis, 'fetch', async () => Response.json({}, { status }))
  await assert.rejects(drive.openFolder('t'), DriveAccessRefused)
  status = 500
  await assert.rejects(drive.openFolder('t'), (error) => !(error instanceof DriveAccessRefused))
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
