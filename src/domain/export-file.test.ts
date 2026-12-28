import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Span } from './event-file.ts'
import type { LedgerEvent } from './events.ts'
import { parseExport, writeExport } from './export-file.ts'

const event = (device: string, clock: number): LedgerEvent => ({
  type: 'BalanceRecorded',
  accountId: 'a1',
  day: '2026-12-01',
  cents: 100,
  id: device + ':' + clock,
  device,
  clock,
  version: 1,
})
const span = (after: number, through: number): Span => ({ after, through })
const events = [event('phone', 1), event('phone', 7), event('desktop', 3)]
const held = new Map([
  ['phone', [span(0, 7)]],
  ['desktop', [span(2, 5)]],
])
const content = (extra: object = {}) => JSON.stringify({ ...writeExport(events, held), ...extra })
const read = (text: string) => {
  const parsed = parseExport(text)
  return 'problem' in parsed ? parsed.problem : parsed.files
}

test('o que foi exportado volta inteiro, com o trecho que cobre de cada aparelho', () => {
  assert.deepEqual(read(content()), [
    { device: 'phone', span: span(0, 7), events: [events[0], events[1]] },
    { device: 'desktop', span: span(2, 5), events: [events[2]] },
  ])
  assert.deepEqual(read(JSON.stringify(writeExport([], new Map()))), [])
})

test('o evento gravado depois de os trechos serem lidos fica fora da exportação', () => {
  assert.deepEqual(writeExport([...events, event('phone', 8), event('tablet', 1)], held).events, events)
})

test('o arquivo antigo não diz os trechos, e o app não supõe que não falta nada no meio', () => {
  const old = JSON.stringify({ format: 'open-financial', version: 1, events: [...events, event('phone', 2)] })
  assert.deepEqual(read(old), [
    { device: 'phone', span: span(0, 2), events: [events[0], event('phone', 2)] },
    { device: 'phone', span: span(6, 7), events: [events[1]] },
    { device: 'desktop', span: span(2, 3), events: [events[2]] },
  ])
})

test('um só erro recusa o arquivo inteiro', () => {
  for (const text of ['', 'null', '[]', '{}', '{"format":"outro","version":1,"events":[]}'])
    assert.match(String(read(text)), /não é uma exportação/, text)
  for (const extra of [
    { version: undefined },
    { events: undefined },
    { events: [null] },
    { events: [{ ...events[0], cents: '100' }] },
    { events: [{ ...events[0], version: undefined }] },
    { events: [{ ...events[0], id: 'phone:2' }] },
    { events: [event('phone', 8)] },
    { events: [event('tablet', 1)] },
    { held: null },
    { held: { phone: [span(7, 0)] } },
    { held: { phone: 'tudo' } },
    { held: undefined, events: [{ ...events[0], device: undefined }] },
  ])
    assert.match(String(read(content(extra))), /não é uma exportação/, JSON.stringify(extra))
})

test('o arquivo de uma versão mais nova pede para atualizar', () => {
  for (const extra of [
    { version: 2 },
    { events: [{ ...events[0], type: 'Novo' }] },
    { events: [{ ...events[0], version: 2 }] },
  ])
    assert.match(String(read(content(extra))), /versão mais nova/, JSON.stringify(extra))
})
