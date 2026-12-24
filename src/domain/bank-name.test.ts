import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nameBank, withBankNames } from './bank-name.ts'
import { ownerChanges } from './changes.ts'
import { parseEventFile, writeEventFile } from './event-file.ts'
import type { Fact, LedgerEvent } from './events.ts'
import { type Account, project } from './projection.ts'

const at = (device: string, clock: number, fact: Fact): LedgerEvent => ({
  ...fact,
  id: `${device}:${clock}`,
  device,
  clock,
  version: 1,
})
const named = (name: string | null): Fact => ({ type: 'BankNamed', connectionId: 'i1', name })
const rename = (typed: string, names = {}) => nameBank(names, { connectionId: 'i1', automatic: 'Nubank', typed })

test('em branco ou igual ao automático volta ao nome do banco, e o que não muda não vira evento', () => {
  assert.deepEqual(rename('  Conta  da casa '), [named('Conta da casa')])
  assert.deepEqual(rename('Conta da casa', { i1: 'Conta da casa' }), [])
  assert.deepEqual(rename('', { i1: 'Conta da casa' }), [named(null)])
  assert.deepEqual(rename('Nubank', { i1: 'Conta da casa' }), [named(null)])
  assert.deepEqual(rename('Nubank'), [])
})

test('vale o último nome, com eventos repetidos e fora de ordem', () => {
  const [first, second, third] = [at('a', 1, named('Um')), at('b', 2, named(null)), at('a', 3, named('Dois'))]
  assert.deepEqual(project([third, first, second, first]).bankNames, { i1: 'Dois' })
  assert.deepEqual(project([second, first]).bankNames, {})
  assert.deepEqual(
    ownerChanges([third, first]).map(({ id }) => id),
    ['a:3'],
  )
})

test('uma leitura nova do banco não desfaz o nome escolhido', () => {
  const imported: Fact = {
    type: 'AccountImported',
    accountId: 'a1',
    connectionId: 'i1',
    institution: 'Nubank',
    name: 'Conta',
    kind: 'bank',
    currency: 'BRL',
  }
  const { accounts, bankNames } = project([at('a', 1, named('Casa')), at('a', 2, imported)])
  const other: Account = { ...imported, accountId: 'a2', connectionId: 'i2' }
  assert.deepEqual(
    withBankNames([...accounts.values(), other], bankNames).map(({ institution }) => institution),
    ['Casa', 'Nubank'],
  )
})

test('o nome viaja no arquivo do Drive', () => {
  const file = {
    device: 'a',
    span: { after: 0, through: 2 },
    events: [at('a', 1, named('Casa')), at('a', 2, named(null))],
  }
  const { name, content } = writeEventFile(file)
  assert.deepEqual(parseEventFile(name, content), file)
})
