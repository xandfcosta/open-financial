import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { accountEmail, authorizationUrl, downloadFile, ensureFolder, listEventFiles, uploadEventFile } from './drive.ts'
import { deriveKey, encrypt, openSealedFile, sealFile } from './vault.ts'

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

test('outro aparelho abre o arquivo só com a senha', async () => {
  mockDrive()
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await deriveKey('senha inventada', salt)
  const text = JSON.stringify([{ note: 'pão de queijo' }])
  const file = await uploadEventFile('token', await ensureFolder('token'), 'phone-000001.enc', sealFile(salt, await encrypt(key, text)))
  const content = await downloadFile('token', file.id)
  assert.equal(await openSealedFile('senha inventada', content), text)
  await assert.rejects(openSealedFile('senha errada', content))
  assert.ok(!Buffer.from(content).includes('queijo'))
})

test('a pasta é reaproveitada e a listagem percorre todas as páginas', async () => {
  const files = mockDrive()
  const folderId = await ensureFolder('token')
  assert.equal(await ensureFolder('token'), folderId)
  for (const name of ['a', 'b', 'b']) await uploadEventFile('token', folderId, name, new Uint8Array([1]))
  assert.deepEqual((await listEventFiles('token')).map((f) => f.name), ['a', 'b', 'b'])
  assert.equal(files.length, 4)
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

test('arquivo adulterado ou de outro formato é recusado', async () => {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const sealed = sealFile(salt, await encrypt(await deriveKey('senha inventada', salt), 'x'))
  sealed[sealed.length - 1] ^= 1
  await assert.rejects(openSealedFile('senha inventada', sealed))
  await assert.rejects(openSealedFile('senha inventada', new TextEncoder().encode('não é nosso')), /formato/)
})
