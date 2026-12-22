import assert from 'node:assert/strict'
import { test } from 'node:test'
import { eventFileName, missingSpans, parseEventFileName, type Span } from './event-file.ts'

const span = (after: number, through: number): Span => ({ after, through })

test('o nome do arquivo guarda o aparelho e o trecho', () => {
  const device = '0b1c2d3e-0000-4000-8000-123456789012'
  const name = eventFileName(device, span(100, 1234567))
  assert.equal(name, device + '-000100-1234567.json')
  assert.deepEqual(parseEventFileName(name), { device, span: span(100, 1234567) })
  for (const other of ['notas.json', device + '-000001.json', 'a-000005-000005.json', 'a-000000-000005.txt'])
    assert.equal(parseEventFileName(other), undefined, other)
})

test('falta tudo o que nenhum arquivo cobre: início, meio e fim', () => {
  assert.deepEqual(missingSpans([], 0), [])
  assert.deepEqual(missingSpans([], 10), [span(0, 10)])
  assert.deepEqual(missingSpans([span(0, 4), span(4, 10)], 10), [])
  assert.deepEqual(missingSpans([span(7, 9), span(2, 4)], 10), [span(0, 2), span(4, 7), span(9, 10)])
})

test('arquivos repetidos, sobrepostos ou além do fim não criam buraco falso', () => {
  assert.deepEqual(missingSpans([span(0, 8), span(0, 4), span(2, 5), span(8, 10), span(8, 10)], 10), [])
  assert.deepEqual(missingSpans([span(0, 3), span(12, 20)], 10), [span(3, 10)])
})
