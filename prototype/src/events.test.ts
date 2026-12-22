import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Event, fakeEvents, project } from './events.ts'

const snapshot = (events: Event[]) => JSON.stringify([...project(events)].map(([, t]) => Object.entries(t).sort()).sort())

function shuffle<T>(items: T[], seed: number): T[] {
  const shuffled = [...items]
  for (let i = shuffled.length - 1; i > 0; i--) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    const j = seed % (i + 1)
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  return shuffled
}

test('ordem de chegada e repetição não mudam o resultado', () => {
  const conflicts: Event[] = [
    { id: 'a', device: 'phone', clock: 900, version: 1, type: 'CategorySet', transactionId: 't0', category: 'Lazer' },
    { id: 'b', device: 'desktop', clock: 900, version: 1, type: 'CategorySet', transactionId: 't0', category: 'Alimentação' },
    { id: 'c', device: 'desktop', clock: 899, version: 1, type: 'NoteSet', transactionId: 't0', note: 'churrasco' },
  ]
  const events = [...fakeEvents(500), ...conflicts]
  const expected = snapshot(events)
  for (let seed = 1; seed <= 200; seed++) assert.equal(snapshot(shuffle([...events, ...events.slice(seed)], seed)), expected)
  const t0 = project(events).get('t0')!
  assert.equal(t0.category, 'Lazer')
  assert.equal(t0.note, 'churrasco')
})
