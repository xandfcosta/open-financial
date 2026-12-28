import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Drive, DriveLogin, DriveReport, Ledger, Secrets } from '../domain/ports.ts'
import {
  connectDrive,
  disconnectDrive,
  driveStatus,
  isHiddenRenewalDue,
  keepLoginProblem,
  readAnswer,
  shouldRenewAlone,
  startHiddenRenewal,
  startLogin,
} from './drive.ts'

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
    isReachable: async () => true,
    loginOrigin: 'https://login.test',
    loginUrl: (request) => JSON.stringify(request),
    readLogin: (answer) => JSON.parse(answer) as DriveLogin,
    account: async () => ({ email: 'pessoa@example.com', name: 'Pessoa Exemplo' }),
    folderUrl: async () => undefined,
    openFolder: async () => 'p',
    listEventFiles: async () => [],
    readEventFile: async () => '',
    createEventFile: async () => {},
    newsMarker: async () => '1',
    hasNews: async () => false,
  }
  const deps = { drive, driveReports: reports, secrets, ledger: {} as Ledger, now: () => clock.now }
  const start = async (silent = false, returnTo?: string) => JSON.parse(await startLogin(deps, { silent, returnTo }))
  const finish = async (answer: object) => {
    const login = await readAnswer(deps, JSON.stringify(answer))
    if (login?.granted) await connectDrive(deps, login.granted)
    return login ? login.problem : 'resposta que o app não pediu'
  }
  return { deps, reports, saved, clock, start, finish }
}
const granted = { token: 't', lifetimeMs: 3_600_000 }

test('conectar guarda a conta, e o acesso vence um pouco antes do prazo', async () => {
  const { deps, clock, start, finish } = setup()
  assert.equal(await finish({ ...granted, state: (await start()).state }), undefined)
  assert.deepEqual(await driveStatus(deps), {
    connected: true,
    expired: false,
    account: { email: 'pessoa@example.com', name: 'Pessoa Exemplo' },
  })
  clock.now = 3_540_000
  assert.deepEqual(await driveStatus(deps), {
    connected: true,
    expired: true,
    account: { email: 'pessoa@example.com', name: 'Pessoa Exemplo' },
  })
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
  deps.drive.account = () => Promise.reject(new Error('sem rede'))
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

test('o app renova sozinho uma vez, e depois disso só com um toque', async () => {
  const { deps, reports, clock, start, finish } = setup()
  assert.equal(await shouldRenewAlone(deps), false)
  await finish({ ...granted, state: (await start()).state })
  assert.equal(await shouldRenewAlone(deps), false)
  clock.now = 3_600_000
  assert.equal(await shouldRenewAlone(deps), true)
  const request = await start(true, '/')
  assert.equal(request.account, 'pessoa@example.com')
  // Vale desde a saída: o Google pode nem responder.
  assert.equal(await shouldRenewAlone(deps), false)
  await finish({ refusal: 'motivo', state: request.state })
  assert.equal(await shouldRenewAlone(deps), false)
  assert.equal((await start(false, '/')).account, 'pessoa@example.com')
  // Uma troca que dá certo libera a próxima renovação.
  await reports.save({ finishedAt: 2 })
  assert.equal(await shouldRenewAlone(deps), true)
})

test('perto do fim, a página escondida renova o acesso uma vez só', async () => {
  const { deps, clock, start, finish } = setup()
  assert.equal(await isHiddenRenewalDue(deps), false)
  await finish({ ...granted, state: (await start()).state })
  assert.equal(await isHiddenRenewalDue(deps), false)
  // Vence, com a folga, em 59 minutos: 5 antes disso já é hora.
  clock.now = 54 * 60_000
  assert.equal(await isHiddenRenewalDue(deps), true)
  const request = JSON.parse((await startHiddenRenewal(deps)) ?? '')
  assert.equal(request.silent, true)
  assert.equal(request.account, 'pessoa@example.com')
  // Outra aba não pede de novo, e o navegador que barra a página não gera insistência.
  assert.equal(await startHiddenRenewal(deps), undefined)
  const renewed = await readAnswer(deps, JSON.stringify({ ...granted, state: request.state }))
  assert.ok(renewed?.isHidden && renewed.granted)
  await connectDrive(deps, renewed.granted)
  clock.now += 54 * 60_000
  assert.equal(await isHiddenRenewalDue(deps), true)
})

test('a renovação escondida recusada não gasta a de quem abre o app', async () => {
  const { deps, clock, start, finish } = setup()
  await finish({ ...granted, state: (await start()).state })
  clock.now = 3_600_000
  const { state } = JSON.parse((await startHiddenRenewal(deps)) ?? '')
  assert.equal(await finish({ refusal: 'motivo', state }), 'motivo')
  assert.equal(await isHiddenRenewalDue(deps), false)
  assert.equal(await shouldRenewAlone(deps), true)
  // Já a recusa numa ida normal ao Google vale também para a escondida.
  await finish({ ...granted, state: (await start()).state })
  clock.now += 3_600_000
  await start(true, '/')
  assert.equal(await isHiddenRenewalDue(deps), false)
})

test('um acesso que já nasce perto do fim não faz a página escondida pedir outro', async () => {
  const { deps, start, finish } = setup()
  await finish({ token: 't', lifetimeMs: 5 * 60_000, state: (await start()).state })
  assert.equal(await isHiddenRenewalDue(deps), false)
})

test('sem internet, a renovação escondida espera e continua disponível', async () => {
  const { deps, clock, start, finish } = setup()
  await finish({ ...granted, state: (await start()).state })
  clock.now = 3_600_000
  deps.drive.isReachable = async () => false
  assert.equal(await startHiddenRenewal(deps), undefined)
  assert.equal(await isHiddenRenewalDue(deps), true)
})

test('a resposta de outro pedido não derruba o que está em andamento', async () => {
  const { start, finish } = setup()
  const { state } = await start()
  assert.ok(await finish({ ...granted, state: 'outro' }))
  assert.equal(await finish({ ...granted, state }), undefined)
})

test('sem internet o app não sai para renovar', async () => {
  const { deps, clock, start, finish } = setup()
  await finish({ ...granted, state: (await start()).state })
  clock.now = 3_600_000
  deps.drive.isReachable = async () => false
  assert.equal(await shouldRenewAlone(deps), false)
})

test('a volta do login vai para a tela que o pediu', async () => {
  const { deps, start } = setup()
  const back = async (returnTo?: string) => {
    const { state } = await start(true, returnTo)
    return readAnswer(deps, JSON.stringify({ refusal: 'motivo', state }))
  }
  assert.deepEqual(await back('/transactions'), { returnTo: '/transactions', problem: 'motivo', isHidden: undefined })
  assert.deepEqual(await back(), { returnTo: undefined, problem: 'motivo', isHidden: undefined })
})

test('a recusa do Google fica guardada só se o app ficou sem acesso, e um acesso novo a apaga', async () => {
  const { deps, clock, reports, start, finish } = setup()
  await finish({ ...granted, state: (await start()).state })
  await keepLoginProblem(deps, 'motivo')
  assert.equal((await reports.last())?.loginProblem, undefined)
  clock.now = 3_600_000
  await keepLoginProblem(deps, 'motivo')
  assert.equal((await reports.last())?.loginProblem, 'motivo')
  await finish({ ...granted, state: (await start()).state })
  assert.equal((await reports.last())?.loginProblem, undefined)
})

test('trocar de conta esquece o que se viu no Drive da outra; renovar a mesma, não', async () => {
  const { deps, reports, start, finish } = setup()
  const connect = async () => finish({ ...granted, state: (await start()).state })
  await connect()
  const seen: DriveReport = { finishedAt: 5, delivered: [['celular', [{ after: 0, through: 9 }]]] }
  await reports.save(seen)
  await connect()
  assert.deepEqual((await reports.last())?.delivered, seen.delivered)
  assert.equal((await reports.last())?.finishedAt, 5)
  deps.drive.account = async () => ({ email: 'outra@example.com' })
  await connect()
  assert.equal((await reports.last())?.delivered, undefined)
  assert.equal((await reports.last())?.finishedAt, undefined)
})

test('a conta guardada antes de o app conhecer o nome continua valendo', async () => {
  const { deps, saved, start, finish } = setup()
  await finish({ ...granted, state: (await start()).state })
  saved.set('drive.account', 'pessoa@example.com')
  assert.deepEqual(await driveStatus(deps), {
    connected: true,
    expired: false,
    account: { email: 'pessoa@example.com' },
  })
})
