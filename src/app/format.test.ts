import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countdownLabel, durationLabel, scaleMarks } from './format.ts'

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

test('a escala do gráfico usa passos redondos e cabe o maior valor', () => {
  assert.deepEqual(scaleMarks(1_320_000), [0, 500_000, 1_000_000, 1_500_000])
  assert.deepEqual(scaleMarks(520_000), [0, 200_000, 400_000, 600_000])
  assert.deepEqual(scaleMarks(800_000), [0, 200_000, 400_000, 600_000, 800_000])
  for (const largest of [0, 1, 99, 101, 12_345, 999_999, 1_000_001, 87_654_321]) {
    const marks = scaleMarks(largest)
    assert.ok((marks.at(-1) ?? 0) >= largest && marks.length >= 2 && marks.length <= 5, String(largest))
  }
})
