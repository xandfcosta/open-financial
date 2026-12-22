import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { accountEmail, authorizationUrl, downloadFile, ensureFolder, listEventFiles, uploadEventFile } from './drive.ts'

afterEach(() => mock.restoreAll())

/** Drive de mentira, em memória, que entrega um arquivo por página. */
function mockDrive() {
  const files: { id: string; name: string; createdTime: string; kind: string; content?: Uint8Array }[] = []
  const save = (metadata: { name: string; appProperties: { openFinancial: string } }, content?: Uint8Array) => {
    const file = { id: 'f' + files.length, name: metadata.name, createdTime: new Date(files.length).toISOString(), kind: metadata.appProperties.openFinancial, content }
    files.push(file)
    return Response.json(file)
  }
  mock.method(globalThis, 'fetch', async (address: string, init: RequestInit) => {
    const url = new URL(address)
    assert.equal((init.headers as Record<string, string>).Authorization, 'Bearer token')
    if (url.pathname.startsWith('/upload/')) {
      const bytes = Buffer.from(await (init.body as Blob).arrayBuffer())
      const boundary = (init.headers as Record<string, string>)['Content-Type'].split('boundary=')[1]
      const metadataStart = bytes.indexOf('\r\n\r\n') + 4
      const metadataEnd = bytes.indexOf('\r\n--' + boundary, metadataStart)
      const contentStart = bytes.indexOf('\r\n\r\n', metadataEnd) + 4
      const contentEnd = bytes.lastIndexOf('\r\n--' + boundary + '--')
      return save(JSON.parse(bytes.subarray(metadataStart, metadataEnd).toString()), new Uint8Array(bytes.subarray(contentStart, contentEnd)))
    }
    if (init.method === 'POST') return save(JSON.parse(init.body as string))
    if (url.searchParams.get('alt') === 'media') return new Response(files.find((f) => url.pathname.endsWith('/' + f.id))!.content as Uint8Array<ArrayBuffer>)
    const matches = files.filter((f) => url.searchParams.get('q')!.includes(`value='${f.kind}'`))
    const index = Number(url.searchParams.get('pageToken') ?? 0)
    return Response.json({ files: matches.slice(index, index + 1), nextPageToken: index + 1 < matches.length ? String(index + 1) : undefined })
  })
  return files
}

test('o arquivo volta igual, com acentos', async () => {
  mockDrive()
  const json = JSON.stringify([{ note: 'pão de queijo' }])
  const file = await uploadEventFile('token', await ensureFolder('token'), 'phone-000001.json', json)
  assert.equal(await downloadFile('token', file.id), json)
})

test('a pasta é reaproveitada e a listagem percorre todas as páginas, só com JSON', async () => {
  const files = mockDrive()
  const folderId = await ensureFolder('token')
  assert.equal(await ensureFolder('token'), folderId)
  for (const name of ['a.json', 'antigo.enc', 'b.json', 'b.json']) await uploadEventFile('token', folderId, name, '[]')
  assert.deepEqual((await listEventFiles('token')).map((f) => f.name), ['a.json', 'b.json', 'b.json'])
  assert.equal(files.length, 5)
})

test('a renovação indica ao Google a conta já conectada', async () => {
  mock.method(globalThis, 'fetch', async () => Response.json({ user: { emailAddress: 'pessoa@example.com' } }))
  const account = await accountEmail('token')
  const options = { clientId: 'id', redirectUri: 'http://localhost/drive', state: 's' }
  const renewal = new URL(authorizationUrl({ ...options, silent: true, account })).searchParams
  assert.equal(renewal.get('prompt'), 'none')
  assert.equal(renewal.get('login_hint'), 'pessoa@example.com')
  const connection = new URL(authorizationUrl({ ...options, silent: false })).searchParams
  assert.ok(!connection.has('prompt') && !connection.has('login_hint'))
})
