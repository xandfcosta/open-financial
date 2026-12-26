import assert from 'node:assert/strict'
import { test } from 'node:test'
import { donutArcs } from './donut-arcs.ts'

const slices = (...values: number[]) => values.map((value) => ({ title: 'Fatia', value, look: 'cor' }))
const starts = (values: number[], whole?: number) => donutArcs(slices(...values), whole).arcs.map(({ start }) => start)

test('cada fatia começa onde a anterior termina, e a última fecha a volta', () => {
  assert.deepEqual(starts([1, 1, 2]), [0, 25, 50])
  assert.equal(donutArcs(slices(1, 1, 2)).end, 100)
  assert.equal(donutArcs(slices(100, 100, 100)).end, 100)
})

test('o que falta para a volta inteira fica vazio, e o que passa dela encolhe para caber', () => {
  assert.deepEqual(starts([30, 20], 100), [0, 30])
  assert.equal(donutArcs(slices(30, 20), 100).end, 50)
  assert.deepEqual(starts([100, 100], 100), [0, 50])
  assert.equal(donutArcs(slices(100, 100), 100).end, 100)
})

test('fatia sem valor não aparece, e sem nenhuma o anel fica vazio', () => {
  assert.deepEqual(starts([0, 5, -3, 5]), [0, 50])
  assert.deepEqual(donutArcs([]), { arcs: [], end: 0 })
  assert.deepEqual(donutArcs(slices(0, 0), 100), { arcs: [], end: 0 })
})
