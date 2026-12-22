import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createGoogleDrive } from './google-drive.ts'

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
