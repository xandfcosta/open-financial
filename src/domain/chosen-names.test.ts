import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ownerChanges } from './changes.ts'
import { nameAccount, nameBank, withChosenNames } from './chosen-names.ts'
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

const imported = {
  type: 'AccountImported',
  accountId: 'a1',
  connectionId: 'i1',
  institution: 'Nubank',
  name: 'Conta',
  kind: 'bank',
  currency: 'BRL',
} as const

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
  const { accounts, bankNames } = project([at('a', 1, named('Casa')), at('a', 2, imported)])
  const other: Account = { ...imported, accountId: 'a2', connectionId: 'i2' }
  assert.deepEqual(
    withChosenNames([...accounts.values(), other], bankNames).map(({ institution }) => institution),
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

const accountNamed = (name: string | null): Fact => ({ type: 'AccountNamed', accountId: 'a1', name })

test('a conta segue a mesma regra: em branco ou igual ao do banco, volta ao dele', () => {
  const account: Account = imported
  const renamed = { ...account, chosenName: 'Dia a dia' }
  assert.deepEqual(nameAccount(account, '  Dia  a dia '), [accountNamed('Dia a dia')])
  assert.deepEqual(nameAccount(renamed, 'Dia a dia'), [])
  assert.deepEqual(nameAccount(renamed, ''), [accountNamed(null)])
  assert.deepEqual(nameAccount(renamed, 'Conta'), [accountNamed(null)])
  assert.deepEqual(nameAccount(account, ''), [])
  for (const name of ['CONTA  CORRENTE ', 'Conta '.repeat(20)])
    assert.deepEqual(nameAccount({ ...account, name }, name), [])
})

test('o nome da conta sobrevive a outra leitura do banco, e o que veio dele continua guardado', () => {
  const events = [
    at('a', 1, imported),
    at('b', 2, accountNamed('Um')),
    at('a', 3, accountNamed('Dia a dia')),
    at('a', 4, { ...imported, name: 'Conta Nova' }),
  ]
  const { accounts } = project([events[3], events[2], events[0], events[1], events[2]])
  const account = accounts.get('a1')
  assert.ok(account)
  assert.deepEqual([account.name, account.chosenName], ['Conta Nova', 'Dia a dia'])
  assert.equal(withChosenNames([account], {})[0].name, 'Dia a dia')
  const cleared = project([...events, at('b', 5, accountNamed(null))]).accounts
  assert.equal(withChosenNames([...cleared.values()], {})[0].name, 'Conta Nova')
  assert.deepEqual(
    ownerChanges(events).map(({ id }) => id),
    ['a:3'],
  )
})
