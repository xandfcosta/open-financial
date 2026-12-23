import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createActivity } from './activity.ts'

test('quem espera é avisado a cada etapa, e o fim limpa a anterior', async () => {
  const activity = createActivity()
  const [one, other] = [activity.changed(), activity.changed()]
  activity.report('Lendo…')
  await Promise.all([one, other])
  assert.equal(activity.step(), 'Lendo…')
  const ended = activity.changed()
  activity.report()
  await ended
  assert.equal(activity.step(), undefined)
})
