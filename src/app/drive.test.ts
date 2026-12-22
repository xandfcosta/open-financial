import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Drive, DriveLogin, DriveReport, Secrets } from '../domain/ports.ts'
import { disconnectDrive, driveStatus, finishLogin, startLogin } from './drive.ts'

function setup() {
  const saved = new Map<string, string>()
  const secrets: Secrets = {
    has: async (name) => saved.has(name),
    read: async (name) => saved.get(name),
    save: async (name, text) => void saved.set(name, text),
    forget: async (name) => void saved.delete(name),
  }
  const clock = { now: 0 }
  let report: DriveReport | undefined = {
    finishedAt: 1,
    problem: 'x',
  }
  const reports = {
    last: async () => report,
    save: async (next: DriveReport) => {
      report = next
    },
  }
  // O endereço e a resposta são o próprio pedido em JSON, para o teste ler e montar.
  const drive: Drive = {
    loginUrl: (request) => JSON.stringify(request),
    readLogin: (answer) => JSON.parse(answer) as DriveLogin,
    accountEmail: async () => 'pessoa@example.com',
    openFolder: async () => 'p',
    listEventFiles: async () => [],
    createEventFile: async () => {},
  }
  const deps = { drive, secrets, now: () => clock.now }
  const start = async (silent = false) => JSON.parse(await startLogin(deps, silent))
  const finish = (answer: object) => finishLogin(deps, JSON.stringify(answer))
  return { deps, reports, saved, clock, start, finish }
}
const granted = { token: 't', lifetimeMs: 3_600_000 }

test('conectar guarda a conta, e o acesso vence um pouco antes do prazo', async () => {
  const { deps, clock, start, finish } = setup()
  assert.equal(await finish({ ...granted, state: (await start()).state }), undefined)
  assert.deepEqual(await driveStatus(deps), { connected: true, expired: false, account: 'pessoa@example.com' })
  clock.now = 3_540_000
  assert.deepEqual(await driveStatus(deps), { connected: true, expired: true, account: 'pessoa@example.com' })
  assert.equal((await start(true)).account, 'pessoa@example.com')
  assert.equal((await start()).account, undefined)
})

test('resposta sem pedido, de outro pedido ou repetida é recusada', async () => {
  const { deps, start, finish } = setup()
  assert.ok(await finish({ ...granted, state: null }))
  await start()
  assert.ok(await finish({ ...granted, state: 'outro' }))
  assert.deepEqual(await driveStatus(deps), { connected: false })
  const { state } = await start()
  assert.equal(await finish({ ...granted, state }), undefined)
  assert.ok(await finish({ ...granted, state }))
})

test('recusa do Google mantém a conexão que havia', async () => {
  const { deps, start, finish } = setup()
  await finish({ ...granted, state: (await start()).state })
  assert.equal(await finish({ refusal: 'motivo', state: (await start(true)).state }), 'motivo')
  assert.equal((await driveStatus(deps)).connected, true)
})

test('sem o e-mail a conexão ainda vale', async () => {
  const { deps, start, finish } = setup()
  deps.drive.accountEmail = () => Promise.reject(new Error('sem rede'))
  assert.equal(await finish({ ...granted, state: (await start()).state }), undefined)
  assert.deepEqual(await driveStatus(deps), { connected: true, expired: false, account: undefined })
})

test('desconectar não deixa nada para trás', async () => {
  const { deps, reports, saved, start, finish } = setup()
  await finish({ ...granted, state: (await start()).state })
  await start()
  await disconnectDrive(deps.secrets, reports)
  assert.equal(saved.size, 0)
  assert.deepEqual(await reports.last(), {})
})
