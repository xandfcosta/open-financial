import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type SyncState, syncWarnings } from './warnings.ts'

const drive = { isConnected: true, isExpired: false, isRefused: false }
const working: SyncState = { hasBanks: true, isKeyRefused: false, bankProblems: [], drive }
const kinds = (state: Partial<SyncState>) => syncWarnings({ ...working, ...state }).map(({ kind }) => kind)

test('sem nada errado, não há aviso', () => {
  assert.deepEqual(kinds({}), [])
  assert.deepEqual(kinds({ drive: undefined }), [])
})

test('os avisos vêm do mais importante ao menos', () => {
  assert.deepEqual(kinds({ isKeyRefused: true, bankProblems: ['x'], drive: { ...drive, isRefused: true } }), [
    'drive-refused',
    'key-refused',
    'bank',
  ])
  assert.deepEqual(kinds({ isKeyRefused: true, bankProblems: ['x', 'y'], drive: { ...drive, isExpired: true } }), [
    'key-refused',
    'drive-expired',
    'bank',
    'bank',
  ])
  assert.deepEqual(kinds({ hasBanks: false, drive: { ...drive, isConnected: false } }), [
    'drive-missing',
    'banks-missing',
  ])
  assert.deepEqual(kinds({ bankProblems: ['x'], drive: { ...drive, isConnected: false } }), ['bank', 'drive-missing'])
})

test('a recusa do Google explica o aviso, e não aparece com o acesso valendo', () => {
  const refused = { ...drive, loginProblem: 'motivo' }
  assert.deepEqual(kinds({ drive: refused }), [])
  assert.deepEqual(syncWarnings({ ...working, drive: { ...refused, isExpired: true } }), [
    { kind: 'drive-expired', reason: 'motivo' },
  ])
  assert.deepEqual(syncWarnings({ ...working, drive: { ...refused, isConnected: false } }), [
    { kind: 'drive-missing', reason: 'motivo' },
  ])
})

test('o que falhou no Drive só aparece com o acesso valendo, e o do Pluggy só com bancos', () => {
  assert.deepEqual(kinds({ drive: { ...drive, problem: 'x' } }), ['drive'])
  assert.deepEqual(kinds({ drive: { ...drive, problem: 'x', isExpired: true } }), ['drive-expired'])
  assert.deepEqual(kinds({ drive: { ...drive, problem: 'x', isExpired: true, isRefused: true } }), ['drive-refused'])
  assert.deepEqual(kinds({ hasBanks: false, isKeyRefused: true, bankProblems: ['x'] }), ['banks-missing'])
})
