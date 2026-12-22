import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { transacoes } from './pluggy.ts'

afterEach(() => mock.restoreAll())
const t = (id: string) => ({ id, date: '2026-01-01T00:00:00.000Z' })
const responder = (paginas: Record<string, unknown>, status = 200) =>
  mock.method(globalThis, 'fetch', async (url: string) => Response.json(paginas[new URL(url).searchParams.get('after') ?? ''], { status }))
const juntar = async () => {
  const ids: string[] = []
  for await (const p of transacoes('conta', {})) ids.push(...p.map((x) => x.id))
  return ids
}

test('segue o cursor até o fim, no endpoint v2', async () => {
  const f = responder({
    '': { next: '?accountId=conta&after=a%2Bb', results: [t('1'), t('2')] },
    'a+b': { next: 'https://api.pluggy.ai/v2/transactions?accountId=conta&after=c', results: [t('3')] },
    c: { next: null, results: [t('4')] },
  })
  assert.deepEqual(await juntar(), ['1', '2', '3', '4'])
  assert.equal(f.mock.callCount(), 3)
  for (const c of f.mock.calls) assert.equal(new URL(c.arguments[0] as string).pathname, '/v2/transactions')
})

test('cursor que não avança vira erro, não histórico incompleto', async () => {
  responder({ '': { next: '?after=x', results: [] }, x: { next: '?after=x', results: [] } })
  await assert.rejects(juntar, /cursor inválido/)
  mock.restoreAll()
  responder({ '': { next: '?accountId=conta', results: [] } })
  await assert.rejects(juntar, /cursor inválido/)
})

test('o erro traz o status e o código do Pluggy', async () => {
  responder({ '': { codeDescription: 'ENDPOINT_DEPRECATED' } }, 410)
  await assert.rejects(juntar, /410 em transações \(ENDPOINT_DEPRECATED\)/)
});
