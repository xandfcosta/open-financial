import assert from 'node:assert/strict'
import { test } from 'node:test'
import { eventFileName, joinSpans, missingSpans, parseEventFile, parseEventFileName, type Span } from './event-file.ts'

const span = (after: number, through: number): Span => ({ after, through })

test('o nome do arquivo guarda o aparelho e o trecho', () => {
  const device = '0b1c2d3e-0000-4000-8000-a1b2c3d4e5f6'
  const name = eventFileName(device, span(100, 1234567))
  assert.equal(name, device + '-000100-1234567.json')
  assert.deepEqual(parseEventFileName(name), { device, span: span(100, 1234567) })
  for (const other of ['notas.json', device + '-000001.json', 'a-000005-000005.json', 'a-000000-000005.txt'])
    assert.equal(parseEventFileName(other), undefined, other)
})

test('falta tudo o que nenhum arquivo cobre: início, meio e fim', () => {
  assert.deepEqual(missingSpans([], []), [])
  assert.deepEqual(missingSpans([], [span(0, 10)]), [span(0, 10)])
  assert.deepEqual(missingSpans([span(0, 4), span(4, 10)], [span(0, 10)]), [])
  assert.deepEqual(missingSpans([span(7, 9), span(2, 4)], [span(0, 10)]), [span(0, 2), span(4, 7), span(9, 10)])
})

test('arquivos repetidos, sobrepostos ou além do fim não criam buraco falso', () => {
  assert.deepEqual(missingSpans([span(0, 8), span(0, 4), span(2, 5), span(8, 10), span(8, 10)], [span(0, 10)]), [])
  assert.deepEqual(missingSpans([span(0, 3), span(12, 20)], [span(0, 10)]), [span(3, 10)])
})

test('só se procura buraco no trecho pedido', () => {
  assert.deepEqual(missingSpans([span(0, 3), span(5, 6)], [span(2, 4), span(5, 8)]), [span(3, 4), span(6, 8)])
})

test('trechos vizinhos se unem, e um buraco continua sendo buraco', () => {
  assert.deepEqual(joinSpans([span(5, 9), span(0, 3), span(3, 5), span(2, 4), span(12, 15)]), [
    span(0, 9),
    span(12, 15),
  ])
})

const name = 'phone-000002-000009.json'
const event = {
  type: 'BalanceRecorded',
  accountId: 'a1',
  day: '2026-12-01',
  cents: 100,
  id: 'phone:5',
  device: 'phone',
  clock: 5,
  version: 1,
}
const content = (events: unknown[], extra = {}) =>
  JSON.stringify({ format: 'open-financial', version: 1, device: 'phone', after: 2, through: 9, events, ...extra })

test('arquivo válido é aceito, mesmo com saltos nos números', () => {
  assert.deepEqual(parseEventFile(name, content([event])), { device: 'phone', span: span(2, 9), events: [event] })
})

test('um só evento errado recusa o arquivo inteiro', () => {
  const changes = [
    { cents: 1.5 },
    { cents: '100' },
    { day: '01/12/2026' },
    { type: undefined },
    { accountId: undefined },
    { clock: 10, id: 'phone:10' },
    { clock: 2, id: 'phone:2' },
    { id: 'phone:6' },
    { device: 'desktop' },
    { version: undefined },
  ]
  for (const change of changes)
    assert.match(refusal(content([event, { ...event, ...change }])), /inválido/, JSON.stringify(change))
  for (const text of [
    '',
    'null',
    '[]',
    '{}',
    content([null]),
    content([], { through: 8 }),
    content([], { device: 'x' }),
  ])
    assert.match(refusal(text), /inválido/, text)
})

test('arquivo de uma versão mais nova pede para atualizar', () => {
  assert.match(refusal(content([], { version: 2 })), /versão mais nova/)
  assert.match(refusal(content([{ ...event, type: 'Novo', version: 2 }])), /versão mais nova/)
  // Um tipo que este app não conhece só pode ter vindo de um app mais novo.
  for (const type of ['Novo', 'constructor'])
    assert.match(refusal(content([{ ...event, type }])), /versão mais nova/, type)
})

function refusal(text: string) {
  const file = parseEventFile(name, text)
  return 'problem' in file ? file.problem : 'aceito'
}
