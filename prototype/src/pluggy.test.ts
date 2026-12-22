import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { transactionPages } from './pluggy.ts'

afterEach(() => mock.restoreAll())
const transaction = (id: string) => ({ id, date: '2026-01-01T00:00:00.000Z' })
const mockPages = (pages: Record<string, unknown>, status = 200) =>
  mock.method(globalThis, 'fetch', async (url: string) => Response.json(pages[new URL(url).searchParams.get('after') ?? ''], { status }))
const collectIds = async () => {
  const ids: string[] = []
  for await (const page of transactionPages('account', {})) ids.push(...page.map((t) => t.id))
  return ids
}

test('segue o cursor até o fim, no endpoint v2', async () => {
  const fetchMock = mockPages({
    '': { next: '?accountId=account&after=a%2Bb', results: [transaction('1'), transaction('2')] },
    'a+b': { next: 'https://api.pluggy.ai/v2/transactions?accountId=account&after=c', results: [transaction('3')] },
    c: { next: null, results: [transaction('4')] },
  })
  assert.deepEqual(await collectIds(), ['1', '2', '3', '4'])
  assert.equal(fetchMock.mock.callCount(), 3)
  for (const call of fetchMock.mock.calls) assert.equal(new URL(call.arguments[0] as string).pathname, '/v2/transactions')
})

test('cursor que não avança vira erro, não histórico incompleto', async () => {
  mockPages({ '': { next: '?after=x', results: [] }, x: { next: '?after=x', results: [] } })
  await assert.rejects(collectIds, /cursor inválido/)
  mock.restoreAll()
  mockPages({ '': { next: '?accountId=account', results: [] } })
  await assert.rejects(collectIds, /cursor inválido/)
})

test('o erro traz o status e o código do Pluggy', async () => {
  mockPages({ '': { codeDescription: 'ENDPOINT_DEPRECATED' } }, 410)
  await assert.rejects(collectIds, /410 em transações \(ENDPOINT_DEPRECATED\)/)
})
