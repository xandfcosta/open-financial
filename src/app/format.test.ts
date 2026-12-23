import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countdownLabel, durationLabel } from './format.ts'

test('a duração usa a maior unidade que cabe', () => {
  const minute = 60_000
  const labels = [0, 5.9 * minute, 60 * minute, 23.9 * 60 * minute, 24 * 60 * minute, 50 * 60 * minute]
  assert.deepEqual(labels.map(durationLabel), ['1 min', '5 min', '1 h', '23 h', '1 dia', '2 dias'])
})

test('a contagem mostra minutos e segundos, e só zera no fim', () => {
  assert.deepEqual([900_000, 581_001, 59_000, 1, 0, -5].map(countdownLabel), [
    '15:00',
    '09:42',
    '00:59',
    '00:01',
    '00:00',
    '00:00',
  ])
})
