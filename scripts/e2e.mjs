// Usa o app num Chromium real, contra um Pluggy e um Google de mentira. Uso: pnpm e2e [pasta para capturas]

import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { chromium } from 'playwright-core'
import { build } from 'vite'
import { project } from '../src/domain/projection.ts'
import { fixedClock } from './fixed-clock.mjs'
import { serve } from './serve.mjs'

// O app gerado aqui só conversa com os servidores de mentira. Valem mais que o `.env`.
Object.assign(process.env, {
  VITE_PLUGGY_URL: 'http://localhost:4198',
  VITE_LOGO_URL: 'http://localhost:4198/logos',
  VITE_GOOGLE_CLIENT_ID: 'cliente-inventado',
  VITE_GOOGLE_LOGIN_URL: 'http://localhost:4197/login',
  VITE_GOOGLE_API_URL: 'http://localhost:4197',
})
await build({ logLevel: 'warn', plugins: [fixedClock], build: { outDir: 'dist-e2e' } })

const BASE = 'http://localhost:4199'
const screenshots = process.argv[2]
// Sempre o mesmo dia (`fixed-clock.mjs`), ao meio-dia em Brasília: em UTC o dia é o mesmo.
const today = new Date()
const daysAgo = (days) =>
  new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - days, 15)).toISOString()

const transaction = (id, accountId, days, amount, type, description, extra = {}) => ({
  id,
  accountId,
  date: daysAgo(days),
  amount,
  type,
  description,
  currencyCode: 'BRL',
  status: 'POSTED',
  ...extra,
})
/** Uma ponta do pagamento, como o Pluggy a manda. */
const party = (name) => ({ name, documentNumber: { type: 'CPF', value: '000.000.000-00' } })
const investment = (id, balance, extra = {}) => ({
  id,
  name: 'CDB Banco Inventado',
  type: 'FIXED_INCOME',
  subtype: 'CDB',
  status: 'ACTIVE',
  currencyCode: 'BRL',
  balance,
  amountOriginal: 1000,
  dueDate: '2030-03-15T03:00:00.000Z',
  ...extra,
})
const bank = {
  down: false,
  /** O Pluggy não aceita mais a chave, nem a sessão que ela abriu. */
  isKeyRefused: false,
  /** Quanto demora cada página de transações, em ms. */
  delay: 0,
  /** Quando o Pluggy buscou os dados no banco pela última vez. Muda sozinho com eles, a não ser que `isQuiet`. */
  updatedAt: Date.parse(daysAgo(0)),
  isQuiet: false,
  /** Quantas vezes o app leu o banco. */
  reads: 0,
  authCalls: 0,
  /** As faturas fechadas. Sem elas, o banco responde que não as tem. */
  bills: undefined,
  investments: [
    // O bruto tem 20,00 de impostos. Nas outras, o banco não o informou.
    investment('i1', 1100, { amount: 1120 }),
    investment('i2', 1050, { dueDate: '2029-06-01T03:00:00.000Z' }),
    investment('i3', 0, { status: 'TOTAL_WITHDRAWAL' }),
    investment('i4', 500, { name: 'AÇÃO11', type: 'EQUITY', subtype: 'STOCK', amountOriginal: null, dueDate: null }),
  ],
  /** Quantas vezes cada logo foi baixado. */
  logos: {},
  items: {
    'item-inventado': { connector: { name: 'Banco Inventado' }, consentExpiresAt: null },
    'item-do-banco-novo': { connector: { id: 200, name: 'MeuPluggy' }, consentExpiresAt: '2027-12-02T15:00:00.000Z' },
  },
  newAccounts: [
    {
      id: 'newchecking',
      type: 'BANK',
      name: 'Conta Nova',
      balance: 0,
      currencyCode: 'BRL',
      updatedAt: daysAgo(0),
      bankData: { transferNumber: '260/0001/12345-6' },
    },
    { id: 'newcard', type: 'CREDIT', name: 'Cartão Novo', balance: 0, currencyCode: 'BRL', updatedAt: daysAgo(0) },
  ],
  accounts: [
    {
      id: 'checking',
      type: 'BANK',
      name: 'Conta corrente inventada com um nome comprido como os que os bancos mandam',
      balance: 4321.09,
      currencyCode: 'BRL',
      updatedAt: daysAgo(0),
      bankData: { closingBalance: 4421.09, overdraftContractedLimit: 500, overdraftUsedLimit: null },
    },
    {
      id: 'card',
      type: 'CREDIT',
      name: 'Cartão Black',
      number: '1234',
      balance: 980.4,
      currencyCode: 'BRL',
      updatedAt: daysAgo(0),
      creditData: {
        brand: 'MASTERCARD',
        level: 'BLACK',
        creditLimit: 5000,
        availableCreditLimit: 4019.6,
        minimumPayment: 98.04,
        balanceDueDate: '2027-01-05T00:00:00.000Z',
        balanceCloseDate: null,
      },
    },
  ],
  transactions: [
    transaction('t1', 'checking', 0, 5200, 'CREDIT', 'Salário', {
      operationType: 'TED',
      paymentData: { payer: party('Firma Inventada 00000000000'), receiver: party('Dona do App') },
    }),
    transaction('t2', 'checking', 0, -37.9, 'DEBIT', '<img src=x onerror=alert(1)>', {
      operationType: 'PIX',
      paymentData: { payer: party('Dona do App'), receiver: party('00.000.000 <b>Loja</b>') },
    }),
    transaction('t3', 'checking', 1, -1450, 'DEBIT', 'Aluguel'),
    transaction('t4', 'checking', 40, -89.9, 'DEBIT', 'Internet'),
    transaction('c1', 'card', 0, 212.35, 'DEBIT', 'Supermercado', { status: 'PENDING' }),
    transaction('c2', 'card', 1, 48, 'DEBIT', 'Farmácia'),
    transaction('c3', 'card', 41, 19.9, 'DEBIT', 'Assinatura de streaming'),
  ],
}
const bankData = () =>
  JSON.stringify([bank.items, bank.accounts, bank.newAccounts, bank.transactions, bank.bills, bank.investments])
let announcedData = bankData()
function bankUpdatedAt() {
  const current = bankData()
  if (!bank.isQuiet && current !== announcedData) {
    announcedData = current
    bank.updatedAt++
  }
  return new Date(bank.updatedAt).toISOString()
}
const pluggy = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  const send = (status, body) => {
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
    })
    res.end(JSON.stringify(body))
  }
  if (req.method === 'OPTIONS') return send(200, {})
  if (bank.down) return send(500, {})
  if (url.pathname === '/auth') {
    bank.authCalls++
    let body = ''
    for await (const chunk of req.setEncoding('utf8')) body += chunk
    if (bank.isKeyRefused || JSON.parse(body).clientSecret !== 'segredo-inventado')
      return send(401, { codeDescription: 'CLIENT_KEYS_UNAUTHORIZED' })
    return send(200, { apiKey: 'chave-inventada' })
  }
  if (bank.isKeyRefused) return send(403, {})
  if (url.pathname.startsWith('/items/')) {
    const item = bank.items[url.pathname.slice('/items/'.length)]
    if (!item) return send(404, { codeDescription: 'ITEM_NOT_FOUND' })
    return send(200, { status: 'UPDATED', lastUpdatedAt: bankUpdatedAt(), ...item })
  }
  if (url.pathname.startsWith('/logos/')) {
    const name = url.pathname.slice('/logos/'.length)
    bank.logos[name] = (bank.logos[name] ?? 0) + 1
    if (name !== '212.svg') return send(404, {})
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Access-Control-Allow-Origin': '*' })
    return res.end(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" width="77" height="77"><style>circle{fill:#820ad1}</style><circle cx="5" cy="5" r="3"/><script>alert(1)</script></svg>',
    )
  }
  if (url.pathname === '/bills') {
    const isCard = url.searchParams.get('accountId') === 'card'
    return bank.bills && isCard ? send(200, { results: bank.bills, totalPages: 1 }) : send(404, {})
  }
  if (url.pathname === '/v2/investments') {
    const isKnown = url.searchParams.get('itemId') === 'item-inventado'
    return isKnown ? send(200, { results: bank.investments, next: null }) : send(404, {})
  }
  if (url.pathname === '/accounts') {
    bank.reads++
    const isNew = url.searchParams.get('itemId') === 'item-do-banco-novo'
    return send(200, { results: isNew ? bank.newAccounts : bank.accounts })
  }
  if (bank.delay) await new Promise((resolve) => setTimeout(resolve, bank.delay))
  // Uma transação por página, para o cursor ser usado de verdade.
  const all = bank.transactions.filter((t) => t.accountId === url.searchParams.get('accountId'))
  const index = Number(url.searchParams.get('after') ?? 0)
  send(200, { results: all.slice(index, index + 1), next: index + 1 < all.length ? '?after=' + (index + 1) : null })
})
await new Promise((resolve) => pluggy.listen(4198, '127.0.0.1', resolve))
const google = {
  answer: {},
  user: { displayName: 'Pessoa Exemplo', emailAddress: 'pessoa@example.com' },
  logins: 0,
  lastLogin: undefined,
  unreachable: false,
  down: false,
  /** Falta a permissão, ou o app foi desligado no Google. */
  isAppRefused: false,
  /** Quanto cada envio demora, em ms. */
  uploadDelay: 0,
  /** Quanto demora para dizer de quem é a conta, em ms. */
  accountDelay: 0,
  downloads: 0,
  /** Pastas e o LEIA-ME. */
  others: [],
  files: [],
  trash: [],
  /** Pedidos feitos à API, sem os de login. */
  requests: 0,
}
/** O ponto na história do Drive: aqui, um resumo dos arquivos que existem. */
const driveMarker = () =>
  createHash('sha256')
    .update(JSON.stringify([...google.others, ...google.files].map(({ id }) => id)))
    .digest('hex')
const googleServer = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  if (google.unreachable) return req.destroy()
  if (url.pathname === '/login') {
    google.logins++
    google.lastLogin = url.searchParams
    const answer = new URLSearchParams({
      state: url.searchParams.get('state'),
      access_token: 'token-inventado',
      expires_in: '3599',
      scope: url.searchParams.get('scope'),
      ...google.answer,
    })
    return res.writeHead(302, { Location: url.searchParams.get('redirect_uri') + '#' + answer }).end()
  }
  const send = (body, status = 200) => {
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'authorization, content-type',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH',
    })
    res.end(JSON.stringify(body))
  }
  if (req.method === 'OPTIONS') return send({})
  let body = ''
  for await (const chunk of req.setEncoding('utf8')) body += chunk
  if (url.pathname === '/drive/v3/about') {
    await new Promise((resolve) => setTimeout(resolve, google.accountDelay))
    return send({ user: google.user })
  }
  google.requests++
  if (google.down) return send({}, 500)
  if (google.isAppRefused) return send({ error: { errors: [{ reason: 'insufficientPermissions' }] } }, 403)
  if (url.pathname === '/drive/v3/changes/startPageToken') return send({ startPageToken: driveMarker() })
  if (url.pathname === '/drive/v3/changes')
    return send({ changes: url.searchParams.get('pageToken') === driveMarker() ? [] : [{ fileId: 'algum' }] })
  if (url.pathname.startsWith('/drive/v3/files/')) {
    // O Drive ainda entrega pelo ID o que está na lixeira.
    const wanted = [...google.files, ...google.trash].find((sent) => url.pathname.endsWith('/' + sent.id))
    if (req.method === 'PATCH') {
      if (JSON.parse(body).trashed !== true) return send({}, 400)
      google.files = google.files.filter((sent) => sent !== wanted)
      google.trash.push(wanted)
      return send({ id: wanted.id })
    }
    google.downloads++
    return send(wanted.content)
  }
  if (url.pathname.startsWith('/upload/')) {
    await new Promise((resolve) => setTimeout(resolve, google.uploadDelay))
    const [metadata, content] = body
      .split('\r\n\r\n')
      .slice(1)
      .map((part) => part.split('\r\n--')[0])
    const sent = { ...JSON.parse(metadata), id: 'arquivo-' + crypto.randomUUID() }
    if (sent.name.endsWith('.json')) google.files.push({ ...sent, content: JSON.parse(content) })
    else google.others.push({ ...sent, content })
    return send({ id: sent.id })
  }
  if (url.searchParams.get('q')?.includes('ledger-events'))
    return send({ files: google.files.map(({ id, name }) => ({ id, name })) })
  if (req.method === 'POST') {
    const folder = { ...JSON.parse(body), id: 'pasta-' + google.others.length }
    google.others.push(folder)
    return send(folder)
  }
  const wanted = [...url.searchParams.get('q').matchAll(/key='(.*?)' and value='(.*?)'/g)]
  send({ files: google.others.filter((item) => wanted.every(([, key, value]) => item.appProperties[key] === value)) })
})
await new Promise((resolve) => googleServer.listen(4197, '127.0.0.1', resolve))
const built = Object.fromEntries(
  await Promise.all(
    ['dist-e2e/version.json', 'dist-e2e/sw.js'].map(async (path) => [path, await readFile(path, 'utf8')]),
  ),
)
const app = await serve(4199, 'dist-e2e', {
  PLUGGY_CLIENT_ID: 'id-inventado',
  PLUGGY_CLIENT_SECRET: 'segredo-inventado',
  PLUGGY_ITEM_ID: 'item-inventado',
})

const profile = await mkdtemp(join(tmpdir(), 'of-e2e-'))
const otherProfile = await mkdtemp(join(tmpdir(), 'of-e2e-outro-'))
const problems = []
let failures = 0
let context
let page
function expect(condition, message) {
  if (!condition) throw new Error(message)
}
const durations = []
async function check(name, run) {
  const startedAt = performance.now()
  try {
    await run()
    console.log('OK    ' + name)
  } catch (error) {
    failures++
    console.log('FALHA ' + name + ': ' + error.message.trim().replace(/\s+/g, ' ').slice(0, 400))
  }
  durations.push({ name, seconds: (performance.now() - startedAt) / 1000 })
}
async function openBrowser(directory = profile) {
  context = await chromium.launchPersistentContext(directory, {
    executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium',
    headless: true,
    viewport: { width: 390, height: 844 },
  })
  page = context.pages()[0]
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('pageerror', (error) => problems.push(error.message))
}
const visible = (selector, text) => page.locator(selector, { hasText: text }).first().waitFor({ timeout: 8000 })
const openBadge = () => page.click('#sync-badge summary')
/** Pelo badge, em qualquer tela. Os detalhes se fecham, para não cobrir o que o teste vai usar. */
async function startSync() {
  await openBadge()
  await page.click('#sync')
  await page.click('#sync-badge summary')
}
const events = () =>
  page.evaluate(() =>
    fetch('/export')
      .then((r) => r.json())
      .then((body) => body.events),
  )
async function sync() {
  await page.goto(BASE + '/')
  const before = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const r = indexedDB.open('open-financial')
        r.onsuccess = () => {
          const g = r.result.transaction('values').objectStore('values').get('sync.last')
          g.onsuccess = () => {
            r.result.close()
            resolve(g.result?.attemptedAt ?? 0)
          }
        }
      }),
  )
  await startSync()
  await page.waitForFunction(
    (previous) =>
      new Promise((resolve) => {
        const r = indexedDB.open('open-financial')
        r.onsuccess = () => {
          const g = r.result.transaction('values').objectStore('values').get('sync.last')
          g.onsuccess = () => {
            r.result.close()
            resolve(g.result?.attemptedAt > previous && !g.result.unfinished)
          }
        }
      }),
    before,
  )
  await page.locator('#sync:not([disabled])').waitFor({ state: 'attached' })
  // A tela só está pronta quando mostra o resultado, e não o que havia antes.
  await page.locator('#sync-badge', { hasNotText: 'Sincronizando' }).waitFor()
}

async function exchange() {
  await page.goto(BASE + '/settings')
  const done = page.waitForResponse((response) => response.url().endsWith('/drive/sync'))
  await page.click('#sync-drive')
  await (await done).finished()
  await page.locator('#sync-drive:not([disabled])').waitFor()
}
/** O que as telas leem, para comparar um aparelho com outro. */
const projection = () =>
  page.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const r = indexedDB.open('open-financial')
      r.onsuccess = () => resolve(r.result)
    })
    const all = (store) =>
      new Promise((resolve) => {
        db.transaction(store).objectStore(store).getAll().onsuccess = (e) => resolve(e.target.result)
      })
    const stores = await Promise.all([all('accounts'), all('transactions')])
    db.close()
    const sorted = (value) =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).sort())
        : value
    return JSON.stringify(stores, (_, value) => sorted(value))
  })
const VALUE_KEYS = {
  tags: 'tags',
  bankNames: 'bank.names',
  budgets: 'budgets',
  recurring: 'recurring',
  investments: 'investments',
}
/** O que o app foi gravando a cada mudança tem de ser o mesmo que se obtém refazendo tudo dos eventos. */
async function expectProjected() {
  const stored = await page.evaluate(async (keys) => {
    const db = await new Promise((resolve) => {
      indexedDB.open('open-financial').onsuccess = (e) => resolve(e.target.result)
    })
    const read = (store, key) =>
      new Promise((resolve) => {
        const table = db.transaction(store).objectStore(store)
        const request = key ? table.get(key) : table.getAll()
        request.onsuccess = () => resolve(request.result)
      })
    const found = { accounts: await read('accounts'), transactions: await read('transactions') }
    for (const [name, key] of Object.entries(keys)) found[name] = await read('values', key)
    db.close()
    return found
  }, VALUE_KEYS)
  const rebuilt = project(await events())
  const byId = (list, id) => Object.fromEntries(list.map((each) => [each[id], each]))
  const pairs = {
    ...Object.fromEntries(Object.keys(VALUE_KEYS).map((name) => [name, [stored[name], rebuilt[name]]])),
    accounts: [byId(stored.accounts, 'accountId'), Object.fromEntries(rebuilt.accounts)],
    transactions: [byId(stored.transactions, 'transactionId'), Object.fromEntries(rebuilt.transactions)],
  }
  // O campo apagado fica gravado como `undefined`, e no JSON ele some dos dois lados.
  const plain = (value) => JSON.parse(JSON.stringify(value))
  for (const [name, [saved, wanted]] of Object.entries(pairs))
    expect(isDeepStrictEqual(plain(saved), plain(wanted)), 'o gravado difere dos eventos: ' + name)
}
const eventIds = async () => JSON.stringify((await events()).map((event) => event.id).sort())

try {
  await openBrowser()
  await check('primeiro acesso instala o app', async () => {
    await page.goto(BASE + '/')
    await visible('#empty-month', 'Conecte ao Pluggy')
    expect(!(await page.textContent('#overview')).includes('R$'), 'mostrou zeros antes de ter dados')
    await visible('#empty-month', 'Conectar ao Pluggy')
    // O Drive vem antes do Pluggy, e os dois ficam nos detalhes.
    await visible('#sync-badge summary', 'Configure o Drive')
    await openBadge()
    const actions = await page.locator('#sync-badge a').allTextContents()
    expect(actions.join() === 'Conectar ao Drive,Conectar ao Pluggy', actions.join())
    expect((await page.locator('#sync').count()) === 0, 'ofereceu sincronizar sem nada conectado')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'badge-empty.png') })
    await page.setViewportSize({ width: 1280, height: 860 })
    if (screenshots) await page.screenshot({ path: join(screenshots, 'badge-empty-wide.png') })
    await page.setViewportSize({ width: 390, height: 844 })
  })
  await check('conectado, o app sincroniza sozinho ao abrir', async () => {
    await page.goto(BASE + '/settings')
    await page.click('#dev-credential')
    await visible('#toast', 'Guardado')
    await page.goto(BASE + '/')
    await visible('.total', '4.321,09')
    await visible('#sync-badge', 'Sincronizado agora')
    await visible('#sync-badge', 'Próxima em 14:')
    await visible('#overview', '−R$ 980,40'.replace(' ', String.fromCharCode(160)))
  })
  await check('texto do banco aparece como texto', async () => {
    await visible('.transaction', '<img src=x')
    expect((await page.locator('main img').count()) === 0, 'o HTML foi interpretado')
  })
  await check('sincronizar de novo não cria eventos nem pede outra chave', async () => {
    const before = (await events()).length
    expect(before === 16, 'esperava 16 eventos, havia ' + before)
    await sync()
    expect((await events()).length === before, 'surgiram eventos repetidos')
    expect(bank.authCalls === 1, 'pediu a chave ' + bank.authCalls + ' vezes')
  })
  await check('só as mudanças do banco viram eventos', async () => {
    const before = (await events()).length
    bank.transactions.find((t) => t.id === 'c1').status = 'POSTED'
    bank.transactions = bank.transactions.filter((t) => t.id !== 't3')
    await sync()
    const added = (await events())
      .sort((a, b) => a.clock - b.clock)
      .slice(before)
      .map((event) => event.type)
      .sort()
    expect(added.join() === 'TransactionImported,TransactionRemoved', added.join())
    expect(
      (await page.locator('.transaction', { hasText: 'Aluguel' }).count()) === 0,
      'a transação removida ainda aparece',
    )
  })
  await check('falha do Pluggy avisa e não apaga nada', async () => {
    bank.down = true
    const before = (await events()).length
    await sync()
    await visible('#sync-badge summary', 'Aviso do banco')
    await openBadge()
    await visible('#sync-badge .problem', 'o Pluggy respondeu 500')
    await page.waitForTimeout(2500)
    expect(await page.isVisible('#sync-badge .problem'), 'os detalhes se fecharam sozinhos')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'badge-problem.png') })
    expect((await page.locator('main .problem').count()) === 0, 'o aviso continua no Início')
    await visible('.total', '4.321,09')
    expect((await events()).length === before, 'o histórico mudou')
    bank.down = false
    await sync()
    expect((await page.locator('.problem').count()) === 0, 'o aviso ficou depois de resolver')
  })
  await check('o badge sincroniza de qualquer tela, sem sair dela', async () => {
    await page.goto(BASE + '/transactions')
    await page.evaluate(() => (window.sameDocument = true))
    bank.transactions.push(transaction('t8', 'checking', 0, -6, 'DEBIT', 'Chaveiro'))
    bank.delay = 200
    await openBadge()
    await page.click('#sync')
    await visible('#sync:disabled', 'Sincronizando')
    await visible('.transaction', 'Chaveiro')
    await visible('#sync:not([disabled])', 'Sincronizar agora')
    bank.delay = 0
    expect(await page.evaluate(() => window.sameDocument), 'a tela recarregou')
    bank.transactions = bank.transactions.filter(({ id }) => id !== 't8')
    await sync()
  })
  await check('chave recusada pelo Pluggy é um aviso só, e trocá-la resolve', async () => {
    bank.isKeyRefused = true
    await sync()
    await visible('#sync-badge summary', 'Pluggy recusado')
    await openBadge()
    expect((await page.locator('#sync-badge .attention').count()) === 2, 'esperava a chave e o Drive não configurado')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'badge-key.png') })
    await visible('.total', '4.321,09')
    bank.isKeyRefused = false
    await page.click('#sync-badge a:has-text("Trocar a chave")')
    await page.click('#change-key')
    await page.fill('[name=clientId]', 'id-inventado')
    await page.fill('[name=clientSecret]', 'segredo-inventado')
    await page.click('#key-form .button')
    await visible('#toast', 'Chave do Pluggy trocada')
    await visible('#sync-badge summary', 'Configure o Drive')
  })
  await check('duas abas sincronizando juntas não duplicam', async () => {
    const before = (await events()).length
    bank.transactions.push(transaction('t9', 'checking', 0, -5, 'DEBIT', 'Café'))
    await page.evaluate(() =>
      Promise.all([1, 2, 3].map(() => fetch('/sync', { method: 'POST' }).then((r) => r.text()))),
    )
    expect((await events()).length === before + 1, 'esperava um evento novo')
  })
  await check('filtro por conta e navegação por mês', async () => {
    await page.goto(BASE + '/accounts')
    await page.click('.credit-card:has-text("Cartão Black")')
    await page.click('#sheet a:has-text("Ver transações")')
    await visible('.transaction', 'Supermercado')
    expect((await page.locator('.transaction', { hasText: 'Salário' }).count()) === 0, 'mostrou outra conta')
    expect(await page.locator('.transaction .card-small').count(), 'a compra do cartão não mostra o cartão')
    expect((await page.locator('.transaction .bank-logo').count()) === 0, 'o cartão mostra o logo de conta')
    await page.goto(BASE + '/transactions?account=checking')
    await visible('.transaction', 'Salário')
    const [logo, drawing] = await page
      .locator('.transaction .bank-logo')
      .first()
      .evaluate((mark) => [mark, mark.firstElementChild].map((each) => each.getBoundingClientRect().width))
    expect(logo === 20 && drawing <= logo, `o logo saiu cortado: ${drawing} em ${logo}`)
    await page.goto(BASE + '/transactions?account=card')
    const month = await page.locator('#month').textContent()
    let found = 0
    for (let i = 0; i < 2 && !found; i++) {
      await page.click('[aria-label="Mês anterior"]')
      await page.waitForFunction((previous) => document.querySelector('#month').textContent !== previous, month)
      found = await page.locator('.transaction', { hasText: 'streaming' }).count()
    }
    expect(found === 1, 'não achou a transação antiga')
  })
  const rowOf = (description) => page.locator('.transaction', { hasText: description }).first()
  /** Abre o seletor de uma linha da ficha. */
  const openRow = async (id) => {
    await page.click(id + ' > button')
    await page.locator(id + '-picker').waitFor()
  }
  /** O que se muda pouco fica fechado na ficha. */
  const openMore = async () => {
    if (!(await page.locator('#more-options[open]').count())) await page.click('#more-options > summary')
  }
  /** Escolhe numa linha da ficha e espera a escolha ser guardada. */
  const chooseInRow = async (id, option) => {
    await openRow(id)
    const saved = page.waitForResponse((response) => response.request().method() === 'POST')
    await page
      .locator(id + '-picker')
      .locator(option)
      .click()
    await (await saved).finished()
    await page.locator(id + '-picker').waitFor({ state: 'hidden' })
  }
  const chooseCount = async (choice) => {
    await openMore()
    await chooseInRow('#count-row', `button[value=${choice}]`)
    await page.locator(`#month-count [value=${choice}][aria-pressed=true]`).waitFor({ state: 'attached' })
    expect(await page.locator('#more-options[open]').count(), 'escolher fechou as outras opções')
  }
  const chooseMonth = (month) => chooseInRow('#month-row', month ? `button[value="${month}"]` : 'button.button-quiet')
  const pickTag = async (name) => {
    // Em "Dar tags" as tags ficam à vista, sem linha para abrir.
    if (await page.locator('#tag-row').count()) await openRow('#tag-row')
    if (name === 'Sem tag') await page.click('#tag-choice button[value=""]')
    else await page.locator('#tag-choice button', { hasText: name }).click()
  }
  const openSheet = async (description) => {
    await rowOf(description).locator('.transaction-name').click()
    await visible('#sheet-title', description)
  }
  /** Percorre o meio da faixa do anel, grau a grau: nenhum ponto pode deixar ver o fundo. */
  const expectClosedRing = async (selector) => {
    await page
      .locator(selector + ' share-donut circle:not(.stroke-panel)')
      .first()
      .waitFor()
    const drawing = await page
      .locator(selector + ' share-donut svg')
      .evaluate((svg) => new XMLSerializer().serializeToString(svg))
    // Numa página em branco: a CSP do app não deixa abrir imagem de `data:`.
    const blank = await context.newPage()
    const gaps = await blank.evaluate(async (drawing) => {
      const svg = new DOMParser().parseFromString(drawing, 'image/svg+xml').documentElement
      for (const circle of svg.querySelectorAll('circle:not(.stroke-panel)')) circle.setAttribute('stroke', '#ff0000')
      svg.setAttribute('width', '420')
      svg.setAttribute('height', '420')
      const image = new Image()
      const loaded = new Promise((resolve, reject) => {
        image.onload = resolve
        image.onerror = () => reject(new Error('o desenho não abriu'))
      })
      image.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(svg))
      await loaded
      const canvas = new OffscreenCanvas(420, 420).getContext('2d')
      canvas.drawImage(image, 0, 0)
      return Array.from({ length: 360 }, (_, degree) => {
        const angle = (degree * Math.PI) / 180
        const [x, y] = [Math.cos(angle), Math.sin(angle)].map((part) => Math.round(210 + 159 * part))
        return canvas.getImageData(x, y, 1, 1).data[3]
      }).filter((alpha) => alpha < 250).length
    }, drawing)
    await blank.close()
    expect(gaps === 0, selector + ': o anel tem ' + gaps + ' graus sem cor')
  }
  /** Onde cada parte do anel começa, com a volta valendo 100. */
  const ringStarts = (selector) =>
    page
      .locator(selector + ' share-donut circle:not(.stroke-panel)')
      .evaluateAll((arcs) => arcs.map((arc) => Math.round(-Number(arc.getAttribute('stroke-dashoffset')) * 10) / 10))
  const waitRing = async (selector, starts) => {
    for (let i = 0; i < 50 && String(await ringStarts(selector)) !== String(starts); i++) await page.waitForTimeout(100)
    expect(String(await ringStarts(selector)) === String(starts), 'anel: ' + (await ringStarts(selector)))
  }
  const openFilters = () => page.click('#open-filters')
  const closeFilters = async () => {
    await page.click('#filter-dialog .button')
    await page.locator('#filter-dialog').waitFor({ state: 'hidden' })
  }
  const closeSheet = async () => {
    await page.click('#sheet [aria-label=Fechar]')
    await page.locator('#sheet').waitFor({ state: 'hidden' })
  }
  const chooseTag = async (description, name) => {
    await openSheet(description)
    const saved = page.waitForResponse((response) => response.url().endsWith('/transactions/tag'))
    await pickTag(name)
    await (await saved).finished()
    await closeSheet()
  }
  const waitTag = async (description, name) => {
    for (let i = 0; i < 80 && (await shownTag(description)) !== name; i++) await page.waitForTimeout(100)
    expect((await shownTag(description)) === name, `${description}: ${await shownTag(description)}`)
  }
  const shownTag = async (description) => {
    const shown = rowOf(description).locator('.shown-tag')
    return (await shown.count()) ? shown.innerText() : 'Sem tag'
  }
  const tagEvents = async () => (await events()).filter((event) => event.type === 'TagSet')
  await check('marcar, trocar e tirar a tag na lista, sem o banco apagar a escolha', async () => {
    await page.goto(BASE + '/transactions')
    await chooseTag('Farmácia', 'Lazer')
    await chooseTag('Farmácia', 'Saúde')
    await chooseTag('Supermercado', 'Alimentação')
    await chooseTag('Salário', 'Contas')
    await chooseTag('Salário', 'Sem tag')
    bank.transactions.find((t) => t.id === 'c2').description = 'Farmácia Central'
    await sync()
    await page.goto(BASE + '/transactions')
    await visible('.transaction', 'Farmácia Central')
    const shown = [await shownTag('Farmácia'), await shownTag('Supermercado'), await shownTag('Salário')]
    expect(shown.join() === 'Saúde,Alimentação,Sem tag', shown.join())
    expect((await tagEvents()).length === 5, 'esperava 5 escolhas no histórico')
  })
  await check('criar tag com cor a oferece na lista, e nome repetido é recusado', async () => {
    await page.goto(BASE + '/tags')
    expect((await page.locator('.tag').count()) === 8, 'esperava as 8 tags iniciais')
    const create = async (name) => {
      await page.click('#new-tag')
      expect(await page.isDisabled('#tag-form .button'), 'deixaria criar sem nome')
      await page.fill('#tag-form [name=name]', name)
      await page.locator('#tag-form label', { hasText: 'Laranja' }).click()
      expect(await page.isDisabled('#tag-form .button'), 'deixaria criar sem orçamento')
      await page.selectOption('#tag-form [name=budgetId]', { label: 'Prazeres' })
      await page.click('#tag-form .button')
    }
    await create('<b>Viagem</b>')
    await visible('#toast', 'Tag criada')
    await page.locator('#sheet').waitFor({ state: 'hidden' })
    await visible('.tag', '<b>Viagem</b>')
    expect((await page.locator('.tag', { hasText: 'Viagem' }).locator('.bg-tag-orange').count()) === 1, 'sem a cor')
    await create('lazer')
    await visible('#tag-problem', 'já existe')
    expect((await page.inputValue('#tag-form [name=name]')) === 'lazer', 'a recusa apagou o que foi digitado')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'new-tag.png') })
    await closeSheet()
    expect((await page.locator('.tag').count()) === 9, 'esperava 9 tags')
    await page.goto(BASE + '/transactions')
    await chooseTag('Salário', '<b>Viagem</b>')
    await page.reload()
    expect((await shownTag('Salário')) === '<b>Viagem</b>', await shownTag('Salário'))
    await page.goto(BASE + '/tags')
    await visible('.tag', '1 transação no mês')
  })
  await check('busca e filtros valem juntos, ficam no endereço e seguem na conexão ao vivo', async () => {
    await page.goto(BASE + '/transactions')
    const names = () => page.locator('.transaction-name').allInnerTexts()
    const waitCount = async (total) => {
      for (let i = 0; i < 50 && (await page.locator('.transaction').count()) !== total; i++)
        await page.waitForTimeout(100)
      expect((await page.locator('.transaction').count()) === total, (await names()).join(' | '))
    }
    const all = await page.locator('.transaction').count()
    await page.click('#filters [name=q]')
    await page.keyboard.type('farmacia')
    await waitCount(1)
    expect(new URL(page.url()).searchParams.get('q') === 'farmacia', page.url())
    expect(await page.evaluate(() => document.activeElement.name === 'q'), 'a busca perdeu o foco')
    await openFilters()
    await page.selectOption('#filters [name=account]', { label: 'Cartão Black' })
    await page.selectOption('#filters [name=tag]', { label: 'Saúde' })
    await waitCount(1)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'filters.png') })
    await closeFilters()
    // Uma mudança refaz a tela pela conexão ao vivo, que precisa respeitar os filtros de agora.
    await chooseTag('Farmácia', 'Lazer')
    await waitCount(0)
    await visible('#transaction-results', 'Nenhuma transação com esses filtros')
    await openFilters()
    await page.selectOption('#filters [name=tag]', { label: 'Lazer' })
    await waitCount(1)
    await closeFilters()
    await page.reload()
    await waitCount(1)
    await chooseTag('Farmácia', 'Saúde')
    await waitCount(0)
    await page.click('#clear-filters')
    await waitCount(all)
  })
  await check('orçamento, tipo, dia e valor filtram juntos, e cada etiqueta tira só o seu filtro', async () => {
    await page.goto(BASE + '/transactions')
    const names = async () => (await page.locator('.transaction-name').allInnerTexts()).sort().join()
    const waitNames = async (wanted) => {
      for (let i = 0; i < 50 && (await names()) !== wanted; i++) await page.waitForTimeout(100)
      expect((await names()) === wanted, await names())
    }
    const all = await names()
    expect(!(await page.isVisible('#filters [name=budget]')), 'os filtros começaram abertos')
    await openFilters()
    await page.selectOption('#filters [name=budget]', { label: 'Custos Fixos' })
    await waitNames('Farmácia Central,Supermercado')
    await page.selectOption('#filters [name=kind]', { label: 'Gastou' })
    await page.fill('#filters [name=min]', '48.01')
    await waitNames('Supermercado')
    await visible('#list-summary', '1 transação')
    await visible('#list-summary', 'R$ 212,35')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'more-filters.png') })
    await closeFilters()
    await page.locator('.filter-chip', { hasText: 'A partir de' }).click()
    await waitNames('Farmácia Central,Supermercado')
    expect((await page.locator('.filter-chip').count()) === 2, 'tirou mais de um filtro')
    await page.click('#clear-filters')
    await waitNames(all)
    await page.goto(BASE + '/transactions?kind=nada&budget=nada&day=2026-02-31&min=abc&order=nada')
    await waitNames(all)
    expect((await page.locator('.filter-chip').count()) === 0, 'aceitou filtro que não existe')
  })
  await check('a tabela ordena por data ou valor pelo teclado, e a ordem sobrevive aos filtros', async () => {
    await page.setViewportSize({ width: 1280, height: 860 })
    await page.goto(BASE + '/transactions')
    const amounts = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('.transaction')].map((row) =>
          Number(row.lastElementChild.textContent.replace(/[^\d]/g, '')),
        ),
      )
    const sorted = (list, direction) => list.every((value, i) => !i || direction * (value - list[i - 1]) >= 0)
    const [table, row] = await Promise.all(
      ['[role=table]', '.transaction'].map((selector) => page.locator(selector).first().boundingBox()),
    )
    expect(table.width - row.width <= 2, 'a linha não vai de ponta a ponta da tabela')
    const header = page.locator('[role=columnheader]', { hasText: 'Valor' })
    expect((await header.getAttribute('aria-sort')) === 'none', 'a lista não começou pela data')
    await header.locator('a').focus()
    await page.keyboard.press('Enter')
    await page.locator('[role=columnheader][aria-sort=descending]', { hasText: 'Valor' }).waitFor()
    expect(sorted(await amounts(), -1) && (await amounts()).length > 2, (await amounts()).join())
    expect((await page.locator('[role=table] h3').count()) === 0, 'manteve as faixas de dia')
    await page.locator('.transaction').nth(1).hover()
    if (screenshots) await page.screenshot({ path: join(screenshots, 'by-amount.png') })
    await openFilters()
    await page.selectOption('#filters [name=kind]', { label: 'Gastou' })
    if (screenshots) await page.screenshot({ path: join(screenshots, 'filters-desktop.png') })
    await closeFilters()
    await page.locator('.filter-chip', { hasText: 'Gastou' }).waitFor()
    expect(sorted(await amounts(), -1), 'o filtro perdeu a ordem')
    await page.locator('[role=columnheader]', { hasText: 'Valor' }).locator('a').click()
    await page.locator('[role=columnheader][aria-sort=ascending]', { hasText: 'Valor' }).waitFor()
    expect(sorted(await amounts(), 1), (await amounts()).join())
    await page.setViewportSize({ width: 390, height: 844 })
  })
  await check('"Não contar no mês" recua a transação, sai das somas e pode ser desfeito', async () => {
    await page.goto(BASE + '/transactions?outside=show')
    const before = await page.textContent('#list-summary')
    const toggle = async (isExcluded) => {
      await openSheet('Supermercado')
      await chooseCount(isExcluded ? 'ignore' : 'count')
      await page
        .locator('.transaction.excluded', { hasText: 'Supermercado' })
        .waitFor({ state: isExcluded ? 'attached' : 'detached' })
      await closeSheet()
    }
    await toggle(true)
    await page.waitForFunction((text) => document.querySelector('#list-summary').textContent !== text, before)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'excluded.png'), fullPage: true })
    await page.reload()
    await visible('.transaction.excluded', 'Não conta no mês')
    await toggle(false)
    await page.waitForFunction((text) => document.querySelector('#list-summary').textContent === text, before)
    expect((await shownTag('Supermercado')) === 'Alimentação', 'perdeu a tag')
  })
  await check('a lista esconde as que não contam, e o dono escolhe vê-las', async () => {
    const market = page.locator('.transaction', { hasText: 'Supermercado' })
    await page.goto(BASE + '/transactions')
    const before = await page.innerText('#list-summary')
    expect(!(await page.locator('#hidden-transactions').count()), 'já havia escondidas')
    await openSheet('Supermercado')
    await chooseCount('ignore')
    await market.waitFor({ state: 'detached' })
    await visible('#sheet-title', 'Supermercado')
    await closeSheet()
    await visible('#hidden-transactions', '1 transação está fora da lista')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'hidden.png'), fullPage: true })

    await openFilters()
    expect(await page.isChecked('#hide-outside'), 'a opção não veio marcada')
    if (screenshots) await page.waitForTimeout(300)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'hide-outside.png') })
    await page.uncheck('#hide-outside')
    await closeFilters()
    await market.waitFor()
    await visible('#active-filters', 'Com as de fora da lista')
    await page.reload()
    await market.waitFor()
    await openFilters()
    expect(!(await page.isChecked('#hide-outside')), 'a escolha se perdeu ao recarregar')
    await page.check('#hide-outside')
    await closeFilters()
    await market.waitFor({ state: 'detached' })
    expect(!new URL(page.url()).search.includes('outside'), page.url())

    // Pedir as de fora mostra essas, mesmo com a opção marcada.
    await page.goto(BASE + '/transactions?kind=outside')
    await market.waitFor()
    await page.goto(BASE + '/transactions?q=supermercado')
    await page.click('#hidden-transactions a')
    await openSheet('Supermercado')
    await chooseCount('count')
    await page.locator('.transaction.excluded').waitFor({ state: 'detached' })
    await page.goto(BASE + '/transactions')
    expect((await page.innerText('#list-summary')) === before, 'não voltou ao que era')
  })
  await check('"Só esconder" tira da lista e dos gastos, e o que sobra continua igual', async () => {
    const market = page.locator('.transaction', { hasText: 'Supermercado' })
    const read = async (id) => ((await page.locator(id).count()) ? page.innerText(id) : '')
    const readBudget = async () => {
      await page.goto(BASE + '/budget')
      await page.locator('#left').waitFor()
      return { left: await read('#left'), spent: await read('#spent'), hidden: await read('#hidden-total') }
    }
    const before = await readBudget()
    expect(before.hidden === '', 'já havia escondidas')
    await page.goto(BASE + '/transactions')
    await openSheet('Supermercado')
    await chooseCount('hide')
    await market.waitFor({ state: 'detached' })
    await visible('#count-row > button', 'Só esconder')
    if (screenshots) await openMore()
    if (screenshots) await openRow('#count-row')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'hide-only.png') })
    await closeSheet()
    const after = await readBudget()
    expect(after.left === before.left && after.spent !== before.spent, JSON.stringify([before, after]))
    expect(after.hidden.includes('212,35'), after.hidden)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'hidden-total.png') })
    await page.click('#hidden-total a')
    await visible('.transaction.excluded', 'Só escondida')
    await openSheet('Supermercado')
    await chooseCount('ignore')
    await visible('#active-filters', 'Só escondidas')
    await market.waitFor({ state: 'detached' })
    await closeSheet()
    const ignored = await readBudget()
    expect(ignored.left !== before.left && ignored.hidden === '', JSON.stringify([before, ignored]))
    await page.goto(BASE + '/transactions?kind=outside')
    await openSheet('Supermercado')
    await chooseCount('count')
    await market.waitFor({ state: 'detached' })
    await closeSheet()
    expect(JSON.stringify(await readBudget()) === JSON.stringify(before), 'não voltou ao que era')
  })
  await check('"Dar tags" passa pelas que estão sem tag, pula e fecha no fim', async () => {
    for (const screen of ['/transactions', '/budget']) {
      await page.goto(BASE + screen)
      expect(!(await page.innerText('main')).includes('Dar tags'), 'o aviso apareceu em ' + screen)
    }
    await page.goto(BASE + '/')
    const missing = Number.parseInt(await page.innerText('#untagged strong'), 10)
    expect(missing > 1, 'precisa de mais de uma sem tag: ' + missing)
    await page.click('#triage')
    await visible('#triage-left', String(missing))
    const first = await page.textContent('#sheet-title')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'triage.png') })
    await page.click('#skip')
    await page.waitForFunction((title) => document.querySelector('#sheet-title').textContent !== title, first)
    const tagged = []
    for (let left = missing; left > 0; left--) {
      await visible('#triage-left', String(left))
      tagged.push((await page.textContent('#sheet-title')).replace('Transação: ', ''))
      await pickTag('Lazer')
    }
    await visible('#toast', 'Tudo tem tag')
    await page.locator('#sheet').waitFor({ state: 'hidden' })
    await page.locator('#untagged').waitFor({ state: 'detached' })
    expect(new Set(tagged).size === missing, tagged.join(' | '))
    await page.goto(BASE + '/transactions')
    for (const description of tagged) await chooseTag(description, 'Sem tag')
  })
  const budgetText = async (month = '') => {
    await page.goto(BASE + '/budget' + (month && '?month=' + month))
    return (await page.innerText('#budget')).replace(/\s+/g, ' ')
  }
  const openPlan = async () => {
    await page.click('#adjust-budget')
    await visible('#plan-status', 'Nada mudou')
    expect(await page.isDisabled('#save-plan'), 'deixaria salvar sem mudança')
  }
  const fillPlan = async (fields) => {
    for (const [id, value] of Object.entries(fields)) await page.fill('#share-' + id, value)
  }
  const chooseInPlan = (label) => page.locator('#plan-form label', { hasText: label }).first().click()
  /** Salva e volta ao orçamento do mesmo mês. */
  const savePlan = async () => {
    await page.click('#save-plan')
    await visible('#toast', 'Divisão salva')
    await visible('#plan-status', 'Nada mudou')
    await page.click('#back-to-budget')
    await page.locator('#budget').waitFor()
  }
  const lastMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1)).toISOString().slice(0, 7)
  await check('a divisão do mês só é salva com 100%, e um mês não altera o outro', async () => {
    const past = await budgetText(lastMonth)
    expect(past.includes('Limite, 30%') && past.includes('Meta, 25%'), past)
    expect((await budgetText()).includes('Limite, 30%'), 'o mês não começou com a divisão padrão')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'budget.png'), fullPage: true })
    await openPlan()
    expect(await page.isDisabled('#restore-plan'), 'restauraria o que já é o padrão')
    await waitRing('#plan-form', [0, 30, 45, 55, 70, 75])
    await expectClosedRing('#plan-form')
    await fillPlan({ fixed: '20' })
    await visible('#plan-status', 'Faltam 10% para distribuir')
    // A última parte é o que falta.
    await waitRing('#plan-form', [0, 20, 35, 45, 60, 65, 90])
    await expectClosedRing('#plan-form')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'plan-missing.png'), fullPage: true })
    expect(await page.isDisabled('#save-plan'), 'deixaria salvar 90%')
    await fillPlan({ freedom: '35.5' })
    await visible('#plan-status', 'Passou 0,5% do total')
    await waitRing('#plan-form', [0, 19.9, 34.8, 44.8, 59.7, 64.7])
    await fillPlan({ freedom: '35' })
    await visible('#plan-status', 'Tudo distribuído')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'plan.png'), fullPage: true })
    await savePlan()
    await visible('#budget-fixed', '20%')
    expect((await budgetText(lastMonth)) === past, 'o mês anterior mudou')

    await openPlan()
    await fillPlan({ fixed: '50', freedom: '5' })
    await savePlan()
    expect((await budgetText(lastMonth)).includes('Limite, 50%'), 'o mês anterior não mudou')
    expect((await budgetText()).includes('Limite, 20%'), 'o mês atual mudou junto')
  })
  await check('a base pode ser um valor fixo, e a divisão padrão volta com um toque', async () => {
    await budgetText()
    await openPlan()
    await chooseInPlan('Valor fixo')
    await visible('#plan-status', 'Informe um valor maior que zero')
    await page.fill('#plan-form [name=amount]', '1000.01')
    await page.click('#restore-plan')
    await savePlan()
    await visible('#budget-base', 'valor fixo: R$ 1.000,01')
    await visible('#budget-fixed', 'R$ 300,01')
    const recorded = (await events()).filter((event) => event.type === 'BudgetPlanSet').at(-1)
    expect(recorded.base === 100001 && recorded.shares.fixed === 3000, JSON.stringify(recorded))
    await openPlan()
    await chooseInPlan('O que entrou no mês')
    await savePlan()
    await visible('#budget-base', 'o que entrou no mês')
  })
  await check('o ajuste não salvo sobrevive à troca de mês e de tela, e "Desfazer" volta ao salvo', async () => {
    await budgetText()
    await openPlan()
    await fillPlan({ fixed: '12,5'.replace(',', '.') })
    await visible('#plan-total', '82,5%')
    await page.click('[aria-label="Mês anterior"]')
    await visible('#plan-status', 'Nada mudou')
    await page.goto(BASE + '/tags')
    await budgetText()
    await page.click('#adjust-budget')
    await visible('#plan-status', 'Faltam 17,5% para distribuir')
    expect((await page.inputValue('#share-fixed')) === '12.5', await page.inputValue('#share-fixed'))
    await page.click('#undo-plan')
    await visible('#plan-status', 'Nada mudou')
    expect((await page.inputValue('#share-fixed')) === '30', 'não voltou ao salvo')
    await page.click('#back-to-budget')
    await openPlan()
  })
  await check('as fatias em R$ fecham em 100%, e "Restaurar valores padrão" desfaz a divisão', async () => {
    await budgetText()
    await openPlan()
    await chooseInPlan('Valor fixo')
    await page.fill('#plan-form [name=amount]', '700')
    await chooseInPlan('Em R$')
    // Um sétimo não cabe em centésimos de por cento: só fecha se a última ficar com a sobra.
    await fillPlan({ fixed: '100', comfort: '100', fun: '100', goals: '100', knowledge: '100', freedom: '200' })
    await visible('#plan-status', 'Tudo distribuído')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'plan-amount.png'), fullPage: true })
    await savePlan()
    await visible('#budget-freedom', 'R$ 199,85')
    await openPlan()
    await page.click('#restore-plan')
    await chooseInPlan('O que entrou no mês')
    expect(await page.isDisabled('#restore-plan'), 'restauraria o que já é o padrão')
    await savePlan()
    await visible('#budget-fixed', 'Limite, 30%')
  })
  await check('o orçamento muda na tag inteira ou só numa transação', async () => {
    await page.goto(BASE + '/tags')
    const food = page.locator('.tag', { hasText: 'Alimentação' }).locator('.tag-budget')
    expect((await food.innerText()) === 'Custos Fixos', await food.innerText())
    await food.click()
    if (screenshots) await page.screenshot({ path: join(screenshots, 'tag-budget.png') })
    await page.locator('#tag-budget button', { hasText: 'Conforto' }).click()
    await visible('#toast', 'Orçamento da tag salvo')
    expect((await food.innerText()) === 'Conforto', await food.innerText())
    await budgetText()
    await visible('#budget-comfort', '212,35')

    await page.goto(BASE + '/transactions')
    await openSheet('Supermercado')
    await openRow('#budget-row')
    await visible('#budget-choice', 'O da tag: Conforto')
    if (screenshots) await page.waitForTimeout(300)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'budget-row.png') })
    await page.click('#budget-row-picker button:has-text("Fechar")')
    await chooseInRow('#budget-row', 'button:has-text("Metas")')
    await visible('.own-budget', 'em Metas')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'transaction-budget.png') })
    await closeSheet()
    await visible('#list-summary', 'Guardou R$ 212,35')
    await budgetText()
    await visible('#budget-goals', 'R$ 212,35')
    await visible('#budget-comfort', 'R$ 0,00')
    await page.goto(BASE + '/transactions')
    await openSheet('Supermercado')
    await chooseInRow('#budget-row', 'button:has-text("O da tag")')
    await page.locator('.own-budget').waitFor({ state: 'detached' })
    await closeSheet()
  })
  await check('pagar a fatura não conta no mês, e o dono pode corrigir', async () => {
    const before = await budgetText()
    bank.transactions.push(
      transaction('t20', 'checking', 1, -731.2, 'DEBIT', 'Débito programado'),
      transaction('c20', 'card', 0, 731.2, 'CREDIT', 'Crédito recebido'),
    )
    const checking = bank.accounts.find(({ id }) => id === 'checking')
    const { balance } = checking
    checking.balance = balance - 731.2
    await sync()
    expect((await budgetText()) === before, 'a fatura mudou as somas do mês')
    await page.goto(BASE + '/transactions?outside=show')
    for (const name of ['Débito programado', 'Crédito recebido'])
      await rowOf(name).locator('.own-movement', { hasText: 'Pagamento de fatura' }).waitFor()
    await openSheet('Débito programado')
    await visible('#movement-reason', 'O mesmo valor entrou em Cartão Black')
    if (screenshots) await page.waitForTimeout(300)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'own-movement.png') })
    await chooseCount('count')
    await page.locator('.own-movement').first().waitFor({ state: 'detached' })
    await closeSheet()
    expect((await budgetText()) !== before, 'as duas pontas deveriam contar')
    await page.goto(BASE + '/transactions?outside=show')
    await openSheet('Débito programado')
    await chooseCount('ignore')
    await visible('.own-movement', 'Pagamento de fatura')
    await closeSheet()
    expect((await budgetText()) === before, 'desfazer a correção não voltou ao que era')
    bank.transactions = bank.transactions.filter(({ id }) => id !== 't20' && id !== 'c20')
    checking.balance = balance
    await sync()
  })
  await check('o dono divide uma transação entre tags, e cada parte conta na dela', async () => {
    const centsOf = (text) => Number(text.replace(/[^\d]/g, ''))
    const totals = async () => {
      await page.goto(BASE + '/')
      await page.locator('#by-tag').waitFor()
      const rows = await page.locator('.spent-tag').allInnerTexts()
      return Object.fromEntries(rows.map((text) => [text.split('\n')[0].trim(), centsOf(text.split('\n').at(-1))]))
    }
    const spent = async () => centsOf(await page.innerText('#spent'))
    await page.goto(BASE + '/transactions')
    await chooseTag('Supermercado', 'Alimentação')
    const before = await totals()
    const spentBefore = await spent()
    await page.goto(BASE + '/transactions')
    await openSheet('Supermercado')
    await visible('#split-row > button', 'Não')
    await openRow('#split-row')
    const part = page.locator('[name="part:leisure"]')
    const save = page.locator('#split-save')
    expect(await save.isDisabled(), 'deixou guardar sem dividir')
    // Mais do que ela vale não se guarda.
    await part.fill('999999')
    await visible('#split-own', 'As partes passam do valor')
    expect(await save.isDisabled(), 'deixou passar do valor')
    await part.fill('10.50')
    const own = await page.innerText('#split-own')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'split.png') })
    await save.click()
    await visible('#split-row > button', 'Lazer')
    await visible('#tag-row > button', own)
    await visible('#budget-row', 'O da tag de cada parte')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'split-sheet.png') })
    await closeSheet()
    await visible('.shown-tag', 'Alimentação e Lazer')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'split-list.png') })
    const after = await totals()
    expect(after.Alimentação === before.Alimentação - 1050, JSON.stringify([before, after]))
    expect(after.Lazer === (before.Lazer ?? 0) + 1050, JSON.stringify([before, after]))
    expect((await spent()) === spentBefore, 'a divisão mudou o total gasto')
    // O filtro acha pela outra tag, e a soma da lista é a do Início.
    await page.locator('.spent-tag', { hasText: 'Lazer' }).click()
    await visible('.transaction', 'Supermercado')
    expect(centsOf(await page.innerText('#list-summary strong')) === after.Lazer, 'somou a transação inteira')
    // O valor diminui: a ficha avisa, e tudo volta para a tag dela.
    await page.goto(BASE + '/transactions')
    await openSheet('Supermercado')
    await page.fill('#sheet-amount', '5')
    await page.click('.sheet-foot button')
    await visible('#split-problem', 'não vale mais')
    await visible('#split-row > button', 'Não cabe mais')
    await page.click('#restore-amount')
    await page.locator('#split-problem').waitFor({ state: 'detached' })
    await visible('#split-row > button', 'Lazer')
    await openRow('#split-row')
    await page.click('#split-choice button[name=undo]')
    await visible('#split-row > button', 'Não')
    await openRow('#split-row')
    expect((await part.inputValue()) === '', 'o valor desfeito continuou no campo')
    await page.keyboard.press('Escape')
    await closeSheet()
    expect(JSON.stringify(await totals()) === JSON.stringify(before), 'desfazer não voltou ao que era')
    const saved = (await events()).filter(({ type }) => type === 'TransactionSplit')
    expect(saved.length === 2 && !saved.at(-1).parts.length, JSON.stringify(saved))
  })
  await check(
    'o Início mostra os mesmos números do Orçamento, e os gastos por dia e por tag somam o total',
    async () => {
      const read = () =>
        page.evaluate(() => {
          const cents = (text) => Number(text.replace(/[^\d,]/g, '').replace(',', ''))
          const sum = (selector, read) =>
            [...document.querySelectorAll(selector)].reduce((s, e) => s + cents(read(e)), 0)
          return {
            month: ['income', 'spent', 'saved', 'left'].map((id) => document.getElementById(id).textContent).join(' '),
            states: [...document.querySelectorAll('.budget')].map((e) => e.id + e.dataset.state).join(),
            spent: cents(document.getElementById('spent').textContent),
            shortfall: cents(document.getElementById('carry')?.textContent.match(/(.*) de falta/)?.[1] ?? '0'),
            byDay: sum('#spent-by-day a', (e) => e.getAttribute('aria-label').split(': ')[1]),
            byTag: sum('.spent-tag', (e) => e.lastElementChild.textContent),
            income: cents(document.getElementById('income').textContent),
            surplus: cents(document.getElementById('carry')?.textContent.match(/(.*) de sobra/)?.[1] ?? '0'),
            incomeByTag: sum('.income-tag', (e) => e.lastElementChild.textContent),
          }
        })
      await budgetText()
      const budget = await read()
      await page.goto(BASE + '/')
      const home = await read()
      expect(home.month === budget.month && home.states === budget.states, JSON.stringify([home, budget]))
      // A falta do mês anterior soma no que se gastou, mas não é gasto de nenhum dia nem de nenhuma tag.
      const spentInMonth = home.spent - home.shortfall
      expect(home.byDay === spentInMonth && home.byTag === spentInMonth && spentInMonth > 0, JSON.stringify(home))
      expect(home.incomeByTag === home.income - home.surplus && home.incomeByTag > 0, JSON.stringify(home))
      if (screenshots) await page.screenshot({ path: join(screenshots, 'home.png'), fullPage: true })
      await page.click('[popovertarget=tag-spent-note]')
      await visible('#tag-spent-note', 'Metas e Liberdade Financeira')
      if (screenshots) await page.screenshot({ path: join(screenshots, 'tag-note.png') })
      await page.click('#tag-spent-note button')
      await page.click('#by-tag label:has-text("Receitas")')
      await visible('#tag-income-total', 'R$')
      expect(!(await page.isVisible('#tag-spent')) && !(await page.isVisible('#untagged')), 'mostrou os dois lados')
      if (screenshots) {
        await page.setViewportSize({ width: 1280, height: 860 })
        await page.screenshot({ path: join(screenshots, 'home-wide.png'), fullPage: true })
        await page.setViewportSize({ width: 390, height: 844 })
      }
      // As entradas sem tag abrem na lista, que de costume só chama de "sem tag" o que saiu.
      const [incomeRow] = await page.locator('.income-tag').all()
      const total = (await incomeRow.innerText()).split('\n').at(-1)
      await incomeRow.click()
      await visible('#list-summary', total)
      await page.goto(BASE + '/')
      await page.locator('.spent-tag', { hasText: 'Alimentação' }).click()
      await visible('.transaction', 'Supermercado')
      await page.goto(BASE + '/')
      const day = page.locator('#spent-by-day a').last()
      const spent = (await day.getAttribute('aria-label')).split(': ')[1]
      await day.click()
      await page.locator('#active-filters').waitFor()
      await visible('#list-summary', spent)
      expect((await page.locator('[role=table] h3').count()) === 1, 'mostrou mais de um dia')
    },
  )
  await check('a sobra do mês anterior entra no resultado e na base dos orçamentos', async () => {
    const cents = async (id) => Number((await page.innerText(id)).replace(/[^\d]/g, ''))
    for (const path of ['/', '/budget']) {
      await page.goto(BASE + path)
      await visible('#carry', ' de ')
      const own = (await cents('#income')) - (await cents('#spent')) - (await cents('#saved'))
      expect((await cents('#left')) === Math.abs(own), 'o resultado não bate com o que entrou e saiu')
    }
    const income = await cents('#income')
    expect((await cents('#budget-base')) === income, 'os orçamentos não dividem o que entrou com a sobra')
    await page.click('#adjust-budget')
    expect((await cents('#plan-income')) === income, 'o ajuste mostra outra base')
  })
  await check('o menu leva o mês que está na tela, até por telas sem mês', async () => {
    const menu = (name) => page.click(`nav a:has-text("${name}"):visible`)
    const before = daysAgo(40).slice(0, 7)
    await page.goto(BASE + '/budget?month=' + before)
    const shown = await page.innerText('#month')
    for (const [name, heading] of [
      ['Transações', 'Transações'],
      ['Contas', 'Contas'],
      ['Início', 'Início'],
      ['Orçamento', 'Orçamento'],
    ]) {
      await menu(name)
      await visible('h1', heading)
      if (name !== 'Contas') expect((await page.innerText('#month')) === shown, name + ' trocou de mês')
    }
    await page.goto(BASE + '/budget')
    const current = await page.innerText('#month')
    expect(current !== shown, 'sem mês no endereço, não voltou ao atual')
    await menu('Transações')
    await visible('h1', 'Transações')
    expect((await page.innerText('#month')) === current, 'o menu guardou um mês que saiu da tela')
  })
  await check('a sobra parte do saldo das contas no mês escolhido nos Ajustes', async () => {
    const choice = page.locator('#carry-start select')
    await page.goto(BASE + '/settings')
    const [current] = await choice.locator('option').evaluateAll((options) => options.map(({ value }) => value))
    const first = await choice.inputValue()
    expect(first < current, 'não começou no primeiro mês do histórico')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'carry-start.png'), fullPage: true })
    const choose = async (month) => {
      await page.goto(BASE + '/settings')
      await choice.selectOption(month)
      await visible('#toast', 'Começo da sobra salvo.')
      await page.reload()
      expect((await choice.inputValue()) === month, 'não guardou o mês')
      await page.goto(BASE + '/')
      await page.locator('#left').waitFor()
    }
    await choose(current)
    await visible('#carry', 'no começo')
    await choose(first)
    await page.locator('#carry').waitFor()
  })
  await check('o mês a mês mostra os valores pelo teclado e guarda a escolha depois de sincronizar', async () => {
    await page.goto(BASE + '/')
    const name = await page.locator('.month-details:visible h3').textContent()
    const previous = page.locator('.history-month:visible').nth(-2)
    await page.locator('.history-month:visible').last().focus()
    await page.keyboard.press('Shift+Tab')
    expect((await page.locator('.month-details:visible').count()) === 1, 'mostrou mais de um mês')
    const shown = await page.locator('.month-details:visible h3').textContent()
    expect(shown !== name && (await previous.getAttribute('aria-label')).startsWith(shown), shown)
    bank.transactions.push(transaction('h1', 'checking', 0, -1.23, 'DEBIT', 'Balas'))
    await sync()
    await visible('#recent', 'Balas')
    await previous.focus()
    await previous.click()
    expect((await page.locator('.month-details:visible h3').textContent()) === shown, 'perdeu a escolha')
    bank.transactions = bank.transactions.filter(({ id }) => id !== 'h1')
    await sync()
  })
  await check('a parcela futura fica fora das últimas transações e continua no mês dela', async () => {
    const future = transaction('p2', 'card', -40, 77.7, 'DEBIT', 'Geladeira 2/10')
    bank.transactions.push(future)
    await page.goto(BASE + '/')
    await sync()
    await visible('#recent', 'Supermercado')
    expect(!(await page.textContent('#recent')).includes('Geladeira'), 'mostrou a parcela que ainda não chegou')
    await page.goto(BASE + '/transactions?month=' + future.date.slice(0, 7))
    await visible('.transaction', 'Geladeira 2/10')
    bank.transactions = bank.transactions.filter(({ id }) => id !== 'p2')
    await page.goto(BASE + '/')
    await sync()
  })
  await check('o dono marca um gasto como recorrente antes de o app o sugerir', async () => {
    await page.goto(BASE + '/transactions')
    await page.click('nav[aria-label="Abas de Transações"] >> text=Recorrentes')
    await visible('#no-recurring', 'Nenhum gasto recorrente ainda')
    await page.goto(BASE + '/transactions?month=' + daysAgo(41).slice(0, 7))
    await openSheet('Assinatura de streaming')
    await openMore()
    await page.check('#recurring-choice input[type=checkbox]')
    await visible('#toast', 'Entrou nos recorrentes')
    expect(await page.isChecked('#recurring-choice input[type=checkbox]'), 'a folha não mostra a escolha')
    await page.goto(BASE + '/transactions/recurring')
    await visible('.recurring', 'Assinatura de streaming')
    await page.goto(BASE + '/transactions')
    await openSheet('Salário')
    expect(!(await page.locator('#recurring-choice').count()), 'ofereceu marcar uma entrada')
  })
  await check('o dono troca o nome e o mês de uma transação, e o banco não desfaz', async () => {
    const rename = async (name) => {
      expect(await page.isDisabled('#details-choice button'), 'deixaria guardar sem mudança')
      await page.fill('#sheet [name=transactionName]', name)
      await page.click('#details-choice button')
      await visible('#sheet-title', name)
    }
    const total = async () => (await page.innerText('#spent')).replace(/[^\d,]/g, '')
    const itsMonth = daysAgo(1).slice(0, 7)
    const nextOf = (month) =>
      new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 1)).toISOString().slice(0, 7)
    await page.goto(BASE + '/?month=' + itsMonth)
    const before = await total()

    await page.goto(BASE + '/transactions?outside=show&month=' + itsMonth)
    await openSheet('Farmácia Central')
    if (screenshots) await page.waitForTimeout(300)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'edit.png') })
    await page.fill('#sheet [name=transactionName]', 'Pela metade')
    await pickTag('Lazer')
    await visible('#tag-row > button', 'Lazer')
    const typed = await page.inputValue('#sheet [name=transactionName]')
    expect(typed === 'Pela metade', 'dar a tag apagou o nome digitado: ' + typed)
    await page.fill('#sheet [name=transactionName]', 'Farmácia Central')
    await pickTag('Saúde')
    await visible('#tag-row > button', 'Saúde')
    await rename('Remédio da Ana')
    await visible('#bank-description', 'Farmácia Central')
    await visible('.transaction', 'Remédio da Ana')
    await chooseMonth(nextOf(itsMonth))
    await rowOf('Remédio da Ana').locator('.moved', { hasText: 'Conta em' }).waitFor()
    await closeSheet()
    if (screenshots) await page.screenshot({ path: join(screenshots, 'moved.png') })

    bank.transactions.find((t) => t.id === 'c2').description = 'Farmácia Central Ltda'
    await sync()
    await page.goto(BASE + '/?month=' + itsMonth)
    expect((await total()) !== before, 'o mês do dia continuou contando')
    await page.goto(BASE + '/transactions?month=' + nextOf(itsMonth))
    await visible('.transaction', 'Remédio da Ana')
    expect(!(await rowOf('Remédio da Ana').locator('.moved').count()), 'não contou no mês escolhido')
    await page.goto(BASE + '/transactions?outside=show&q=central&month=' + itsMonth)
    await visible('.transaction', 'Remédio da Ana')

    bank.transactions.find((t) => t.id === 'c2').description = 'Farmácia Central'
    await sync()
    await page.goto(BASE + '/transactions?outside=show&month=' + itsMonth)
    await openSheet('Remédio da Ana')
    await chooseMonth('')
    await page.locator('.moved').waitFor({ state: 'detached' })
    await page.click('#restore-name')
    await visible('#sheet-title', 'Farmácia Central')
    await closeSheet()
    await page.goto(BASE + '/?month=' + itsMonth)
    expect((await total()) === before, 'desfazer não voltou ao que era')

    // Fica com o nome novo, para o teste do outro aparelho.
    await page.goto(BASE + '/transactions?month=' + daysAgo(40).slice(0, 7))
    await openSheet('Internet')
    await rename('Internet de casa')
  })
  await check('o dono diz quanto da transação conta no mês e anota por quê', async () => {
    const month = daysAgo(1).slice(0, 7)
    const spent = async () => {
      await page.goto(BASE + '/transactions?month=' + month + '&q=farmacia')
      return page.innerText('#list-summary')
    }
    const save = async (amount, note) => {
      await openSheet('Farmácia Central')
      await page.fill('#sheet [name=countedAmount]', amount)
      await page.fill('#sheet [name=note]', note)
      await page.click('#details-choice button')
    }
    expect((await spent()).includes('48,00'), 'não partiu do valor todo')
    await openSheet('Farmácia Central')
    expect(await page.isDisabled('#details-choice button'), 'deixaria guardar sem mudança')
    expect((await page.inputValue('#sheet-amount')) === '48.00', 'não partiu do valor do banco')
    expect(await page.isHidden('#real-amount'), 'repetiu o mesmo valor embaixo')
    expect(await page.isHidden('#restore-amount'), 'ofereceu desfazer o que não mudou')
    expect(await page.isHidden('#restore-name'), 'ofereceu desfazer o nome que não mudou')
    await page.fill('#sheet [name=countedAmount]', '20')
    await visible('#real-amount', 'de R$ 48,00')
    expect(await page.isVisible('#restore-amount'), 'não ofereceu voltar ao valor do banco')
    await page.fill('#sheet [name=countedAmount]', '48.01')
    expect(await page.isDisabled('#details-choice button'), 'deixaria contar mais do que o valor')
    await closeSheet()
    await save('20.5', 'Recebi o resto em <b>dinheiro</b>')
    const row = page.locator('.transaction', { has: page.locator('.bank-amount') })
    await visible('.bank-amount', '48,00')
    expect((await row.innerText()).includes('20,50'), 'a lista não mostrou o valor que conta')
    await visible('#real-amount', 'de R$ 48,00')
    if (screenshots) await page.locator('#sheet').evaluate((el) => el.scrollTo(0, 0))
    if (screenshots) await page.screenshot({ path: join(screenshots, 'details.png') })
    await closeSheet()
    expect((await spent()).includes('20,50'), 'a soma não usou só a parte')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'counted-part.png') })
    await sync()
    await page.goto(BASE + '/transactions?month=' + month + '&q=dinheiro')
    await openSheet('Farmácia Central')
    expect((await page.inputValue('#sheet [name=note]')).includes('<b>'), 'perdeu a descrição')
    await closeSheet()
    await save('', '')
    await page.locator('.bank-amount').waitFor({ state: 'detached' })
    // O botão de voltar guarda sozinho. A lista de antes era a busca pela descrição, que acabou de sair.
    await spent()
    await openSheet('Farmácia Central')
    await page.fill('#sheet [name=countedAmount]', '20.5')
    await page.click('#details-choice button')
    await visible('.bank-amount', '48,00')
    await page.click('#restore-amount')
    await page.locator('.bank-amount').waitFor({ state: 'detached' })
    expect((await page.inputValue('#sheet-amount')) === '48.00', await page.inputValue('#sheet-amount'))
    expect(await page.isHidden('#restore-amount'), 'o botão continuou depois de voltar')
    await closeSheet()
    expect((await spent()).includes('48,00'), 'em branco não voltou ao valor todo')
  })
  const checkingName = bank.accounts.find(({ id }) => id === 'checking').name
  const pickField = async (id, name) => {
    await openRow(id)
    await page.locator(id + '-picker button[aria-pressed]', { hasText: name }).click()
    await visible(id + ' > button', name)
  }
  /** Preenche a ficha de criar ou de corrigir, guarda e espera ela se fechar. */
  const saveManual = async ({ flow, account, tag, ...texts }) => {
    if (flow) await page.locator('#sheet label', { hasText: flow }).click()
    if (account) await pickField('#account-row', account)
    if (tag) await pickField('#tag-row', tag)
    for (const [name, text] of Object.entries(texts)) await page.fill(`#sheet [name=${name}]`, text)
    await page.click('#manual-form button')
    await page.locator('#sheet').waitFor({ state: 'hidden' })
  }
  const createManual = async (values) => {
    await page.goto(BASE + '/transactions?month=' + values.day.slice(0, 7))
    await page.click('#new-transaction')
    await visible('#sheet-title', 'Nova transação')
    await saveManual(values)
    await visible('.transaction', values.description)
  }
  const deleteManual = async (description) => {
    await openSheet(description)
    await page.click('#delete-transaction summary')
    await page.click('text=Apagar de vez')
    await rowOf(description).waitFor({ state: 'detached' })
  }
  await check('o dono cria, corrige e apaga uma transação, e o banco não a tira', async () => {
    const day = daysAgo(1).slice(0, 10)
    const otherDay = daysAgo(40).slice(0, 10)
    const listOf = (date) => BASE + '/transactions?month=' + date.slice(0, 7)
    const totals = async (date = day) => {
      await page.goto(BASE + '/?month=' + date.slice(0, 7))
      const cents = async (id) => Number((await page.innerText(id)).replace(/[^\d]/g, ''))
      const note = (await page.locator('#carry').count()) ? await page.innerText('#carry') : ''
      const carry = note && (await cents('#carry')) * (note.includes('falta') ? -1 : 1)
      // Só do próprio mês: a sobra e a falta do anterior são conferidas à parte.
      return {
        income: (await cents('#income')) - Math.max(0, carry),
        spent: (await cents('#spent')) - Math.max(0, -carry),
        carry,
      }
    }
    const expectTotals = async (wanted, message, date) => {
      const found = await totals(date)
      expect(found.income === wanted.income && found.spent === wanted.spent, message + ': ' + JSON.stringify(found))
      return found
    }
    const before = await totals()
    const otherBefore = await totals(otherDay)

    await page.goto(listOf(day))
    await page.click('#new-transaction')
    await visible('#sheet-title', 'Nova transação')
    expect(await page.isDisabled('#manual-form button'), 'deixaria criar vazia')
    if (screenshots) await page.waitForTimeout(300)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'new-transaction.png') })
    await saveManual({ tag: 'Lazer', account: 'Cartão Black', amount: '10.01', day, description: 'Feira livre' })
    await visible('.transaction', 'Feira livre')
    await visible('.transaction', 'à mão')
    expect((await shownTag('Feira livre')) === 'Lazer', await shownTag('Feira livre'))
    await expectTotals({ ...before, spent: before.spent + 1001 }, 'a criada não entrou na soma')

    await page.goto(listOf(day))
    await openSheet('Feira livre')
    expect(await page.isDisabled('#manual-form button'), 'deixaria guardar sem mudança')
    await saveManual({ amount: '12.34', account: checkingName, note: 'Paguei a parte da Ana' })
    await sync()
    await expectTotals({ ...before, spent: before.spent + 1234 }, 'o banco desfez a correção do valor')
    await page.goto(listOf(day))
    await visible('.transaction:has-text("Feira livre")', checkingName)
    await openSheet('Feira livre')
    expect((await page.inputValue('#sheet [name=note]')) === 'Paguei a parte da Ana', 'perdeu a descrição')
    await closeSheet()

    await openSheet('Feira livre')
    await saveManual({ day: otherDay })
    await rowOf('Feira livre').waitFor({ state: 'detached' })
    const moved = await expectTotals(before, 'o mês antigo continuou contando')
    if (before.carry) expect(moved.carry === before.carry - 1234, 'o gasto de um mês anterior não mudou a sobra')
    await expectTotals({ ...otherBefore, spent: otherBefore.spent + 1234 }, 'o mês novo não contou', otherDay)

    await page.goto(listOf(otherDay))
    await openSheet('Feira livre')
    await saveManual({ flow: 'Entrou', day })
    await expectTotals({ ...before, income: before.income + 1234 }, 'a entrada não somou no que entrou')

    await page.goto(listOf(day))
    await deleteManual('Feira livre')
    await expectTotals(before, 'apagar não voltou ao que era')
  })
  await check('criar com o comando repetido grava uma vez só, e o que não serve é recusado', async () => {
    const before = (await events()).length
    const send = (extra) =>
      page.evaluate(
        async ([extra, day]) => {
          const accountId = (await (await fetch('/export')).json()).events.find(
            (e) => e.type === 'AccountImported',
          ).accountId
          const fields = {
            commandId: 'comando-repetido',
            accountId,
            flow: 'out',
            amount: '5',
            day,
            description: 'Bala',
            ...extra,
          }
          return (await fetch('/transactions/manual', { method: 'POST', body: new URLSearchParams(fields) })).text()
        },
        [extra, daysAgo(1).slice(0, 10)],
      )
    for (const wrong of [
      { amount: '0' },
      { amount: '-5' },
      { amount: 'x' },
      { day: '2026-02-30' },
      { description: ' ' },
    ])
      expect((await send(wrong)).includes('Preencha'), 'aceitou ' + JSON.stringify(wrong))
    expect((await send({ accountId: 'outra' })).includes('Nada foi guardado'), 'aceitou uma conta que não existe')
    expect((await events()).length === before, 'gravou o que recusou')
    await send({})
    await send({})
    expect((await events()).length === before + 1, 'a repetição criou outra')
    await page.goto(BASE + '/transactions?month=' + daysAgo(1).slice(0, 7))
    await deleteManual('Bala')
  })
  await check('o app avisa que a do banco parece repetida, e o dono junta ou mantém as duas', async () => {
    const day = daysAgo(1).slice(0, 10)
    const list = BASE + '/transactions?month=' + day.slice(0, 7)
    const icecream = { amount: '33.33', day, account: checkingName }
    await createManual({ ...icecream, description: 'Sorvete' })
    bank.transactions.push(transaction('t30', 'checking', 1, -33.33, 'DEBIT', 'PG SORVETERIA'))
    await sync()
    await page.goto(list)
    await visible('#repeated', '1 parece repetida')
    expect((await page.locator('.twin').count()) === 2, 'esperava o aviso nas duas')
    await openSheet('Sorvete')
    await visible('#twin', 'PG SORVETERIA')
    if (screenshots) await page.waitForTimeout(300)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'twin.png') })
    await page.click('text=Juntar as duas')
    await page.locator('#repeated').waitFor({ state: 'detached' })
    expect((await page.locator('.transaction', { hasText: 'Sorvete' }).count()) === 1, 'sobrou mais de uma')
    await openSheet('Sorvete')
    await visible('#bank-description', 'PG SORVETERIA')

    await createManual({ ...icecream, description: 'Outro sorvete' })
    expect((await page.locator('.twin').count()) === 0, 'a que já foi juntada não serve de par')
    bank.transactions.push(transaction('t31', 'checking', 1, -33.33, 'DEBIT', 'PG SORVETERIA 2'))
    await sync()
    await page.goto(list)
    await page.click('#repeated button')
    await page.click('text=São diferentes')
    await page.locator('#repeated').waitFor({ state: 'detached' })
    await visible('.transaction', 'PG SORVETERIA 2')
    await deleteManual('Outro sorvete')
    bank.transactions = bank.transactions.filter(({ id }) => id !== 't30' && id !== 't31')
    await sync()

    // Fica uma, para o teste do outro aparelho.
    await createManual({ amount: '7', day: daysAgo(40).slice(0, 10), description: 'Pão de queijo', tag: 'Alimentação' })
  })
  await check('a que o banco manda de novo com outro ID continua com a tag, e na dúvida o dono escolhe', async () => {
    const list = BASE + '/transactions?month=' + daysAgo(1).slice(0, 7)
    const replace = async (from, to) => {
      bank.transactions = bank.transactions.filter(({ id }) => id !== from)
      if (to) bank.transactions.push(to)
      await sync()
      await page.goto(list)
    }
    // Testes anteriores tiraram do banco transações com escolhas.
    await page.goto(list)
    for (let left = await page.locator('#lost').count(); left; left = await page.locator('#lost').count()) {
      const before = await page.textContent('#lost')
      await page.click('#lost button')
      await page.locator('.lost').first().getByText('Ela não voltou').click()
      await page.waitForFunction((text) => document.querySelector('#lost')?.textContent !== text, before)
    }
    await replace('', transaction('t60', 'checking', 1, -41.17, 'DEBIT', 'Livro usado'))
    await chooseTag('Livro usado', 'Lazer')
    await replace('t60', transaction('t61', 'checking', 1, -41.17, 'DEBIT', 'Livro usado'))
    await waitTag('Livro usado', 'Lazer')
    expect((await page.locator('.transaction', { hasText: 'Livro usado' }).count()) === 1, 'apareceu duas vezes')
    expect((await page.locator('#lost').count()) === 0, 'perguntou sem precisar')

    // O nome mudou junto: pode ser outra compra.
    await replace('t61', transaction('t62', 'checking', 1, -41.17, 'DEBIT', 'SEBO CENTRAL'))
    await visible('#lost', '1 transação sumiu')
    await page.click('#lost button')
    await visible('.lost', 'Tag: Lazer')
    await visible('.candidate', 'SEBO CENTRAL')
    if (screenshots) await page.waitForTimeout(300)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'lost.png') })
    if (screenshots) await page.setViewportSize({ width: 1280, height: 860 })
    if (screenshots) await page.screenshot({ path: join(screenshots, 'desktop-lost.png') })
    if (screenshots) await page.setViewportSize({ width: 390, height: 844 })
    await page.click('.candidate')
    await page.locator('#lost').waitFor({ state: 'detached' })
    await waitTag('SEBO CENTRAL', 'Lazer')

    await replace('t62')
    await page.click('#lost button')
    await visible('.lost', 'Ainda não chegou nenhuma parecida')
    await page.click('text=Ela não voltou')
    await page.locator('#lost').waitFor({ state: 'detached' })
    await page.reload()
    await visible('#transactions', '')
    expect((await page.locator('#lost').count()) === 0, 'perguntou de novo')
  })
  await check('o mês sem transações diz o que fazer, e as setas trocam o mês', async () => {
    await page.goto(BASE + '/')
    await page.click('[aria-label="Mês anterior"]')
    await visible('#month', '')
    expect(new URL(page.url()).searchParams.get('month') === lastMonth, page.url())
    await page.goto(BASE + '/?month=2001-01')
    await visible('#empty-month', 'Nenhuma transação em janeiro de 2001')
    expect((await page.locator('#income, #spent-by-day, #budgets').count()) === 0, 'mostrou somas zeradas')
    await visible('.total', '4.321,09')
  })
  await check('o seletor mostra os meses, marca o escolhido e o atual, e leva a qualquer um', async () => {
    const thisMonth = today.toISOString().slice(0, 7)
    const list = page.locator('#month-list')
    for (const path of ['/', '/transactions', '/budget', '/budget/plan']) {
      await page.goto(BASE + path)
      await page.click('#month button')
      await list.waitFor()
      const [chosen, now] = await Promise.all(
        ['[aria-current=true]', '[data-now]'].map((mark) => list.locator(mark).getAttribute('href')),
      )
      expect(chosen === now && now.endsWith('month=' + thisMonth), path + ': ' + chosen + ' e ' + now)
      expect(!(await page.locator('#current-month').count()), path + ' oferece ir para onde já está')
      await list.locator(`a[href$="month=${lastMonth}"]`).click()
      await page.waitForURL((url) => url.searchParams.get('month') === lastMonth)
      await page.click('#month button')
      expect((await list.locator('[aria-current=true]').getAttribute('href')).endsWith(lastMonth), path)
      await page.click('#current-month')
      await page.waitForURL((url) => url.searchParams.get('month') === thisMonth)
    }
    // Uma mudança que chega pela conexão ao vivo não fecha a lista.
    await page.goto(BASE + '/transactions?q=farmacia')
    await page.click('#month button')
    await list.waitFor()
    if (screenshots) await page.waitForTimeout(300)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'month-list.png') })
    const pharmacy = bank.transactions.find((t) => t.id === 'c2')
    const { description } = pharmacy
    pharmacy.description = 'Farmácia Trocada'
    await page.evaluate(() => fetch('/sync', { method: 'POST' }).then((r) => r.text()))
    await page.locator('.transaction', { hasText: 'Farmácia Trocada' }).waitFor({ state: 'attached' })
    pharmacy.description = description
    expect(await list.isVisible(), 'a lista se fechou sozinha')
    expect(
      (await list.locator(`a[href*="${lastMonth}"]`).getAttribute('href')).includes('q=farmacia'),
      'perdeu o filtro',
    )
    await page.keyboard.press('Escape')
    await list.waitFor({ state: 'hidden' })
    await page.setViewportSize({ width: 1280, height: 860 })
    await page.click('#month button')
    await list.waitFor()
    if (screenshots) await page.waitForTimeout(300)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'month-list-wide.png') })
    const [button, box] = [await page.locator('#month button').boundingBox(), await list.boundingBox()]
    expect(box.y >= button.y + button.height && box.y < button.y + button.height + 40, 'longe do botão')
    expect(box.x >= 0 && box.x + box.width <= 1280, 'saiu da tela')
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 390, height: 844 })
    await sync()
  })
  await check('a ficha diz quem pagou ou recebeu, e nenhum documento é guardado', async () => {
    await page.goto(BASE + '/transactions')
    await openSheet('Salário')
    await visible('#bank-data', 'Quem pagou')
    await visible('#bank-data', 'Firma Inventada')
    await visible('#bank-data', 'TED')
    if (screenshots) await page.waitForTimeout(300)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'operation.png') })
    await closeSheet()
    await openSheet('<img src=x')
    await visible('#bank-data', 'Quem recebeu')
    await visible('#bank-data', '<b>Loja</b>')
    await visible('#bank-data', 'Pix')
    await closeSheet()
    const told = (await events()).filter(({ type }) => type === 'TransactionOperationRecorded')
    const ids = told.map(({ transactionId }) => transactionId)
    expect(told.length === new Set(ids).size, 'gravou de novo o que já sabia')
    const saved = JSON.stringify(told)
    expect(
      !/\d{2}\.?\d{3}\.?\d{3}/.test(saved.replaceAll(/"(id|device|transactionId|accountId)":"[^"]*"/g, '')),
      'guardou um documento',
    )
    expect(!saved.includes('Dona do App'), 'guardou o nome do dono')
  })
  await check('a ficha cabe no celular, e o botão de guardar fica à vista', async () => {
    await page.goto(BASE + '/transactions')
    await openSheet('Supermercado')
    await page.waitForTimeout(300)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'sheet.png') })
    expect(await page.isHidden('#count-row'), 'as outras opções já vêm abertas')
    const [note, more] = await Promise.all(
      ['#sheet [name=note]', '#more-options'].map((selector) => page.locator(selector).boundingBox()),
    )
    expect(note.y + note.height <= more.y, 'a descrição não vem antes de "Mais opções"')
    await visible('#bank-data', 'Supermercado')
    expect(
      !(await page.locator('#bank-data').locator('input, select, button').count()),
      'ofereceu mudar o que é do banco',
    )
    // O cartão manda "pagamento" para toda compra: não diz nada.
    expect(!(await page.textContent('#bank-data')).includes('Tipo de operação'), 'mostrou um tipo que não veio')
    const save = await page.locator('#details-choice button').boundingBox()
    expect(save.y + save.height <= 844, 'o botão de guardar saiu da tela')
    await openMore()
    const extra = await page.locator('#sheet').evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(extra <= 0, 'a ficha sobra ' + extra + ' px')
    if (screenshots) await page.locator('#sheet').evaluate((el) => el.scrollTo(0, el.scrollHeight))
    if (screenshots) await page.screenshot({ path: join(screenshots, 'sheet-more.png') })
    for (const id of ['#tag-row', '#budget-row', '#month-row', '#count-row', '#similar-row']) {
      await openRow(id)
      if (screenshots) await page.waitForTimeout(300)
      if (screenshots) await page.screenshot({ path: join(screenshots, 'picker-' + id.slice(1) + '.png') })
      const picker = page.locator(id + '-picker')
      expect(await picker.evaluate((el) => el.scrollWidth <= el.clientWidth), id + ': sobra para o lado')
      expect((await picker.locator('[aria-pressed=true], [aria-current=true]').count()) === 1, id + ': sem a escolhida')
      // Fora do seletor, o toque fecha só ele. O Esc também.
      if (id === '#tag-row') await page.mouse.click(195, 20)
      else if (id === '#budget-row') await page.keyboard.press('Escape')
      else await picker.locator('button:has-text("Fechar")').click()
      await picker.waitFor({ state: 'hidden' })
      expect(await page.isVisible('#sheet-title'), id + ': a ficha se fechou junto')
    }
    await closeSheet()
  })
  const citable = (name) => page.locator('#citable [role=option]', { hasText: name })
  const closedPicker = () => page.locator('#cite-picker').waitFor({ state: 'hidden' })
  const savedNote = async () => {
    await page.click('#details-choice button')
    await page.waitForFunction(() => document.querySelector('#details-choice button').disabled)
  }
  await check('no celular, # abre o seletor, e a citada aparece no texto pelo nome', async () => {
    await page.goto(BASE + '/transactions')
    await openSheet('Supermercado')
    await page.click('#sheet-note')
    await page.keyboard.type('Pago com #')
    await page.waitForFunction(() => document.activeElement?.id === 'cite-search')
    await page.locator('#citable [role=option]').first().waitFor()
    await page.keyboard.type('nada disso')
    await visible('#citable', 'Nenhuma transação com esse nome ou valor')
    await page.fill('#cite-search', '<img')
    await citable('<img src=x').waitFor()
    expect((await page.locator('#citable img').count()) === 0, 'o nome virou HTML')
    // O valor também acha, com ou sem o ponto do milhar.
    await page.fill('#cite-search', '5.200,00')
    await citable('Salário').waitFor()
    await page.fill('#cite-search', 'salario')
    await citable('Salário').waitFor()
    if (screenshots) await page.waitForTimeout(300)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'cite-phone.png') })
    await citable('Salário').click()
    await closedPicker()
    expect((await page.inputValue('#sheet-note')) === 'Pago com #Salário', await page.inputValue('#sheet-note'))
    await page.keyboard.type(', deste mês')
    await page.waitForTimeout(400)
    expect(await page.isHidden('#cite-picker'), 'o resto da frase virou outra busca')
    await savedNote()
    await visible('#note-read', 'Pago com Salário, deste mês')
    expect(await page.isHidden('#sheet-note'), 'mostrou o campo no lugar da frase')
    if (screenshots) await page.locator('#note-read').scrollIntoViewIfNeeded()
    if (screenshots) await page.screenshot({ path: join(screenshots, 'note-read.png') })
    const stored = (await events()).flatMap(({ note }) => note ?? [])
    expect(
      stored.some((note) => /^Pago com #[0-9a-z]{7}, deste mês$/.test(note)),
      'não guardou o código',
    )
  })
  await check('a citada leva à outra ficha, que mostra a frase inteira e volta', async () => {
    await page.click('#note-read .cited')
    await visible('#sheet-title', 'Salário')
    await visible('#citing', 'Supermercado')
    await visible('#citing', '“Pago com Salário, deste mês”')
    if (screenshots) await page.locator('#citing').scrollIntoViewIfNeeded()
    if (screenshots) await page.screenshot({ path: join(screenshots, 'citing.png') })
    await page.click('#citing button')
    await visible('#sheet-title', 'Supermercado')
    await closeSheet()
    // Renomeada, a frase acompanha.
    const rename = async (from, to) => {
      await openSheet(from)
      await page.fill('#sheet-name', to)
      await savedNote()
      await closeSheet()
    }
    await rename('Salário', 'Pagamento da firma')
    await openSheet('Supermercado')
    await visible('#note-read', 'Pago com Pagamento da firma, deste mês')
    await closeSheet()
    await openSheet('Pagamento da firma')
    await page.click('#restore-name')
    await page.waitForFunction(() => document.querySelector('#restore-name').hidden)
    await closeSheet()
  })
  await check('as ligadas se veem juntas, de qualquer mês, pelo sinal na lista ou pela ficha', async () => {
    const lastMonth = BASE + '/transactions?month=' + daysAgo(40).slice(0, 7)
    const row = (name) => page.locator('.transaction', { hasText: name }).first()
    const group = page.locator('#linked-group button')
    const citeSalary = async (name) => {
      await openSheet(name)
      await page.fill('#sheet-note', '')
      await page.click('#sheet-note')
      await page.keyboard.type('Saiu do #')
      await page.waitForFunction(() => document.activeElement?.id === 'cite-search')
      await page.fill('#cite-search', 'salario')
      await citable('Salário').click()
      await closedPicker()
      await savedNote()
    }
    const totals = async () => {
      await page.goto(BASE + '/')
      return Promise.all(['#income', '#spent'].map((id) => page.innerText(id)))
    }
    const before = await totals()
    await page.goto(BASE + '/transactions')
    expect((await row('Farmácia').locator('.linked').count()) === 0, 'a que não tem ligação ganhou o sinal')
    await citeSalary('Farmácia')
    await visible('#linked-row', 'Ver as 3 ligadas')
    await closeSheet()
    await page.goto(lastMonth)
    await citeSalary('Internet')
    await closeSheet()
    // O sinal conta o grupo inteiro em todas, também na que só é ligada por meio da outra.
    await visible('.transaction .linked', '4 ligadas')
    await page.goto(BASE + '/transactions')
    for (const name of ['Supermercado', 'Farmácia', 'Salário'])
      await row(name).locator('.linked', { hasText: '4 ligadas' }).waitFor()
    if (screenshots) await page.screenshot({ path: join(screenshots, 'linked-list.png'), fullPage: true })
    // Embaixo do menu fixo, quem recebe o toque é o menu.
    const isOnTop = await row('Farmácia')
      .locator('.linked')
      .evaluate((sign) => {
        sign.scrollIntoView({ block: 'end' })
        const { left, bottom } = sign.getBoundingClientRect()
        return sign.contains(document.elementFromPoint(left + 10, bottom - 4))
      })
    expect(!isOnTop, 'o sinal ficou por cima do menu')
    await row('Farmácia').locator('.linked').click()
    await visible('#sheet-title', '4 ligadas')
    const names = await group.locator('.font-semibold').allInnerTexts()
    expect(names.length === 4 && names[0].startsWith('Internet'), 'fora da ordem de dia: ' + names)
    expect((await page.locator('#linked-group [aria-current=true]').innerText()).includes('Farmácia'), 'destacou outra')
    // 5.200,00 menos 212,35, 48,00 e 89,90: o valor cheio do banco.
    const total = (await page.innerText('.group-total')).replace(/\s+/g, ' ')
    for (const text of ['5.200,00', '350,25', 'Sobrou', '4.849,75']) expect(total.includes(text), total)
    if (screenshots) await page.waitForTimeout(300)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'linked-group.png') })
    // Vai à ficha de outra e volta ao mesmo grupo.
    await group.filter({ hasText: 'Supermercado' }).click()
    await visible('#sheet-title', 'Supermercado')
    if (screenshots) await page.locator('#linked-row').scrollIntoViewIfNeeded()
    if (screenshots) await page.screenshot({ path: join(screenshots, 'linked-row.png') })
    await page.click('#linked-row')
    await visible('#sheet-title', '4 ligadas')
    expect(
      (await page.locator('#linked-group [aria-current=true]').innerText()).includes('Supermercado'),
      'sem destaque',
    )
    await closeSheet()
    // O resto da linha continua abrindo a ficha.
    await openSheet('Farmácia')
    await page.click('#edit-note')
    await page.fill('#sheet-note', '')
    await savedNote()
    await page.locator('#linked-row').waitFor({ state: 'detached' })
    await closeSheet()
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(BASE + '/transactions')
    await row('Salário').locator('.linked', { hasText: '3 ligadas' }).waitFor()
    expect((await row('Farmácia').locator('.linked').count()) === 0, 'o sinal ficou sem a ligação')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'linked-list-wide.png') })
    await row('Salário').locator('.linked').click()
    await visible('#sheet-title', '3 ligadas')
    if (screenshots) await page.waitForTimeout(300)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'linked-group-wide.png') })
    await closeSheet()
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(lastMonth)
    await openSheet('Internet')
    await page.click('#edit-note')
    await page.fill('#sheet-note', '')
    await savedNote()
    await closeSheet()
    expect((await totals()).join() === before.join(), 'as ligações mudaram as somas do mês')
  })
  await check('no computador, a lista abre junto do campo e se usa só pelo teclado', async () => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(BASE + '/transactions')
    await openSheet('Supermercado')
    await page.click('#note-read p', { position: { x: 5, y: 8 } })
    expect((await page.inputValue('#sheet-note')) === 'Pago com #Salário, deste mês', 'perdeu o texto ao editar')
    await page.keyboard.type(' e #farm')
    await citable('Farmácia Central').waitFor()
    await page.locator('#citable[data-typed=farm]').waitFor()
    expect(await page.evaluate(() => document.activeElement.id === 'sheet-note'), 'tirou o cursor do texto')
    expect(await page.isHidden('#cite-search'), 'mostrou outra caixa de busca')
    const [box, list] = await Promise.all(
      ['#sheet-note', '#cite-picker'].map((selector) => page.locator(selector).boundingBox()),
    )
    const gap = Math.min(Math.abs(list.y - box.y - box.height), Math.abs(box.y - list.y - list.height))
    expect(gap < 12, 'a lista abriu longe do campo: ' + gap)
    expect(list.x >= 0 && list.x + list.width <= 1280 && list.y >= 0 && list.y + list.height <= 800, 'saiu da tela')
    if (screenshots) await page.waitForTimeout(300)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'cite-wide.png') })
    // Esc fecha só a lista, e ela não volta para o mesmo #.
    await page.keyboard.press('Escape')
    await closedPicker()
    expect(await page.isVisible('#sheet-title'), 'o Esc fechou a ficha junto')
    await page.keyboard.type('a')
    await page.waitForTimeout(300)
    expect(await page.isHidden('#cite-picker'), 'a lista voltou depois do Esc')
    for (let i = 0; i < 'farma'.length; i++) await page.keyboard.press('Backspace')
    await page.locator('#citable[data-typed=""]').waitFor()
    const second = await page.locator('#citable [role=option]').nth(1).getAttribute('data-name')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await closedPicker()
    const wanted = 'Pago com #Salário, deste mês e #' + second
    expect((await page.inputValue('#sheet-note')) === wanted, await page.inputValue('#sheet-note'))
    await savedNote()
    await visible('#note-read', second)
    expect((await page.locator('#note-read .cited').count()) === 2, 'esperava duas citadas')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'note-read-wide.png') })
    // O botão começa a busca sem o teclado, e o campo cheio não corta o nome.
    await page.click('#edit-note')
    await page.fill('#sheet-note', 'x'.repeat(296))
    await page.click('#cite')
    await page.locator('#citable [role=option]').first().click()
    await visible('#note-problem', 'Não cabe mais nada')
    await page.fill('#sheet-note', '')
    await savedNote()
    await page.locator('#note-read').waitFor({ state: 'hidden' })
    expect(await page.isVisible('#sheet-note'), 'sem citação, o campo devia estar à vista')
    await closeSheet()
    await page.setViewportSize({ width: 390, height: 844 })
  })
  await check('dá para criar a tag de dentro da ficha, e a transação já fica com ela', async () => {
    await page.goto(BASE + '/transactions')
    const before = await shownTag('Supermercado')
    await openSheet('Supermercado')
    await openRow('#tag-row')
    await page.click('#create-tag')
    await page.fill('#tag-form [name=name]', 'Da ficha')
    await page.selectOption('#tag-form [name=budgetId]', { label: 'Prazeres' })
    await page.click('#tag-form .button')
    await visible('#toast', 'Tag criada')
    await visible('#sheet-title', 'Supermercado')
    await visible('#tag-row > button', 'Da ficha')
    await closeSheet()
    await waitTag('Supermercado', 'Da ficha')
    await chooseTag('Supermercado', before)
  })
  await check('service worker encerrado no meio do comando não grava duas vezes', async () => {
    await page.goto(BASE + '/transactions')
    const before = (await tagEvents()).length
    await openSheet('Supermercado')
    // Segura o banco para o app parar num ponto exato: depois de gravar e antes de responder.
    await page.evaluate(async () => {
      const db = await new Promise((resolve) => {
        indexedDB.open('open-financial').onsuccess = (e) => resolve(e.target.result)
      })
      window.hold = () => {
        const store = db.transaction([...db.objectStoreNames], 'readwrite').objectStore('values')
        let held = true
        const spin = () => {
          if (held) store.get('clock').onsuccess = spin
        }
        spin()
        return () => (held = false)
      }
      window.releaseFirst = window.hold()
    })
    const answered = page.waitForResponse((response) => response.url().endsWith('/transactions/tag'))
    await pickTag('Transporte')
    await page.waitForTimeout(500)
    await page.evaluate(() => {
      window.releaseSecond = window.hold()
      window.releaseFirst()
    })
    await page.waitForTimeout(500)
    const cdp = await context.newCDPSession(page)
    let stopped = false
    cdp.on('ServiceWorker.workerVersionUpdated', ({ versions }) => {
      if (versions.some((version) => version.runningStatus === 'stopped')) stopped = true
    })
    await cdp.send('ServiceWorker.enable')
    stopped = false
    await cdp.send('ServiceWorker.stopAllWorkers')
    await page.waitForTimeout(500)
    expect(stopped, 'o service worker não foi encerrado')
    // O navegador religa o service worker e entrega o mesmo pedido outra vez, sem a página saber.
    await page.evaluate(() => window.releaseSecond())
    await (await answered).finished()
    expect((await tagEvents()).length === before + 1, 'a repetição gravou de novo')
    await page.reload()
    expect((await shownTag('Supermercado')) === 'Transporte', 'a escolha se perdeu')
  })
  await check('voltar ao app depois de um tempo sincroniza de novo', async () => {
    const other = await context.newPage()
    await other.clock.install()
    await other.goto(BASE + '/settings')
    const show = () => other.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await other.evaluate(() => (window.sameDocument = true))
    await show()
    await page.waitForTimeout(300)
    expect(await other.evaluate(() => window.sameDocument), 'recarregou cedo demais')
    await other.clock.fastForward('16:00')
    await show().catch(() => {})
    await page.waitForTimeout(800)
    expect(!(await other.evaluate(() => window.sameDocument)), 'não recarregou')
    await other.close()
  })
  await check('conectar o Drive volta aos Ajustes, sem o acesso no endereço', async () => {
    google.answer = { expires_in: '30' }
    await page.goto(BASE + '/settings')
    await page.click('#connect-drive')
    await visible('#drive-settings', 'pessoa@example.com')
    expect(page.url() === BASE + '/settings', page.url())
    expect(!google.lastLogin.has('prompt'), 'conectar não deveria ser silencioso')
  })
  await check('acesso vencido se renova sem tela, na mesma conta', async () => {
    await page.click('#renew-drive')
    await visible('#drive-settings', 'pessoa@example.com')
    expect(google.lastLogin.get('prompt') === 'none', 'a renovação mostraria uma tela')
    expect(google.lastLogin.get('login_hint') === 'pessoa@example.com', 'a conta não foi indicada')
  })
  await check('renovação recusada pede um toque', async () => {
    google.answer = { error: 'interaction_required' }
    await page.click('#renew-drive')
    await visible('#drive-login-problem', 'confirme a conta')
    expect(page.url() === BASE + '/settings', page.url())
    await visible('#sync-badge summary', 'Drive sem acesso')
    google.answer = {}
    await page.click('#renew-drive')
    await visible('#drive-settings', 'Conectado')
    expect((await page.locator('#renew-drive').count()) === 0, 'o acesso novo já nasceu vencido')
  })
  await check('o histórico vai ao Drive uma vez só, sem segredos', async () => {
    await exchange()
    await visible('#drive-last', 'às')
    await exchange()
    expect(google.files.length === 1, google.files.length + ' arquivos')
    const [sent] = google.files
    const pathOf = ({ name, parents }) =>
      (parents ? pathOf(google.others.find(({ id }) => id === parents[0])) + '/' : '') + name
    const device = sent.content.device
    expect(pathOf(sent) === `open-financial/eventos/${device}/${sent.name}`, pathOf(sent))
    const others = google.others.map(pathOf).sort().join()
    expect(
      others === `open-financial,open-financial/LEIA-ME.md,open-financial/eventos,open-financial/eventos/${device}`,
      others,
    )
    expect(/^[0-9a-f-]{36}-000000-\d{6}\.json$/.test(sent.name), sent.name)
    const ids = (list) => JSON.stringify(list.map((event) => event.id).sort())
    expect(ids(sent.content.events) === ids(await events()), 'faltou ou sobrou evento')
    expect(!/(id|segredo|chave|token)-inventad/.test(JSON.stringify(sent)), 'há segredo no arquivo')
  })
  await check('falha do Drive não atrapalha o banco, e a novidade vai na próxima', async () => {
    const before = (await events()).length
    bank.transactions.push(transaction('t10', 'checking', 0, -8, 'DEBIT', 'Pastel'))
    google.down = true
    await sync()
    await visible('.transaction', 'Pastel')
    expect((await events()).length === before + 1, 'o banco não sincronizou')
    await page.goto(BASE + '/settings')
    await visible('#drive-problem', 'respondeu 500')
    google.down = false
    await sync()
    expect(google.files.length === 2, google.files.length + ' arquivos')
    const [first, second] = google.files.map((sent) => sent.content)
    expect(second.after === first.through && second.events.length === 1, 'enviou mais do que a novidade')
    await page.goto(BASE + '/settings')
    await visible('#drive-last', 'às')
    expect((await page.locator('#drive-problem').count()) === 0, 'o aviso ficou depois de resolver')
  })
  await check('a volta do Google é na hora, e o badge mostra o Drive terminando de conectar', async () => {
    google.accountDelay = 2500
    await page.goto(BASE + '/drive/connect?from=' + encodeURIComponent('/transactions?kind=expense'))
    await page.waitForURL(BASE + '/transactions?kind=expense', { timeout: 2000 })
    await visible('#sync-badge summary', 'Conectando ao Drive')
    await visible('.transaction', 'Supermercado')
    await openBadge()
    expect((await page.locator('#sync-badge .attention').count()) === 0, 'avisou do que já está sendo resolvido')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'badge-connecting.png') })
    google.accountDelay = 0
    await visible('#sync-badge summary', 'Sincronizado')
    expect(page.url() === BASE + '/transactions?kind=expense', page.url())
  })
  await check('app recusado pelo Google pede para conectar de novo, e isso resolve', async () => {
    google.isAppRefused = true
    await exchange()
    await visible('#sync-badge summary', 'Drive recusado')
    await page.goto(BASE + '/transactions')
    await openBadge()
    await visible('#sync-badge', 'aceite a permissão')
    google.isAppRefused = false
    await page.setViewportSize({ width: 1280, height: 860 })
    if (screenshots) await page.screenshot({ path: join(screenshots, 'badge-refused-wide.png') })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.click('#reconnect-drive')
    await page.waitForURL(BASE + '/transactions')
    await visible('#sync-badge summary', 'Sincronizado')
    expect(!google.lastLogin.has('prompt'), 'sem tela, o Google não pediria a permissão')
  })
  await check('sair do Início no meio não interrompe, e voltar espera o resultado', async () => {
    const sent = google.files.length
    bank.transactions.push(transaction('c9', 'card', 0, 21, 'DEBIT', 'Padaria Nova'))
    bank.delay = 300
    const reads = bank.reads
    await page.goto(BASE + '/')
    await startSync()
    await visible('#sync-badge', 'Sincronizando…')
    await visible('#sync-badge', 'Lendo')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'badge-syncing.png') })
    await page.goto(BASE + '/settings')
    await visible('#sync-badge', 'Sincronizando')
    await page.goto(BASE + '/')
    await visible('.transaction', 'Padaria Nova')
    // A transação aparece assim que o banco é lido, antes de o Drive receber a novidade.
    await visible('#sync-badge', 'Sincronizado agora')
    expect(google.files.length === sent + 1, 'a novidade não foi ao Drive')
    expect(bank.reads === reads + 1, 'leu o banco ' + (bank.reads - reads) + ' vezes')
    bank.delay = 0
  })
  await check('app encerrado no meio da sincronização recomeça ao abrir', async () => {
    bank.transactions.push(transaction('c10', 'card', 0, 22, 'DEBIT', 'Quitanda'))
    bank.delay = 300
    await page.goto(BASE + '/')
    await startSync()
    await visible('#sync-badge', 'Lendo')
    await page.goto('about:blank')
    const other = await context.newPage()
    const cdp = await context.newCDPSession(other)
    await cdp.send('ServiceWorker.enable')
    await cdp.send('ServiceWorker.stopAllWorkers')
    await other.close()
    bank.delay = 0
    await page.waitForTimeout(500)
    await page.goto(BASE + '/transactions')
    expect((await page.locator('.transaction', { hasText: 'Quitanda' }).count()) === 0, 'o app não foi encerrado')
    await page.goto(BASE + '/')
    await visible('.transaction', 'Quitanda')
    await visible('#sync-badge', 'Sincronizado agora')
  })
  await check('arquivo apagado do Drive volta sozinho na próxima sincronização', async () => {
    const total = google.files.length
    const [lost] = google.files.splice(0, 1)
    await sync()
    expect(google.files.length === total, google.files.length + ' arquivos')
    expect(JSON.stringify(google.files.at(-1).content) === JSON.stringify(lost.content), 'voltou diferente')
  })
  const first = { context, page }
  await openBrowser(otherProfile)
  const second = { context, page }
  const use = (device) => ({ context, page } = device)
  const same = async (read) => {
    use(first)
    const expected = await read()
    use(second)
    return (await read()) === expected
  }
  await check('aparelho novo monta todo o histórico só com o Drive', async () => {
    await page.goto(BASE + '/settings')
    await page.click('#connect-drive')
    await visible('#drive-settings', 'pessoa@example.com')
    // Abrir basta: nem o banco nem um botão são precisos.
    await page.goto(BASE + '/')
    await visible('.total', '4.321,09')
    await openBadge()
    await visible('#drive-exchange', 'última troca em')
    await visible('.transaction', 'Pastel')
    await visible('#net-worth .invested', '2.650,00')
    expect(await same(eventIds), 'os históricos são diferentes')
    expect(await same(projection), 'as telas mostrariam coisas diferentes')
    expect(await same(() => budgetText(lastMonth)), 'a divisão do mês não chegou igual')
    const { downloads } = google
    await exchange()
    expect(google.downloads === downloads, 'baixou de novo o que já tinha')
  })
  await check('as tags chegam ao outro aparelho, e a troca volta', async () => {
    await page.goto(BASE + '/transactions')
    expect((await shownTag('Supermercado')) === 'Transporte', 'a tag não chegou')
    expect((await shownTag('Salário')) === '<b>Viagem</b>', 'a tag criada não chegou')
    await page.goto(BASE + '/transactions?month=' + daysAgo(40).slice(0, 7))
    await visible('.transaction', 'Internet de casa')
    await visible('.transaction', 'Pão de queijo')
    await deleteManual('Pão de queijo')
    await page.goto(BASE + '/transactions/recurring')
    await visible('.recurring', 'Assinatura de streaming')
    await page.goto(BASE + '/transactions')
    await chooseTag('Supermercado', 'Alimentação')
    await exchange()
    use(first)
    await exchange()
    await page.goto(BASE + '/transactions')
    expect((await shownTag('Supermercado')) === 'Alimentação', 'a troca não voltou')
    await page.goto(BASE + '/transactions?month=' + daysAgo(40).slice(0, 7))
    await visible('.transaction', 'Internet de casa')
    expect((await rowOf('Pão de queijo').count()) === 0, 'a apagada no outro aparelho continua aqui')
    use(second)
  })
  await check('o nome fantasia da conta e do cartão aparece em todo o app e no outro aparelho', async () => {
    const field = (id) => page.locator(`#bank-names [name="account:${id}"]`)
    const bankField = () => page.locator('#bank-names [name=bankName]')
    const openNames = async () => {
      await page.goto(BASE + '/settings')
      await page.locator('.bank', { hasText: 'Banco Inventado' }).click()
      await page.locator('#bank-names').waitFor()
    }
    const saveNames = async () => {
      await page.click('#bank-names button')
      await visible('#toast', 'Nomes guardados')
      await page.locator('#sheet').waitFor({ state: 'hidden' })
    }
    const expectNames = async (account, card) => {
      await page.goto(BASE + '/accounts')
      await visible('#accounts', account)
      await visible('#accounts', card)
      await page.goto(BASE + '/transactions')
      await visible('.transaction', card)
      await page.click('#open-filters')
      await page.selectOption('#filters [name=account]', { label: card })
      await page.click('#filter-dialog .button')
      await visible('#active-filters', card)
      await page.goto(BASE + '/accounts')
      await visible('.account', account)
      await visible('.credit-card', card)
    }
    use(first)
    await openNames()
    expect(await page.isDisabled('#bank-names button'), 'guardaria nomes que não mudaram')
    await field('checking').fill('Dia a dia')
    await field('card').fill('<b>Viagens</b>')
    if (screenshots) await page.waitForTimeout(300)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'account-names.png') })
    const before = (await events()).length
    await saveNames()
    expect((await events()).length === before + 2, 'esperava um evento por nome mudado')
    await expectNames('Dia a dia', '<b>Viagens</b>')
    await page.goto(BASE + '/transactions')
    await openSheet('Supermercado')
    await visible('#sheet', '<b>Viagens</b>')
    await closeSheet()
    await page.goto(BASE + '/bills')
    await visible('main', '<b>Viagens</b>')
    await page.goto(BASE + '/transactions/recurring')
    expect(!(await page.innerText('main')).includes('Cartão Black'), 'os recorrentes mostram o nome do banco')
    // Ler o banco de novo não desfaz a escolha.
    await sync()
    await expectNames('Dia a dia', '<b>Viagens</b>')
    await exchange()
    use(second)
    await exchange()
    await expectNames('Dia a dia', '<b>Viagens</b>')

    // Este aparelho não tem o Pluggy: o banco não está nos Ajustes, e Contas é o único lugar.
    await page.locator('.credit-card', { hasText: 'Viagens' }).click()
    await visible('#bank-names', 'No banco: Cartão Black')
    expect((await field('card').inputValue()) === '<b>Viagens</b>', 'o campo não traz o nome em uso')
    expect((await page.locator('#bank-names .field').count()) === 2, 'esperava só o banco e este cartão')
    if (screenshots) await page.waitForTimeout(300)
    if (screenshots) await page.screenshot({ path: join(screenshots, 'account-names-in-accounts.png') })
    await field('card').fill('Cartão Black')
    await bankField().fill('Meu banco')
    await saveNames()
    // A tela por trás se refaz sozinha, e o que não tinha campo continua como estava.
    await visible('.credit-card', 'Cartão Black')
    await visible('.account', 'Meu banco')
    await visible('.account', 'Dia a dia')
    await page.locator('.account', { hasText: 'Dia a dia' }).click()
    await field('checking').fill('')
    await bankField().fill('')
    await saveNames()
    await visible('.account', 'Banco Inventado')
    await exchange()
    use(first)
    await exchange()
    await expectNames(checkingName, 'Cartão Black')
    use(second)
  })
  await check(
    'o que o banco aplica sozinho só sai do mês se o dono mandar, e a regra vale para as próximas',
    async () => {
      const automatic = (id, flow, name) => transaction(id, 'checking', 0, flow === 'DEBIT' ? -300 : 200, flow, name)
      const excluded = (name) => page.locator('.transaction.excluded', { hasText: name })
      const counting = (name) => page.locator('.transaction:not(.excluded)', { hasText: name })
      const search = () => page.goto(BASE + '/transactions?outside=show&q=conta+remunerada')
      use(first)
      bank.transactions.push(
        automatic('auto1', 'DEBIT', 'CONTA REMUNERADA - APLICAÇÃO 01'),
        automatic('auto2', 'CREDIT', 'CONTA REMUNERADA - RESGATE 01'),
        automatic('goal', 'DEBIT', 'Aplicação da meta'),
      )
      await sync()
      await search()
      await visible('.automatic', '2 transações parecem')
      expect(!(await page.innerText('.automatic')).includes('Aplicação da meta'), 'sugeriu a aplicação do dono')
      expect((await excluded('REMUNERADA').count()) === 0, 'tirou do mês sem o dono mandar')
      expect((await page.innerText('#list-summary')).includes('300,00'), 'a aplicação não estava na soma')
      if (screenshots) await page.screenshot({ path: join(screenshots, 'automatic.png'), fullPage: true })
      const before = (await events()).length
      await page.click('.automatic button[value=hide]')
      await visible('#toast', 'Escondidas. Elas só pesam no que sobra.')
      await page.locator('.automatic').waitFor({ state: 'detached' })
      await excluded('APLICAÇÃO 01').waitFor()
      await excluded('RESGATE 01').waitFor()
      expect((await events()).length === before + 2, 'esperava uma escolha por nome')
      expect(!(await page.innerText('#list-summary')).includes('300,00'), 'continuou na soma')

      // Uma só pode contar, sem desfazer a regra das outras.
      await openSheet('RESGATE 01')
      expect((await page.textContent('#similar-row-shown')) === 'Só esconder', 'a ficha não mostra a regra')
      if (screenshots) await openMore()
      if (screenshots) await page.locator('#similar-row').scrollIntoViewIfNeeded()
      if (screenshots) await page.screenshot({ path: join(screenshots, 'ignored-name.png') })
      await chooseCount('count')
      await counting('RESGATE 01').waitFor()
      await closeSheet()
      bank.transactions.push(
        automatic('auto3', 'DEBIT', 'CONTA REMUNERADA - APLICAÇÃO 02'),
        automatic('auto4', 'CREDIT', 'CONTA REMUNERADA - RESGATE 02'),
      )
      await sync()
      await search()
      await excluded('APLICAÇÃO 02').waitFor()
      await excluded('RESGATE 02').waitFor()
      await counting('RESGATE 01').waitFor()

      await exchange()
      use(second)
      await exchange()
      await search()
      await excluded('APLICAÇÃO 01').waitFor()
      await excluded('RESGATE 02').waitFor()
      await counting('RESGATE 01').waitFor()
      // Desfeita aqui, a regra se desfaz lá, e o app não volta a perguntar.
      await openSheet('APLICAÇÃO 02')
      await openMore()
      expect((await page.textContent('#ignored-name')).includes('As 2 e as próximas'), 'contou errado as parecidas')
      await chooseInRow('#similar-row', 'button[value=count]')
      await counting('APLICAÇÃO 01').waitFor()
      await counting('APLICAÇÃO 02').waitFor()
      await closeSheet()
      await exchange()
      use(first)
      await exchange()
      await search()
      await counting('APLICAÇÃO 01').waitFor()
      await excluded('RESGATE 02').waitFor()
      expect((await page.locator('.automatic').count()) === 0, 'perguntou de novo')
      use(second)
    },
  )
  // Reabre a conexão ao vivo, que é quando o app pergunta ao Drive, sem esperar os 30 segundos.
  const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await check('com os dois abertos, a escolha feita em um aparece no outro sem tocar em nada', async () => {
    use(first)
    await page.goto(BASE + '/transactions')
    // O relógio parado mostra que nada depende de recarregar: só do aviso dado à tela.
    await page.clock.install()
    await page.reload()
    await page.evaluate(() => (window.sameDocument = true))
    // Já mexido neste aparelho: o que o dono escolheu na tela não pode encobrir o que chega.
    await chooseTag('Supermercado', 'Lazer')
    use(second)
    const total = google.files.length
    for (let i = 0; i < 80 && google.files.length === total; i++) {
      await first.page.clock.fastForward(100)
      await page.waitForTimeout(100)
    }
    await page.goto(BASE + '/transactions')
    await comeBack()
    await waitTag('Supermercado', 'Lazer')

    const before = google.files.length
    await chooseTag('Supermercado', 'Contas')
    // As três têm de caber nos 3 segundos que o app espera para enviar: as duas últimas, na mesma ficha.
    await openSheet('Salário')
    for (const name of ['Educação', 'Investimento']) {
      await pickTag(name)
      await visible('#tag-row > button', name)
    }
    await closeSheet()
    for (let i = 0; i < 80 && google.files.length === before; i++) await page.waitForTimeout(100)
    expect(google.files.length === before + 1, google.files.length - before + ' arquivos para três escolhas')

    use(first)
    await comeBack()
    await waitTag('Supermercado', 'Contas')
    await waitTag('Salário', 'Investimento')
    expect(await page.evaluate(() => window.sameDocument), 'a tela recarregou')
  })
  await check('o badge mostra o envio de uma tag, e volta sozinho', async () => {
    await page.goto(BASE + '/transactions')
    await visible('#sync-badge', 'Próxima em')
    const before = google.files.length
    // Um envio instantâneo poderia terminar antes de a tela ser desenhada.
    google.uploadDelay = 500
    await chooseTag('Salário', 'Educação')
    await page.waitForFunction(() =>
      document.querySelector('#sync-badge').textContent.includes('Enviando ao Google Drive'),
    )
    await visible('#sync-badge', 'Próxima em')
    google.uploadDelay = 0
    expect(google.files.length === before + 1, 'a tag não foi enviada')
  })
  await check('em segundo plano ou sem novidade, quase não se fala com o Drive', async () => {
    await comeBack()
    await page.waitForTimeout(500)
    let before = google.requests
    await comeBack()
    await page.waitForTimeout(500)
    expect(google.requests === before + 1, google.requests - before + ' pedidos sem novidade')
    await page.evaluate(() => Object.defineProperty(document, 'hidden', { value: true, configurable: true }))
    before = google.requests
    await comeBack()
    await page.clock.fastForward(120_000)
    await page.waitForTimeout(500)
    expect(google.requests === before, 'perguntou em segundo plano')
  })
  await check('escolha feita com o Drive fora do ar vai sozinha quando ele volta, sem aviso', async () => {
    await page.goto(BASE + '/transactions')
    google.down = true
    const before = google.files.length
    await chooseTag('Salário', 'Lazer')
    await page.clock.fastForward(4000)
    await page.waitForTimeout(3500)
    google.down = false
    expect(google.files.length === before, 'enviou com o Drive fora do ar')
    await page.goto(BASE + '/settings')
    expect((await page.locator('#drive-problem').count()) === 0, 'avisou de uma falha automática')
    // O Drive reclamou, então o app espera antes de insistir.
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          indexedDB.open('open-financial').onsuccess = ({ target: { result: db } }) => {
            const tx = db.transaction('values', 'readwrite')
            const values = tx.objectStore('values')
            values.get('drive.last').onsuccess = ({ target: { result: last } }) => {
              if (!last.pause) throw new Error('sem espera')
              values.put({ ...last, pause: { ...last.pause, until: 0 } }, 'drive.last')
            }
            tx.oncomplete = () => {
              db.close()
              resolve()
            }
          }
        }),
    )
    await page.goto(BASE + '/transactions')
    for (let i = 0; i < 80 && google.files.length === before; i++) await page.waitForTimeout(100)
    expect(google.files.length === before + 1, 'a escolha não foi enviada')
    use(second)
    await exchange()
  })
  await check('ligar o banco no aparelho novo não repete o que veio do Drive', async () => {
    const before = await eventIds()
    await page.goto(BASE + '/settings')
    await page.click('#dev-credential')
    await visible('#toast', 'Guardado')
    await sync()
    expect((await eventIds()) === before, 'surgiram eventos repetidos')
  })
  await check('a mesma compra lida pelos dois sem conversar aparece uma vez só', async () => {
    bank.transactions.push(transaction('t11', 'checking', 0, -30, 'DEBIT', 'Cinema'))
    google.down = true
    for (const device of [first, second]) {
      use(device)
      await sync()
    }
    google.down = false
    for (const device of [first, second, first]) {
      use(device)
      await sync()
      expect((await page.locator('.transaction', { hasText: 'Cinema' }).count()) === 1, 'a compra se repetiu')
    }
    expect(await same(eventIds), 'os históricos são diferentes')
    expect(await same(projection), 'as telas mostrariam coisas diferentes')
    const imports = (await events()).filter((event) => event.description === 'Cinema')
    expect(new Set(imports.map((event) => event.device)).size === 2, 'esperava um evento de cada aparelho')
  })
  await check('nos dois aparelhos, o que está gravado é o que os eventos contam', async () => {
    for (const device of [first, second]) {
      use(device)
      await expectProjected()
    }
  })
  await check('um aparelho recria o arquivo perdido de outro', async () => {
    use(second)
    const [lost] = google.files.splice(0, 1)
    await exchange()
    const back = google.files.at(-1)
    expect(back.name === lost.name, back.name)
    expect(JSON.stringify(back.content) === JSON.stringify(lost.content), 'voltou diferente')
  })
  await check('o aparelho junta os seus arquivos pequenos, e o outro não percebe', async () => {
    const deviceOf = () =>
      page.evaluate(
        () =>
          new Promise((resolve) => {
            indexedDB.open('open-financial').onsuccess = ({ target: { result: db } }) => {
              db.transaction('values').objectStore('values').get('device.id').onsuccess = ({ target: { result } }) => {
                db.close()
                resolve(result)
              }
            }
          }),
      )
    use(first)
    const device = await deviceOf()
    const filesOf = () => google.files.filter(({ name }) => name.startsWith(device))
    const own = (await events()).filter((event) => event.device === device).sort((a, b) => a.clock - b.clock)
    expect(own.length > 30, own.length + ' eventos')
    // O histórico do primeiro aparelho, em pedaços de um evento e um último com o resto.
    const [{ content: model, appProperties, parents }] = filesOf()
    const small = own.slice(0, 30).map(({ clock }, i) => {
      const after = i ? own[i - 1].clock : 0
      const through = i === 29 ? own.at(-1).clock : clock
      const pad = (value) => String(value).padStart(6, '0')
      const inside = own.filter((event) => event.clock > after && event.clock <= through)
      return {
        id: 'pequeno-' + i,
        name: `${device}-${pad(after)}-${pad(through)}.json`,
        appProperties,
        parents,
        content: { ...model, after, through, events: inside },
      }
    })
    google.files = [...google.files.filter(({ name }) => !name.startsWith(device)), ...small]
    google.trash = []
    const [before, history] = [await projection(), await eventIds()]
    await exchange()
    expect(filesOf().length === 1, 'ficaram ' + filesOf().length + ' arquivos')
    expect(google.trash.length === 30, google.trash.length + ' na lixeira')
    expect(filesOf()[0].content.events.length === own.length, 'o arquivo junto não tem tudo')
    use(second)
    const { downloads } = google
    const names = () =>
      google.files
        .map(({ name }) => name)
        .sort()
        .join()
    const joined = names()
    await exchange()
    expect(google.downloads === downloads, 'o outro aparelho baixou o que já tinha')
    expect(names() === joined, 'o outro aparelho mexeu nos arquivos')
    expect((await projection()) === before && (await eventIds()) === history, 'os dados mudaram')
  })
  await check('arquivo inválido do Drive é avisado e não altera nada', async () => {
    const before = await projection()
    const broken = { id: 'arquivo-ruim', name: 'intruso-000000-000001.json', content: { format: 'outro' } }
    google.files.push(broken)
    await exchange()
    await visible('#drive-problem', 'intruso-000000-000001.json')
    expect((await projection()) === before, 'os dados mudaram')
    google.files.pop()
    await exchange()
    expect((await page.locator('#drive-problem').count()) === 0, 'o aviso ficou depois de resolver')
  })
  await check('apagar é recusado durante a sincronização; fora dela, não deixa nada no aparelho', async () => {
    const stored = () =>
      page.evaluate(async () => {
        const db = await new Promise((resolve) => {
          indexedDB.open('open-financial').onsuccess = (e) => resolve(e.target.result)
        })
        const counts = await Promise.all(
          [...db.objectStoreNames].map(
            (name) =>
              new Promise((resolve) => {
                db.transaction(name).objectStore(name).count().onsuccess = (e) => resolve(e.target.result)
              }),
          ),
        )
        db.close()
        return counts.reduce((total, count) => total + count, 0)
      })
    await page.goto(BASE + '/settings')
    expect(!(await page.isVisible('#confirm-erase')), 'apagaria com um toque só')
    await page.click('#erase')
    await visible('#confirm-erase', 'Apagar tudo')
    if (screenshots) {
      await page.waitForTimeout(300)
      await page.screenshot({ path: join(screenshots, 'erase.png') })
    }
    // Faz o papel de uma sincronização em andamento em outra aba.
    await page.evaluate(
      () =>
        new Promise((ready) => {
          navigator.locks.request('sync', () => {
            ready()
            return new Promise((release) => (window.finishSync = release))
          })
        }),
    )
    const before = await stored()
    await page.click('#confirm-erase')
    await visible('#erase-problem', 'Nada foi apagado')
    expect((await stored()) === before, 'apagou durante a sincronização')
    await page.evaluate(() => window.finishSync())
    await page.click('#confirm-erase')
    await visible('#toast', 'Tudo foi apagado')
    expect((await stored()) === 0, 'sobraram dados')
    await visible('#connect-drive', 'Conectar')
    await page.goto(BASE + '/')
    await visible('#empty-month', 'Conectar ao Pluggy')
    expect((await page.locator('.transaction').count()) === 0, 'ainda há transações na tela')
  })
  await check('depois de apagar, o Drive devolve o histórico, e o aparelho tem outra identidade', async () => {
    const devices = async () => new Set((await events()).map((event) => event.device))
    await page.goto(BASE + '/settings')
    await page.click('#connect-drive')
    await visible('#drive-settings', 'pessoa@example.com')
    await page.goto(BASE + '/')
    await visible('.total', '4.321,09')
    const before = await devices()
    expect(before.size === 2, before.size + ' aparelhos no histórico')
    await page.goto(BASE + '/settings')
    await page.click('#dev-credential')
    await visible('#toast', 'Guardado')
    bank.transactions.push(transaction('t15', 'checking', 0, -9, 'DEBIT', 'Padaria'))
    await sync()
    await visible('.transaction', 'Padaria')
    const bakery = (await events()).find((event) => event.description === 'Padaria')
    expect(!before.has(bakery.device), 'reaproveitou a identidade apagada')
  })
  await check('banco apagado por fora do app renasce vazio, sem erro', async () => {
    const cdp = await context.newCDPSession(page)
    const erasures = {
      'pelas ferramentas do navegador': () =>
        cdp.send('IndexedDB.deleteDatabase', { securityOrigin: BASE, databaseName: 'open-financial' }),
      'por uma página': () =>
        page.evaluate(
          () =>
            new Promise((resolve, reject) => {
              const request = indexedDB.deleteDatabase('open-financial')
              request.onsuccess = resolve
              request.onblocked = () => reject(new Error('o app segurou o banco'))
            }),
        ),
      // O painel do Firefox deixa assim: o banco existe, mas sem nenhuma tabela.
      'deixando um banco sem tabelas': () =>
        page.evaluate(
          () =>
            new Promise((resolve) => {
              indexedDB.deleteDatabase('open-financial').onsuccess = () => {
                indexedDB.open('open-financial').onsuccess = ({ target: { result: db } }) => {
                  db.close()
                  resolve()
                }
              }
            }),
        ),
    }
    for (const [how, erase] of Object.entries(erasures)) {
      await page.goto(BASE + '/settings')
      await page.click('#dev-credential')
      await visible('#toast', 'Guardado')
      await erase()
      const response = await page.goto(BASE + '/')
      expect(response.status() === 200, how + ': respondeu ' + response.status())
      await visible('#empty-month', 'Conectar ao Pluggy')
    }
  })
  await second.context.close()
  use(first)
  // Deixa o acesso vencido e a sincronização atrasada, como ao abrir o app horas depois.
  const waitHours = async () => {
    google.answer = { expires_in: '30' }
    await page.goto(BASE + '/drive/connect')
    await visible('#renew-drive', 'Renovar')
    google.answer = {}
    google.logins = 0
    await makeDue()
  }
  const makeDue = () =>
    page.evaluate(
      () =>
        new Promise((resolve) => {
          indexedDB.open('open-financial').onsuccess = ({ target: { result: db } }) => {
            const tx = db.transaction('values', 'readwrite')
            tx.objectStore('values').put({ attemptedAt: 0, problems: [] }, 'sync.last')
            tx.oncomplete = () => {
              db.close()
              resolve()
            }
          }
        }),
    )
  const inDrive = (description) => JSON.stringify(google.files).includes(description)
  const onceInDrive = async (description) => {
    for (let i = 0; i < 80 && !inDrive(description); i++) await page.waitForTimeout(100)
    expect(inDrive(description), description + ' não chegou ao Drive')
    // O envio segue sozinho, e pode terminar antes de a página voltar do Google.
    await page.waitForURL(({ pathname }) => pathname !== '/drive')
  }
  await check('abrir com o acesso vencido renova sem tela e sincroniza banco e Drive', async () => {
    await waitHours()
    bank.transactions.push(transaction('t12', 'checking', 0, -12, 'DEBIT', 'Livraria'))
    await page.goto(BASE + '/')
    await visible('.transaction', 'Livraria')
    await onceInDrive('Livraria')
    await openBadge()
    await visible('#drive-exchange', 'última troca em')
    expect(google.logins === 1 && google.lastLogin.get('prompt') === 'none', google.logins + ' idas ao Google')
    expect(google.lastLogin.get('login_hint') === 'pessoa@example.com', 'a conta não foi indicada')
    expect(page.url() === BASE + '/', page.url())
    await page.reload()
    await page.waitForTimeout(500)
    expect(google.logins === 1, 'renovou de novo sem precisar')
  })
  await check('renovação recusada ao abrir pede um toque, e o app não insiste', async () => {
    await waitHours()
    google.answer = { error: 'interaction_required' }
    bank.transactions.push(transaction('t13', 'checking', 0, -13, 'DEBIT', 'Floricultura'))
    await page.goto(BASE + '/')
    await visible('.transaction', 'Floricultura')
    await visible('#sync-badge summary', 'Drive sem acesso')
    await makeDue()
    await page.goto(BASE + '/')
    await visible('#sync-badge', 'Sincronizado agora')
    expect(google.logins === 1, google.logins + ' idas ao Google')
    google.answer = {}
    await openBadge()
    await page.click('#renew-access')
    await onceInDrive('Floricultura')
    await visible('#sync-badge', 'Sincronizado agora')
    expect(!google.lastLogin.has('prompt') && google.lastLogin.has('login_hint'), 'o toque deveria permitir uma tela')
    expect((await page.locator('#renew-access').count()) === 0, 'o pedido ficou depois de resolver')
  })
  await check('sem resposta do Google, o app não sai da tela e o banco sincroniza', async () => {
    await waitHours()
    google.unreachable = true
    bank.transactions.push(transaction('t14', 'checking', 0, -14, 'DEBIT', 'Sapataria'))
    await page.goto(BASE + '/')
    await visible('.transaction', 'Sapataria')
    expect(page.url() === BASE + '/' && google.logins === 0, 'saiu do app')
    google.unreachable = false
    await makeDue()
    await page.goto(BASE + '/')
    await onceInDrive('Sapataria')
  })
  await check('com o acesso vencido, o badge avisa, e um toque renova e volta à mesma tela', async () => {
    await page.goto(BASE + '/transactions')
    await visible('#sync-badge', 'Próxima em')
    expect(!(await page.textContent('#sync-badge')).includes('Drive sem acesso'), 'avisou com o acesso valendo')
    google.answer = { expires_in: '30' }
    await page.goto(BASE + '/drive/connect')
    await visible('#renew-drive', 'Renovar')
    google.answer = {}
    google.logins = 0
    const screen = BASE + '/transactions?month=' + today.toISOString().slice(0, 7) + '&account=checking'
    await page.goto(screen)
    await visible('#sync-badge', 'Drive sem acesso')
    const before = google.files.length
    await chooseTag('Salário', 'Contas')
    await page.waitForTimeout(3500)
    expect(google.files.length === before && google.logins === 0, 'saiu da tela ou trocou sem acesso')
    await openBadge()
    await visible('#sync-badge', 'só neste aparelho')
    await visible('#pending-changes li', 'Salário')
    await visible('.transaction', 'Só neste aparelho')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'badge-expired.png') })
    await page.click('#renew-access')
    await page.waitForURL(screen)
    for (let i = 0; i < 80 && google.files.length === before; i++) await page.waitForTimeout(100)
    expect(google.files.length === before + 1, 'a tag não foi ao Drive depois de renovar')
    await visible('#sync-badge', 'Próxima em')
    expect(!(await page.textContent('#sync-badge')).includes('Drive sem acesso'), 'o aviso ficou depois de renovar')
    expect(google.logins === 1 && google.lastLogin.has('login_hint'), 'pediu a conta de novo')
  })
  // Com a folga do app, este acesso entra nos últimos 5 minutos 3 segundos depois.
  const connectBriefly = async (nextAnswer) => {
    google.answer = { expires_in: '363' }
    await page.goto(BASE + '/drive/connect')
    await visible('#drive-settings', 'Conectado')
    google.answer = nextAnswer
    google.logins = 0
    await page.goto(BASE + '/transactions')
    await page.evaluate(() => (window.sameDocument = true))
    await page.fill('[type=search]', 'digitando')
  }
  const askedGoogle = async () => {
    for (let i = 0; i < 100 && !google.logins; i++) await page.waitForTimeout(100)
    // Tempo para a conexão ao vivo pedir de novo, se fosse pedir.
    await page.waitForTimeout(2500)
    expect(google.logins === 1, google.logins + ' idas ao Google')
    expect(google.lastLogin.get('prompt') === 'none' && google.lastLogin.has('login_hint'), 'mostraria uma tela')
    expect(await page.evaluate(() => window.sameDocument), 'saiu da tela')
    expect((await page.inputValue('[type=search]')) === 'digitando', 'perdeu o que o dono digitava')
  }
  await check('perto de vencer, o acesso se renova sem sair da tela', async () => {
    await connectBriefly({ expires_in: '3599' })
    await askedGoogle()
    const policy = (path) => page.evaluate(async (at) => (await fetch(at)).headers.get('content-security-policy'), path)
    expect((await policy('/drive')).includes("frame-ancestors 'self'"), 'a volta do Google não abriria na página')
    expect(
      (await policy('/settings')).includes("frame-ancestors 'none'"),
      'outra página poderia abrir o app dentro dela',
    )
  })
  await check('se o navegador barra a renovação escondida, o app não insiste nem mostra erro', async () => {
    await connectBriefly({ error: 'login_required' })
    await askedGoogle()
    await page.goto(BASE + '/settings')
    await visible('#drive-settings', 'Conectado')
    await page.waitForTimeout(3500)
    expect(google.logins === 1, 'insistiu na tela seguinte')
    expect((await page.locator('#drive-problem').count()) === 0, 'mostrou erro')
    google.answer = {}
    await page.goto(BASE + '/drive/connect')
    await visible('#drive-settings', 'Conectado')
  })
  await check('cada mudança mostra se está na fila, sendo enviada ou se chegou, e a folha se esvazia', async () => {
    await page.goto(BASE + '/transactions')
    await openBadge()
    await visible('#pending-changes', 'já estão no Drive')
    google.uploadDelay = 2500
    await chooseTag('Salário', 'Lazer')
    await visible('.transaction', 'Na fila')
    await visible('#pending-changes', '1 mudança na fila')
    await visible('#pending-changes li', 'Tag: Lazer')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'pending-waiting.png') })
    await visible('.transaction', 'Enviando…')
    await visible('#pending-changes', 'Enviando 1 mudança')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'pending-sending.png') })
    await visible('.transaction', 'Chegou ao Drive')
    if (screenshots) {
      await openBadge()
      await page.locator('.transaction', { hasText: 'Chegou ao Drive' }).scrollIntoViewIfNeeded()
      await page.screenshot({ path: join(screenshots, 'pending-arrived.png') })
      await openBadge()
    }
    google.uploadDelay = 0
    await visible('#pending-changes', 'já estão no Drive')
    await page.locator('.change', { hasText: 'Chegou ao Drive' }).waitFor({ state: 'detached', timeout: 8000 })
  })
  await check(
    'com o Drive fora do ar, a fila sobrevive ao encerramento do app e diz quando tenta de novo',
    async () => {
      google.down = true
      await chooseTag('Salário', 'Saúde')
      await visible('#pending-changes', 'tenta de novo em')
      const cdp = await context.newCDPSession(page)
      await cdp.send('ServiceWorker.enable')
      await cdp.send('ServiceWorker.stopAllWorkers')
      await page.goto(BASE + '/transactions')
      await visible('.transaction', 'Na fila')
      await openBadge()
      await visible('#pending-changes li', 'Tag: Saúde')
      google.down = false
      await exchange()
      await visible('#toast', 'estão iguais')
      await openBadge()
      await visible('#pending-changes', 'já estão no Drive')
    },
  )
  await check('a tela que se atualiza não apaga nem tira o foco do que está sendo digitado', async () => {
    await page.goto(BASE + '/settings')
    await page.click('#change-key, #connect-pluggy')
    await page.click('[name=clientId]')
    await page.keyboard.type('Pres')
    const shownBefore = await page.textContent('#sync-badge')
    await page.waitForFunction((text) => document.querySelector('#sync-badge').textContent !== text, shownBefore)
    await page.keyboard.type('ente')
    expect((await page.inputValue('[name=clientId]')) === 'Presente', 'perdeu o texto ou o foco')
    await page.goto(BASE + '/tags')
    await page.click('#new-tag')
    await page.keyboard.press('Tab')
    await page.selectOption('#tag-form [name=budgetId]', { label: 'Conforto' })
    await page.click('#tag-form [name=name]')
    await page.keyboard.type('Pres')
    // A tela de tags inteira é refeita por baixo da folha.
    await page.evaluate(() => fetch('/sync', { method: 'POST' }).then((response) => response.text()))
    await page.waitForTimeout(1500)
    await page.keyboard.type('ente')
    expect((await page.inputValue('#tag-form [name=name]')) === 'Presente', 'a folha perdeu o texto ou o foco')
    expect(await page.isEnabled('#tag-form .button'), 'não deixa criar')
  })
  await check('com menos movimento pedido no aparelho, nada gira nem desliza', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const duration = await page.evaluate(() => {
      const element = document.createElement('p')
      element.className = 'toast animate-spin'
      document.body.append(element)
      const { animationDuration, animationIterationCount } = getComputedStyle(element)
      element.remove()
      return [parseFloat(animationDuration), animationIterationCount]
    })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    expect(duration[0] < 0.001 && duration[1] === '1', duration.join())
  })
  await check('a volta do Google não leva a outro site', async () => {
    for (const from of [
      'https://example.com/',
      '//example.com/',
      '/\\example.com/',
      '/transactions/../export',
      'javascript:alert(1)',
    ]) {
      await page.goto(BASE + '/drive/connect?from=' + encodeURIComponent(from))
      await page.waitForURL(BASE + '/settings')
    }
  })
  await check('quando a contagem acaba, sincroniza sozinho em qualquer tela, sem sair dela', async () => {
    await waitHours()
    await page.goto(BASE + '/transactions')
    await visible('#sync-badge', 'Próxima em instantes')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'badge.png') })
    await page.evaluate(() => (window.sameDocument = true))
    bank.transactions.push(transaction('t16', 'checking', 0, -15, 'DEBIT', 'Barbearia'))
    bank.delay = 300
    await visible('#sync-badge', 'Sincronizando')
    await visible('.transaction', 'Barbearia')
    await visible('#sync-badge', 'Próxima em 14:')
    bank.delay = 0
    expect(await page.evaluate(() => window.sameDocument), 'a tela recarregou')
    expect(google.logins === 0, 'saiu da tela para renovar o acesso')
    await makeDue()
    await page.goto(BASE + '/settings')
    await page.click('#change-key, #connect-pluggy')
    await page.fill('[name=clientId]', 'digitando')
    await visible('#sync-badge', 'Sincronizado agora')
    expect((await page.inputValue('[name=clientId]')) === 'digitando', 'perdeu o que o dono digitava')
  })
  await check('abrir sem rede não tenta nada nem mostra erro', async () => {
    await waitHours()
    await context.setOffline(true)
    await page.goto(BASE + '/')
    // Trocar de página com uma conexão aberta desfaz a simulação do `navigator.onLine`.
    await context.setOffline(false)
    await context.setOffline(true)
    expect(!(await page.evaluate(() => navigator.onLine)), 'a simulação de falta de rede não valeu')
    await visible('.total', '4.321,09')
    await page.waitForTimeout(800)
    expect(google.logins === 0 && page.url() === BASE + '/', 'tentou renovar')
    await visible('#sync-badge', 'Sem internet')
    expect((await page.locator('.problem').count()) === 0, 'mostrou erro')
    await context.setOffline(false)
    await page.goto(BASE + '/')
    await visible('#sync-badge', 'Sincronizado agora')
  })
  await check('a contagem corre a cada segundo, e continua depois de o navegador encerrar o app', async () => {
    const shown = async () => (await page.textContent('#sync-badge')).match(/\d\d:\d\d/)?.[0]
    const seen = new Set()
    for (let i = 0; i < 35; i++) {
      seen.add(await shown())
      await page.waitForTimeout(100)
    }
    expect(seen.size >= 3, 'a contagem ficou parada: ' + [...seen])
    const cdp = await context.newCDPSession(page)
    await cdp.send('ServiceWorker.enable')
    await cdp.send('ServiceWorker.stopAllWorkers')
    const stopped = await shown()
    for (let i = 0; i < 100 && (await shown()) === stopped; i++) await page.waitForTimeout(100)
    expect((await shown()) !== stopped, 'a contagem não voltou')
    await cdp.detach()
    // Adianta só o relógio do app: a conexão, que dura 30 segundos, vence sem o teste esperar por ela.
    const worker = context.serviceWorkers().at(-1)
    const reopened = page.waitForRequest((request) => request.url().includes('/live'), { timeout: 5000 })
    await worker.evaluate(() => {
      self.realNow = Date.now
      Date.now = () => self.realNow() + 31_000
    })
    await reopened
    const before = await shown()
    for (let i = 0; i < 50 && (await shown()) === before; i++) await page.waitForTimeout(100)
    expect((await shown()) !== before, 'a contagem parou depois da primeira conexão')
    await worker.evaluate(() => {
      Date.now = self.realNow
    })
  })
  await check('resposta do Google que o app não pediu é recusada', async () => {
    google.answer = { state: 'forjado' }
    await page.goto(BASE + '/drive/connect')
    await visible('#drive-message', 'não corresponde')
  })
  await check('trocar de conta leva o histórico inteiro ao outro Drive e não mexe no anterior', async () => {
    google.answer = {}
    const own = { user: google.user, files: google.files, others: google.others }
    const sentBefore = own.files.length
    const sentIds = () =>
      JSON.stringify(google.files.flatMap(({ content }) => content.events.map(({ id }) => id)).sort())
    const switchTo = async (account) => {
      Object.assign(google, account)
      await page.goto(BASE + '/settings')
      await page.click('#switch-drive')
      await page.click('#confirm-switch-drive')
      await visible('#drive-settings', account.user.emailAddress)
      expect(google.lastLogin.get('prompt') === 'select_account', 'o Google não perguntaria a conta')
      await exchange()
    }
    // Vencido ou não, trocar parte de um acesso que vale.
    await page.goto(BASE + '/drive/connect')
    await visible('#drive-settings', 'Pessoa Exemplo')
    const history = await eventIds()
    await switchTo({ user: { emailAddress: 'outra@example.com' }, files: [], others: [] })
    expect(sentIds() === (await eventIds()) && (await eventIds()) === history, 'faltou ou sobrou evento na conta nova')
    expect(own.files.length === sentBefore, 'mexeu no Drive anterior')
    await visible('#drive-to-send', 'Nada')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'drive-switched.png') })
    await switchTo(own)
    expect((await eventIds()) === history && google.files.length === sentBefore, 'a volta mudou o histórico')
    expect(
      await page.evaluate(async () => (await fetch('/drive/folder', { redirect: 'manual' })).type === 'opaqueredirect'),
      'a pasta não abre',
    )
  })
  await check('segredos do Drive ficam cifrados, e desconectar os apaga', async () => {
    const read = () =>
      page.evaluate(async () => {
        const db = await new Promise((resolve) => {
          const r = indexedDB.open('open-financial')
          r.onsuccess = () => resolve(r.result)
        })
        const store = db.transaction('values').objectStore('values')
        const get = (method) => new Promise((resolve) => (store[method]().onsuccess = (e) => resolve(e.target.result)))
        const [keys, values] = await Promise.all([get('getAllKeys'), get('getAll')])
        db.close()
        const text = values.map((v) => (v?.data ? new TextDecoder().decode(v.data) : (JSON.stringify(v) ?? '')))
        return { keys: keys.filter((key) => key.startsWith('secrets.drive')), text: text.join() }
      })
    const before = await read()
    expect(before.keys.length === 2, before.keys.join())
    expect(!/token-inventado|pessoa@example/.test(before.text), 'há segredo do Drive legível')
    await page.goto(BASE + '/settings')
    await page.click('#leave-drive')
    await page.click('#disconnect-drive')
    await visible('#toast', 'Drive desconectado')
    await visible('#connect-drive', 'Conectar')
    expect((await read()).keys.length === 0, 'sobrou segredo do Drive')
  })
  await check('desconectar apaga o acesso e mantém os dados', async () => {
    await page.goto(BASE + '/settings')
    await page.click('#change-key')
    await page.click('#disconnect')
    await visible('#toast', 'Desconectado')
    await page.goto(BASE + '/')
    await visible('#sync-badge', 'Conectar ao Pluggy')
    await visible('.total', '4.321,09')
  })
  await check('credencial digitada fica cifrada, e a chave não se exporta', async () => {
    await page.goto(BASE + '/settings')
    await page.click('#connect-pluggy')
    await page.locator('#key-form').waitFor()
    expect(await page.isDisabled('#key-form .button'), 'guardaria campos vazios')
    await page.fill('[name=clientId]', 'id-inventado')
    await page.fill('[name=clientSecret]', 'segredo-errado')
    await page.click('#key-form .button')
    await visible('#key-problem', 'recusou a chave')
    expect((await page.inputValue('[name=clientSecret]')) === 'segredo-errado', 'perdeu o que foi digitado')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'key-refused.png') })
    await page.fill('[name=clientSecret]', 'segredo-inventado')
    await page.click('#key-form .button')
    // Sem nenhum banco, a folha já segue para adicionar o primeiro.
    await page.locator('#bank-form').waitFor()
    expect((await page.locator('[name=clientSecret]').count()) === 0, 'o segredo continuou na tela')
    await page.fill('#bank-form [name=itemId]', 'item-errado')
    await page.click('#bank-form .button')
    await visible('#bank-problem', 'não encontrou esse Item ID')
    await page.fill('#bank-form [name=itemId]', 'item-inventado')
    await page.click('#bank-form .button')
    await visible('#toast', 'Banco Inventado adicionado')
    await visible('.bank', '1 conta, 1 cartão')
    await sync()
    const readable = await page.evaluate(async () => {
      const db = await new Promise((resolve) => {
        const r = indexedDB.open('open-financial')
        r.onsuccess = () => resolve(r.result)
      })
      const all = await new Promise((resolve) => {
        const r = db.transaction('values').objectStore('values').getAll()
        r.onsuccess = () => resolve(r.result)
      })
      db.close()
      const key = all.find((value) => value instanceof CryptoKey)
      if (
        await crypto.subtle.exportKey('raw', key).then(
          () => true,
          () => false,
        )
      )
        return true
      return all.some((value) =>
        (value?.data ? new TextDecoder().decode(value.data) : (JSON.stringify(value) ?? '')).match(
          /segredo-inventado|chave-inventada/,
        ),
      )
    })
    expect(!readable, 'há segredo legível no banco local')
    await page.goto(BASE + '/settings')
  })
  await check('trocar a chave por uma recusada não muda o acesso, e por uma boa mantém os bancos', async () => {
    await page.goto(BASE + '/settings')
    const change = async (secret) => {
      await page.fill('[name=clientId]', 'id-inventado')
      await page.fill('[name=clientSecret]', secret)
      await page.click('#key-form .button')
    }
    await page.click('#change-key')
    await change('segredo-errado')
    await visible('#key-problem', 'recusou a chave')
    await sync()
    expect((await page.locator('#sync-badge .problem').count()) === 0, 'o acesso anterior parou de funcionar')
    await page.goto(BASE + '/settings')
    await page.click('#change-key')
    await change('segredo-inventado')
    await visible('#toast', 'Chave do Pluggy trocada')
    await visible('.bank', 'Banco Inventado')
  })
  await check('um banco novo é lido na hora, e removê-lo mantém as transações', async () => {
    bank.transactions.push(transaction('n1', 'newcard', 0, 64, 'DEBIT', 'Livraria'))
    const add = async () => {
      await page.click('#add-bank')
      await page.fill('#bank-form [name=itemId]', ' item-do-banco-novo ')
      await page.click('#bank-form .button')
    }
    await page.goto(BASE + '/settings')
    await add()
    await visible('#toast', 'Nubank adicionado')
    // A linha muda sozinha quando a primeira leitura termina.
    await visible('.bank:has-text("Nubank")', 'Lido em')
    await add()
    await visible('#bank-problem', 'já está no app')
    await page.click('#sheet [aria-label=Fechar]')
    await page.locator('.bank', { hasText: 'Nubank' }).click()
    await visible('#bank-authorization', 'até 2 de dezembro de 2027')
    await visible('#bank-read', 'às')
    await visible('#bank-item', '…novo')
    if (screenshots) {
      await page.waitForTimeout(300)
      await page.screenshot({ path: join(screenshots, 'bank.png') })
    }
    expect(await page.isDisabled('#bank-names button'), 'guardaria um nome que não mudou')
    await page.fill('[name=bankName]', 'Conta da casa')
    await page.click('#bank-names button')
    await visible('#toast', 'Nomes guardados')
    await visible('.bank', 'Conta da casa')
    await page.goto(BASE + '/accounts')
    await visible('#accounts', 'Conta da casa')
    // Ler o banco de novo não desfaz a escolha.
    await sync()
    await page.goto(BASE + '/accounts')
    await visible('#accounts', 'Conta da casa')
    expect(!(await page.textContent('#accounts')).includes('MeuPluggy'), 'mostrou o nome do Meu Pluggy')
    await page.goto(BASE + '/settings')
    await page.locator('.bank', { hasText: 'Conta da casa' }).click()
    await page.fill('[name=bankName]', '')
    await page.click('#bank-names button')
    await visible('.bank', 'Nubank')
    await page.locator('.bank', { hasText: 'Nubank' }).click()
    await visible('#bank-read', 'às')
    await page.click('#remove-bank')
    await visible('#toast', 'Banco removido')
    expect((await page.locator('.bank').count()) === 1, 'o banco continua na lista')
    const { reads } = bank
    await sync()
    expect(bank.reads === reads + 1, 'leu o banco removido')
    await visible('.transaction', 'Livraria')
  })
  await check('Contas mostra logo, saldo e limite, e a folha traz só o que o banco informou', async () => {
    await page.goto(BASE + '/')
    await page.click('#more')
    await page.locator('#more-menu a', { hasText: 'Ajustes' }).click()
    await page.waitForURL(BASE + '/settings')
    await page.click('nav a:has-text("Contas")')
    await visible('.account', 'R$ 4.321,09')
    await visible('.worth', 'R$ 3.340,69')
    const card = page.locator('.credit-card', { hasText: 'Cartão Black' })
    // O valor vem com um espaço que não quebra a linha.
    const textOf = async (locator) => (await locator.innerText()).replace(/\s+/g, ' ')
    expect(/R\$ 980,40.*1234.*Vence dia 5/.test(await textOf(card)), await textOf(card))
    const limit = await textOf(card.locator('.limit-bar'))
    expect(/usado R\$ 980,40 .*R\$ 4\.019,60/.test(limit), limit)
    const face = await card.locator('.card-face').boundingBox()
    expect(Math.abs(face.width / face.height - 85.6 / 54) < 0.02, 'o cartão perdeu a proporção')
    // O banco inventado não tem logo, e o do Meu Pluggy vem do código da conta.
    expect((await card.locator('img').count()) === 0, 'mostrou um logo que não existe')
    const logoWidth = () => page.locator('.account img').evaluate((img) => img.decode().then(() => img.naturalWidth))
    expect((await logoWidth()) === 77, 'não mostrou o logo do banco')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'accounts.png'), fullPage: true })
    const detail = async (selector, name) => {
      await page.locator(selector, { hasText: name }).click()
      await page.locator('#bank-names').waitFor()
      expect((await page.inputValue('#bank-names .field')).includes(name), 'a ficha não traz o nome no campo')
      const text = await textOf(page.locator('#account-detail'))
      if (screenshots && name === 'Cartão Black') {
        await page.waitForTimeout(300)
        await page.screenshot({ path: join(screenshots, 'account-sheet.png') })
      }
      await closeSheet()
      return text
    }
    const cardText = await detail('.credit-card', 'Cartão Black')
    for (const part of ['R$ 980,40', 'R$ 4.019,60', '5 de janeiro', 'R$ 98,04', 'Mastercard Black'])
      expect(cardText.includes(part), cardText)
    expect(!cardText.includes('Fechamento'), 'inventou o fechamento')
    const accountText = await detail('.account', 'Conta corrente inventada')
    expect(accountText.includes('R$ 100,00') && accountText.includes('R$ 500,00'), accountText)
    expect(!accountText.includes('em uso'), 'inventou um zero')
    expect((await detail('.credit-card', 'Cartão Novo')).includes('não informou'), 'faltou dizer que não há mais nada')
    // Sem o logo, a conta mostra as iniciais.
    const missing = await page.evaluate(async () => {
      const initials = await (await fetch('/bank-logos/9?name=Outro%20Banco')).text()
      return initials.includes('>OB<')
    })
    expect(missing, 'faltaram as iniciais')
    // Offline, o logo vem do aparelho.
    bank.down = true
    await page.reload()
    expect((await logoWidth()) === 77 && bank.logos['212.svg'] === 1, JSON.stringify(bank.logos))
    bank.down = false
    const headers = await page.evaluate(async () => {
      const response = await fetch('/bank-logos/212')
      return [response.headers.get('content-security-policy'), response.headers.get('x-content-type-options')].join()
    })
    expect(headers === "default-src 'none'; sandbox,nosniff", headers)
  })
  await check(
    'sem ajuda do banco, o app pede os dias da fatura, separa as compras e leva os dias ao Drive',
    async () => {
      await page.goto(BASE + '/accounts')
      await page.locator('.credit-card', { hasText: 'Cartão Black' }).click()
      await page.locator('#account-detail').waitFor()
      await page.click('#sheet a:has-text("Ver faturas")')
      await visible('.ask-days', 'Em que dia a fatura fecha?')
      expect((await page.locator('.bill').count()) === 0, 'adivinhou uma fatura')
      if (screenshots) await page.screenshot({ path: join(screenshots, 'bills-ask.png'), fullPage: true })
      // Fecha hoje: a compra de hoje já é da próxima fatura, e a de ontem, da que fechou.
      await page.fill('[name=closeDay]', String(today.getUTCDate()))
      await page.fill('[name=dueDay]', '5')
      await page.click('.bill-days button')
      await visible('#toast', 'Dias da fatura salvos')
      await visible('.own-days', 'vence no dia 5')
      // A compra conta no mês em que a fatura dela fecha, e o dono ainda pode escolher o do dia.
      const listOf = (month) => page.goto(BASE + '/transactions?month=' + month)
      const thisMonth = today.toISOString().slice(0, 7)
      const nextMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1)).toISOString().slice(0, 7)
      const market = page.locator('.transaction', { hasText: 'Supermercado' })
      await listOf(thisMonth)
      await visible('.transaction', 'Farmácia')
      expect((await market.count()) === 0, 'a compra depois do fechamento contou neste mês')
      await listOf(nextMonth)
      await openSheet('Supermercado')
      expect(
        /, o da fatura$/.test(await page.textContent('#reference-month > button:last-child')),
        'não disse que é o da fatura',
      )
      if (screenshots) await openRow('#month-row')
      if (screenshots) await page.screenshot({ path: join(screenshots, 'bill-month.png') })
      if (screenshots) await page.click('#month-row-picker button:has-text("Fechar")')
      await chooseMonth(thisMonth)
      await market.waitFor({ state: 'detached' })
      await listOf(thisMonth)
      await openSheet('Supermercado')
      await chooseMonth('')
      await market.waitFor({ state: 'detached' })
      await page.goto(BASE + '/bills?card=card')
      await page.click('.open-bill')
      await visible('#month', 'Fatura de')
      await visible('.transaction', 'Supermercado')
      expect((await page.locator('.transaction', { hasText: 'Farmácia' }).count()) === 0, 'misturou as faturas')
      await page.click('[aria-label="Fatura anterior"]')
      await visible('.transaction', 'Farmácia')
      expect((await page.locator('.transaction', { hasText: 'Supermercado' }).count()) === 0, 'misturou as faturas')
      // Os filtros valem dentro da fatura, e limpar não sai dela.
      await page.fill('#filters [name=q]', 'nada disso')
      await visible('#transaction-results', 'Nenhuma transação com esses filtros')
      await page.click('#clear-filters')
      await visible('.transaction', 'Farmácia')
      await visible('#month', 'Fatura de')
      const saved = (await events()).filter(({ type }) => type === 'CardBillDaysSet')
      expect(saved.length === 1 && saved[0].dueDay === 5, JSON.stringify(saved))
      await page.goto(BASE + '/accounts')
      await visible('.credit-card', 'Fatura aberta')
      await visible('.limit-bar', 'Próximas')
    },
  )
  await check('Faturas abre pelo menu com todos os cartões, e o filtro mostra um só', async () => {
    await page.goto(BASE + '/')
    await page.click('#more')
    await page.locator('#more-menu a', { hasText: 'Faturas' }).click()
    await page.waitForURL(BASE + '/bills')
    const sections = page.locator('.card-bills')
    await sections.filter({ hasText: 'Cartão Black' }).locator('.open-bill').waitFor()
    // O outro cartão não tem os dias: pede só os dele, sem esconder o primeiro.
    const other = sections.filter({ hasText: 'Cartão Novo' })
    await other.locator('.ask-days').waitFor()
    expect((await sections.count()) === 2, (await sections.count()) + ' cartões')
    await other.locator('[name=closeDay]').fill('10')
    await other.locator('[name=dueDay]').fill('17')
    await other.locator('.bill-days button').click()
    await visible('#toast', 'Dias da fatura salvos')
    await other.locator('.own-days').waitFor()
    expect((await sections.count()) === 2 && page.url() === BASE + '/bills', 'saiu da lista de todos')
    await page.click('nav[aria-label=Cartões] a:has-text("Cartão Black")')
    await page.waitForURL(BASE + '/bills?card=card')
    expect((await sections.count()) === 1 && (await other.count()) === 0, 'o filtro não valeu')
    await page.click('nav[aria-label=Cartões] a:has-text("Todos")')
    await other.waitFor()
    await page.locator('.open-bill').first().click()
    await visible('#month', 'Fatura de')
  })
  await check('quando o banco manda as faturas, valem as dele', async () => {
    const month = (delta) =>
      new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + delta, 1)).toISOString().slice(0, 7)
    bank.bills = [
      {
        id: 'b1',
        dueDate: month(0) + '-08T00:00:00.000Z',
        billClosingDate: month(0) + '-01T00:00:00.000Z',
        totalAmount: 321.09,
        totalAmountCurrencyCode: 'BRL',
        payments: [{ amount: 321.09 }],
      },
    ]
    const later = bank.transactions.find(({ id }) => id === 'c2')
    later.creditCardMetadata = { billForecastDate: month(3) }
    await sync()
    await page.goto(BASE + '/bills?card=card')
    await visible('.bill', 'Paga, venceu em 8')
    await visible('.bill', '321,09')
    await visible('.bill', 'Incompleta')
    expect((await page.locator('.bill-days').count()) === 0, 'pediu os dias que o banco já disse')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'bills.png'), fullPage: true })
    const before = new Set((await events()).map(({ id }) => id))
    await sync()
    const repeated = (await events()).filter(({ id }) => !before.has(id))
    expect(!repeated.length, 'reler criou eventos: ' + JSON.stringify(repeated))
  })
  await check('os investimentos entram no patrimônio, e a tela junta os de mesmo nome', async () => {
    const textOf = async (selector) => (await page.locator(selector).first().innerText()).replace(/\s+/g, ' ')
    await page.goto(BASE + '/')
    // 4.321,09 na conta e 2.650,00 aplicados, menos 980,40 no cartão.
    await visible('#net-worth .worth', '5.990,69')
    const lines = (await page.locator('#net-worth li').allInnerTexts()).map((text) => text.replace(/\s+/g, ' '))
    expect(
      lines.join('; ') === 'Saldo em contas R$ 4.321,09; Saldo em investimentos R$ 2.650,00; O que eu devo −R$ 980,40',
      lines.join('; '),
    )
    await visible('#net-worth .invested', '2.650,00')
    await page.click('#more')
    await page.locator('#more-menu a', { hasText: 'Investimentos' }).click()
    await page.waitForURL(BASE + '/investments')
    const total = await textOf('.investment-total')
    expect(/2\.670,00.*2\.650,00 sem os impostos.*2\.000,00.*\+R\$ 170,00.*1 de junho de 2029/.test(total), total)
    expect(/Uma aplicação fica fora/.test(total), total)
    expect((await page.locator('.investment').count()) === 2, 'não juntou as de mesmo nome')
    await page.locator('.investment', { hasText: 'CDB Banco Inventado' }).click()
    await visible('#investment-parts', 'Vence em 1 de junho de 2029')
    expect((await page.locator('#investment-parts li').count()) === 2, 'mostrou a já resgatada')
    await page.keyboard.press('Escape')
    const recorded = async () => (await events()).filter(({ type }) => type === 'InvestmentsRecorded').length
    const before = await recorded()
    await sync()
    expect((await recorded()) === before, 'reler gravou de novo')
    const names = async () => (await page.locator('.investment button').allInnerTexts()).join()
    await page.goto(BASE + '/investments')
    // 2.170,00 de 2.670,00 e 500,00.
    await visible('#by-kind', '81,3%')
    await visible('#by-kind', '18,7%')
    await expectClosedRing('#by-kind')
    expect(!(await page.locator('#by-bank').count()), 'mostrou o gráfico de um banco só')
    expect((await names()) === 'CDB Banco Inventado,AÇÃO11', await names())
    await page.locator('#by-kind a', { hasText: 'Renda variável' }).click()
    await page.waitForURL('**/investments?kind=equity#investment-list')
    await visible('#active-filters', 'Renda variável')
    expect((await names()) === 'AÇÃO11', await names())
    await page.click('#clear-filters')
    await page.waitForURL(BASE + '/investments#investment-list')
    await page.fill('#filters [name=q]', 'acao')
    await visible('#active-filters', 'Busca: acao')
    expect((await names()) === 'AÇÃO11', await names())
    await page.fill('#filters [name=q]', '')
    await page.locator('#active-filters').waitFor({ state: 'detached' })
    await page.click('#open-filters')
    await page.selectOption('#filters [name=due]', { label: 'Sem vencimento' })
    await page.selectOption('#filters [name=order]', { label: 'Menor valor' })
    await page.click('#filter-dialog .button')
    await visible('#active-filters', 'Sem vencimento')
    expect((await names()) === 'AÇÃO11', await names())
    await page.locator('.filter-chip').click()
    await page.waitForURL('**/investments?order=smallest#investment-list')
    expect((await names()) === 'AÇÃO11,CDB Banco Inventado', await names())
    await page.goto(BASE + '/investments?kind=nada&due=nunca&order=torta')
    expect((await names()) === 'CDB Banco Inventado,AÇÃO11', 'aceitou filtro que não existe')
    Object.assign(bank.investments[0], { balance: 1101, amount: 1121 })
    await sync()
    expect((await recorded()) === before + 1, 'não gravou a mudança')
    await page.goto(BASE + '/investments')
    await visible('.investment-total', '2.671,00')
    await waitRing('#by-kind', [0, 81.3])
    // A conexão ao vivo troca as fatias com a tela aberta, e o anel acompanha.
    bank.investments[3].balance = 2171
    await page.evaluate(() => fetch('/sync', { method: 'POST' }).then((response) => response.text()))
    await visible('.investment-total', '4.342,00')
    await waitRing('#by-kind', [0, 50])
    bank.investments[3].balance = 500
    await page.evaluate(() => fetch('/sync', { method: 'POST' }).then((response) => response.text()))
    await waitRing('#by-kind', [0, 81.3])
  })
  await check('o nome de uma fatia é só texto, mesmo parecendo código', async () => {
    await page.goto(BASE + '/investments')
    await page.locator('#by-kind share-donut circle').first().waitFor()
    const name = '<img src=x onerror="window.hacked=1"></title><script>window.hacked=1</script>$hacked'
    const shown = await page.evaluate(async (title) => {
      const donut = document.querySelector('#by-kind share-donut')
      donut.setAttribute('label', title)
      donut.setAttribute('slices', JSON.stringify([{ title, value: 1, look: 'stroke-share-1' }]))
      await new Promise((resolve) => setTimeout(resolve, 300))
      return {
        title: donut.querySelector('title').textContent,
        label: donut.querySelector('svg').getAttribute('aria-label'),
        extra: donut.querySelectorAll('img, script').length,
        hacked: Boolean(window.hacked),
      }
    }, name)
    expect(shown.title === name && shown.label === name && !shown.extra && !shown.hacked, JSON.stringify(shown))
  })
  await check('o app só sugere o que se repete, e o dono decide', async () => {
    const monthly = (id, cents, nameOf) =>
      [62, 32, 2].map((days, index) => transaction(id + index, 'card', days, cents[index], 'DEBIT', nameOf(index)))
    bank.transactions.push(
      ...monthly('gym', [100, 100, 112.5], () => 'Academia Inventada'),
      ...monthly('light', [180, 140, 90], (index) => 'Conta de luz ref ' + (index + 1) + '881'),
      ...monthly('friend', [30, 30, 30], () => 'Pix para Fulano'),
      ...monthly('sofa', [55, 55, 55], (index) => 'Sofá ' + (index + 2) + '/10'),
    )
    await sync()
    await page.goto(BASE + '/transactions/recurring')
    const row = (name) => page.locator('.recurring', { hasText: name })
    const suggestion = (name) => page.locator('.suggestion', { hasText: name })
    const totals = () => page.textContent('#recurring-totals')
    await visible('.suggestion', 'Academia Inventada')
    expect((await page.locator('.suggestion').count()) === 3, 'sugeriu outra coisa')
    expect(!(await row('Academia Inventada').count()), 'entrou na lista sem o dono confirmar')
    const before = await totals()

    await suggestion('Academia Inventada').locator('text=É recorrente').click()
    await visible('#toast', 'Entrou nos recorrentes')
    await visible('.recurring', 'Subiu R$ 12,50'.replace(' 12', String.fromCharCode(160) + '12'))
    expect(!(await suggestion('Academia Inventada').count()), 'continuou sugerindo')
    const after = await totals()
    expect(after !== before, 'a soma não mudou')

    await suggestion('Pix para Fulano').locator('text=Não é').click()
    await visible('#toast', 'Não será mais sugerido')
    await suggestion('Pix para Fulano').waitFor({ state: 'detached' })
    expect(!(await row('Pix para Fulano').count()) && (await totals()) === after, 'o recusado entrou na soma')
    await page.reload()
    await visible('.suggestion', 'Conta de luz')
    expect(!(await suggestion('Pix para Fulano').count()), 'sugeriu de novo o que o dono recusou')
    if (screenshots) await page.screenshot({ path: join(screenshots, 'recurring.png'), fullPage: true })

    // Pela folha, a conexão ao vivo refaz a lista por baixo.
    await row('Academia Inventada').locator('button').click()
    await visible('#sheet-title', 'Academia Inventada')
    await visible('#more-options > summary', 'Recorrente')
    await openMore()
    await page.uncheck('#recurring-choice input[type=checkbox]')
    await visible('#toast', 'Saiu dos recorrentes')
    await row('Academia Inventada').waitFor({ state: 'detached' })
    expect((await totals()) === before, 'a soma não voltou')
    await page.check('#recurring-choice input[type=checkbox]')
    await row('Academia Inventada').waitFor()

    // Dividida com alguém, só a parte que conta entra na soma. A alta continua sendo a do banco.
    const perMonth = async () => {
      const text = await page.locator('#recurring-totals dd').first().innerText()
      return Number(text.replace(/[^\d,]/g, '').replace(',', '.'))
    }
    const whole = await perMonth()
    await page.fill('#sheet [name=countedAmount]', '50')
    await page.click('#details-choice button')
    await row('Academia Inventada').locator('.bank-amount', { hasText: '112,50' }).waitFor()
    const shown = (await row('Academia Inventada').innerText()).replaceAll(String.fromCharCode(160), ' ')
    expect(shown.includes('R$ 50,00') && shown.includes('Subiu R$ 12,50'), shown)
    expect(Math.abs(whole - (await perMonth()) - 62.5) < 0.001, 'a soma não usou só a parte que conta')
    await closeSheet()
    if (screenshots) await page.screenshot({ path: join(screenshots, 'recurring-part.png') })
    await row('Academia Inventada').locator('button').click()
    await page.click('#restore-amount')
    await row('Academia Inventada').locator('.bank-amount').waitFor({ state: 'detached' })
    expect((await perMonth()) === whole, 'a soma não voltou ao valor inteiro')
  })
  await check('a aparência escolhida vale na hora, em todas as telas, e só muda aqui', async () => {
    const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    const barColor = () => page.evaluate(() => document.querySelector('#theme-light').content)
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto(BASE + '/settings')
    const before = (await events()).length
    const light = await background()
    await page.click('#look >> text=Escura')
    await page.waitForFunction((was) => getComputedStyle(document.body).backgroundColor !== was, light)
    const dark = await background()
    await page.waitForFunction(() => document.querySelector('#theme-light').content === '#11162f')
    await page.goto(BASE + '/')
    expect((await background()) === dark && (await barColor()) === '#11162f', 'a outra tela não seguiu')
    await page.goto(BASE + '/settings')
    await page.click('#look >> text=Igual ao sistema')
    await page.waitForFunction((was) => getComputedStyle(document.body).backgroundColor === was, light)
    await page.emulateMedia({ colorScheme: 'dark' })
    expect((await background()) === dark, 'parou de seguir o sistema')
    await page.emulateMedia({ colorScheme: null })
    expect((await events()).length === before, 'a aparência virou evento')
  })
  await check('depois de todas as mudanças do dono, o que está gravado é o que os eventos contam', expectProjected)
  await check('exportar baixa o histórico, sem segredos', async () => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#export')])
    const text = await readFile(await download.path(), 'utf8')
    expect(JSON.parse(text).events.length > 10 && !/segredo-inventado|chave-inventada/.test(text), 'exportação errada')
  })
  await check('o arquivo exportado se importa num aparelho vazio, e o inválido ou repetido não muda nada', async () => {
    const exported = () => page.evaluate(() => fetch('/export').then((response) => response.json()))
    const choose = async (text) => {
      await page.goto(BASE + '/settings')
      await page.click('#import')
      await visible('#sheet-title', 'Importar um arquivo')
      await page.setInputFiles('#import-form [name=file]', {
        name: 'historico.json',
        mimeType: 'application/json',
        buffer: Buffer.from(text),
      })
    }
    const history = await exported()
    await choose(JSON.stringify(history))
    await visible('#import-count', 'já está aqui')
    expect((await page.locator('#import-form button').count()) === 0, 'ofereceu importar o que já tem')

    const main = { context, page }
    const emptyProfile = await mkdtemp(join(tmpdir(), 'of-e2e-vazio-'))
    try {
      await openBrowser(emptyProfile)
      await page.goto(BASE + '/settings')
      await page.waitForFunction(() => navigator.serviceWorker.controller)
      for (const [text, problem] of [
        ['isto não é um arquivo do app', 'não é uma exportação'],
        [JSON.stringify({ ...history, events: [{ ...history.events[0], id: 'outro' }] }), 'não é uma exportação'],
        [JSON.stringify({ ...history, version: 2 }), 'versão mais nova'],
      ]) {
        await choose(text)
        await visible('#import-problem', problem)
        expect((await page.locator('#import-form button').count()) === 0, 'ofereceu importar o recusado')
      }
      expect((await exported()).events.length === 0, 'gravou algo do arquivo recusado')

      await choose(JSON.stringify(history))
      await visible('#import-count', 'são novos aqui')
      if (screenshots) await page.waitForTimeout(300)
      if (screenshots) await page.screenshot({ path: join(screenshots, 'import.png') })
      if (screenshots) await page.setViewportSize({ width: 1280, height: 860 })
      if (screenshots) await page.screenshot({ path: join(screenshots, 'desktop-import.png') })
      if (screenshots) await page.setViewportSize({ width: 390, height: 844 })
      await page.click('#import-form button')
      await visible('#toast', 'Arquivo importado')
      expect(JSON.stringify(await exported()) === JSON.stringify(history), 'a volta não trouxe os mesmos eventos')
      await page.goto(BASE + '/')
      await visible('.total', '4.321,09')
      await choose(JSON.stringify(history))
      await visible('#import-count', 'já está aqui')
    } finally {
      if (context !== main.context) await context.close()
      ;({ context, page } = main)
      await rm(emptyProfile, { recursive: true, force: true })
    }
  })
  await check('na virada do mês, sincroniza sozinho e a sobra já entra, com o aviso de que pode mudar', async () => {
    const main = { context, page }
    const turnProfile = await mkdtemp(join(tmpdir(), 'of-e2e-virada-'))
    const before = { transactions: [...bank.transactions], isQuiet: bank.isQuiet }
    const checking = bank.accounts.find(({ id }) => id === 'checking')
    const { balance } = checking
    try {
      await openBrowser(turnProfile)
      await page.goto(BASE + '/settings')
      await page.click('#dev-credential')
      await visible('#toast', 'Guardado')
      await sync()
      await visible('#left', 'R$')
      expect((await page.locator('#carry-warning').count()) === 0, 'avisou com o mês anterior já fechado')
      /** Só o relógio do app muda. */
      const moveTo = (instant) =>
        context
          .serviceWorkers()
          .at(-1)
          .evaluate((target) => {
            self.realNow ??= Date.now
            const shift = target - self.realNow()
            Date.now = () => self.realNow() + shift
          }, Date.parse(instant))
      const cents = async (id) => Number((await page.innerText(id)).replace(/[^\d]/g, ''))

      // Segundos antes, a última do ano. O banco não muda mais: só a virada o faz ser lido.
      await moveTo('2026-12-31T23:59:40-03:00')
      bank.isQuiet = true
      await sync()
      const { reads } = bank
      await page.evaluate(() => (window.sameDocument = true))
      await moveTo('2026-12-31T23:59:59-03:00')
      await visible('#month', 'Janeiro')
      await visible('#carry-warning', 'de dezembro ainda pode mudar: os bancos ainda mandam')
      await visible('#sync-badge', 'Próxima em 14:')
      expect(await page.evaluate(() => window.sameDocument), 'a tela recarregou')
      expect(bank.reads === reads + 1, 'leu o banco ' + (bank.reads - reads) + ' vezes')
      const surplus = await cents('#carry')
      if (screenshots) await page.screenshot({ path: join(screenshots, 'month-turn.png') })
      await page.goto(BASE + '/budget')
      expect((await cents('#carry')) === surplus, 'o Orçamento mostra outra sobra')
      expect((await cents('#budget-base')) === surplus, 'a sobra não entrou na base dos orçamentos')
      await page.goto(BASE + '/')
      await visible('#sync-badge', 'Próxima em 14:')
      expect(bank.reads === reads + 1, 'leu de novo ao abrir')

      // A de dezembro que o banco só manda em janeiro corrige a sobra.
      bank.isQuiet = false
      bank.transactions.push(transaction('t-atrasada', 'checking', 1, -100, 'DEBIT', 'Padaria atrasada'))
      // O saldo cai junto: é dele que a sobra parte.
      checking.balance -= 100
      await sync()
      expect((await cents('#carry')) === surplus - 10000, 'a atrasada não corrigiu a sobra')

      // O banco fora do ar não segura a sobra do mês seguinte, e o aviso diz que ele falta.
      bank.down = true
      await moveTo('2027-02-01T00:00:10-03:00')
      await visible('#month', 'Fevereiro')
      await visible('#carry-warning', 'falta ler um banco desde a virada')
      // Num mês ainda vazio, a sobra aparece do mesmo jeito.
      await visible('#empty-month', 'Nenhuma transação em fevereiro')
      await page.locator('#carry').waitFor()
      if (screenshots) await page.screenshot({ path: join(screenshots, 'month-turn-empty.png') })
      bank.down = false
      await sync()
      await page.locator('#carry-warning', { hasNotText: 'falta ler' }).waitFor({ timeout: 8000 })
    } finally {
      bank.down = false
      Object.assign(bank, before)
      checking.balance = balance
      await context.close()
      ;({ context, page } = main)
      await rm(turnProfile, { recursive: true, force: true })
    }
  })
  await check('sozinho, o app só lê o banco que mudou; o botão lê sempre', async () => {
    /** Abre o app como se o intervalo tivesse passado, e espera a sincronização que ele começa. */
    const openLater = async () => {
      await page.goto('about:blank')
      const helper = await context.newPage()
      await helper.goto(BASE + '/icon.svg')
      await helper.evaluate(
        () =>
          new Promise((resolve) => {
            indexedDB.open('open-financial').onsuccess = ({ target: { result: db } }) => {
              const tx = db.transaction('values', 'readwrite')
              const values = tx.objectStore('values')
              values.get('sync.last').onsuccess = ({ target: { result: last } }) =>
                // No mesmo mês: na primeira vez de cada um, o app lê tudo.
                values.put({ ...last, attemptedAt: last.attemptedAt - 20 * 60_000 }, 'sync.last')
              tx.oncomplete = () => {
                db.close()
                resolve()
              }
            }
          }),
      )
      await helper.close()
      await page.goto(BASE + '/')
      await visible('#sync-badge', 'Sincronizado agora')
    }
    await sync()
    const { reads } = bank
    bank.isQuiet = true
    bank.transactions.push(transaction('t-nova', 'checking', 0, -4, 'DEBIT', 'Doceria'))
    await openLater()
    expect(bank.reads === reads, 'leu o banco sem ele ter mudado')
    await page.goto(BASE + '/transactions')
    expect((await page.locator('.transaction', { hasText: 'Doceria' }).count()) === 0, 'mostrou o que não leu')
    bank.isQuiet = false
    await openLater()
    await page.goto(BASE + '/transactions')
    await visible('.transaction', 'Doceria')
    expect(bank.reads === reads + 1, 'leu o banco ' + (bank.reads - reads) + ' vezes')
    await sync()
    expect(bank.reads === reads + 2, 'o botão não leu o banco')
  })
  await check('os Ajustes dizem se a versão é a mais recente, e um toque atualiza sem perder dados', async () => {
    const versionFile = 'dist-e2e/version.json'
    const current = JSON.parse(built[versionFile])
    await page.goto(BASE + '/settings')
    await visible('#app-version', current.commit)
    await visible('#version-status', 'está na versão mais recente')
    // O site anuncia uma versão nova, e o service worker dela só chega depois.
    const next = { id: 'versao-nova', builtAt: current.builtAt + 60_000, commit: 'commit-novo' }
    await writeFile(versionFile, JSON.stringify(next))
    await page.goto(BASE + '/settings')
    await visible('#version-status', 'commit-novo')
    const changed = built['dist-e2e/sw.js'].replaceAll(current.id, next.id).replaceAll(current.commit, next.commit)
    expect(changed.includes(next.id) && changed.includes(next.commit), 'não achou a versão no service worker')
    await writeFile('dist-e2e/sw.js', changed)
    const { reads } = bank
    // A mudança do dono segura a versão antiga por alguns segundos, à espera de ir ao Drive. A tela
    // não pode ficar reconectando nesse tempo: a versão antiga nunca pararia.
    let connections = 0
    const countLive = (request) => {
      if (request.url().includes('/live/')) connections++
    }
    const saved = await page.evaluate(
      async (day) => {
        const commandId = crypto.randomUUID()
        const fields = {
          commandId,
          accountId: 'card',
          flow: 'out',
          amount: '5',
          day,
          description: 'Antes de atualizar',
        }
        return (await fetch('/transactions/manual', { method: 'POST', body: new URLSearchParams(fields) })).text()
      },
      daysAgo(1).slice(0, 10),
    )
    expect(!/Preencha|Nada foi guardado/.test(saved), 'não gravou a mudança do dono')
    page.on('request', countLive)
    await page.click('#update-app')
    await visible('#version-status', 'Atualizando')
    await visible('#app-version', 'commit-novo')
    page.off('request', countLive)
    expect(connections <= 3, 'a tela reconectou ' + connections + ' vezes durante a troca')
    await visible('#version-status', 'está na versão mais recente')
    // A versão nova pode ler o que a anterior não lia: sem um toque, e sem esperar os 15 minutos.
    for (let i = 0; i < 100 && bank.reads === reads; i++) await page.waitForTimeout(100)
    await visible('#sync-badge', 'Sincronizado agora')
    expect(bank.reads === reads + 1, 'leu o banco ' + (bank.reads - reads) + ' vezes')
    await page.goto(BASE + '/')
    await visible('.total', '4.321,09')
  })
  /** Publica uma versão nova do app, só com a identidade trocada, ou com o código em `code`. */
  const publish = async (id, code = built['dist-e2e/sw.js']) => {
    const current = JSON.parse(built['dist-e2e/version.json'])
    const next = { ...current, id, commit: 'commit-' + id }
    const changed = code.replaceAll(current.id, next.id).replaceAll(current.commit, next.commit)
    expect(changed.includes(next.id) && changed.includes(next.commit), 'não achou a versão no service worker')
    await writeFile('dist-e2e/sw.js', changed)
    await writeFile('dist-e2e/version.json', JSON.stringify(next))
    return next
  }
  const lookForUpdate = () =>
    page.evaluate(async () => void (await (await navigator.serviceWorker.getRegistration()).update()))
  const lastSync = () =>
    page.evaluate(
      () =>
        new Promise((resolve) => {
          indexedDB.open('open-financial').onsuccess = ({ target: { result: db } }) => {
            db.transaction('values').objectStore('values').get('sync.last').onsuccess = (event) => {
              db.close()
              resolve(event.target.result)
            }
          }
        }),
    )
  await check('uma versão nova espera a sincronização terminar', async () => {
    await page.goto(BASE + '/settings')
    const before = await lastSync()
    bank.delay = 250
    try {
      await startSync()
      await visible('#sync-badge', 'Sincronizando')
      const next = await publish('durante-a-sincronizacao')
      await lookForUpdate()
      await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.getRegistration()).waiting))
      expect((await lastSync()).unfinished, 'a sincronização acabou antes da versão nova: o teste não provou nada')
      await page.locator('#app-version', { hasText: next.commit }).waitFor({ timeout: 40_000 })
      const after = await lastSync()
      expect(after.finishedAt > before.finishedAt, 'a sincronização foi interrompida')
      expect(after.appVersion === before.appVersion, 'quem terminou foi a versão nova')
    } finally {
      bank.delay = 0
    }
    await visible('#sync-badge', 'Sincronizado agora')
  })
  await check('uma versão nova espera o dono fechar a folha, e o que ele digitou se guarda', async () => {
    await page.goto(BASE + '/transactions')
    await openSheet('Salário')
    const typed = 'Salário digitado antes'
    await page.fill('#sheet-name', typed)
    // Fora do campo, mas ainda com a folha aberta.
    await page.focus('#sheet-title')
    await page.evaluate(() => {
      window.sameDocument = true
      navigator.serviceWorker.addEventListener('controllerchange', () => (window.hasChanged = true))
    })
    const next = await publish('com-a-folha-aberta')
    await lookForUpdate()
    await page.waitForFunction(() => window.hasChanged, null, { timeout: 40_000 })
    const answer = await page.evaluate(async () => (await fetch('/settings')).text())
    expect(answer.includes(next.commit), 'a versão nova não assumiu')
    await page.waitForTimeout(1200)
    expect(await page.evaluate(() => window.sameDocument), 'recarregou com a folha aberta')
    expect((await page.inputValue('#sheet-name')) === typed, 'perdeu o que foi digitado')
    // A folha da versão antiga ainda se guarda pela nova. Fechada, a tela recarrega.
    await page.click('#details-choice button')
    await visible('#sheet-title', typed)
    expect(await page.evaluate(() => window.sameDocument), 'recarregou antes de a folha se fechar')
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !window.sameDocument)
    await visible('.transaction', typed)
  })
  await check('a tela de outra versão não recebe o conteúdo desta, e recarrega', async () => {
    await page.goto(BASE + '/settings')
    await visible('#version-status', 'está na versão mais recente')
    await page.evaluate(() => {
      window.sameDocument = true
      document.body.insertAdjacentHTML('beforeend', '<i data-signals="{version: \'outra\'}"></i>')
    })
    const answer = await page.evaluate(async () => {
      const body = JSON.stringify({ version: 'outra' })
      return (await fetch('/live/settings', { method: 'POST', body })).text()
    })
    expect(answer.includes('id="outdated"') && !answer.includes('sync-badge'), answer.slice(0, 200))
    await page.evaluate(() => document.getElementById('live').dispatchEvent(new CustomEvent('live')))
    await page.waitForFunction(() => !window.sameDocument)
  })
  await check('um formato novo do banco local preserva os dados', async () => {
    await page.goto(BASE + '/settings')
    const before = { events: await eventIds(), projection: await projection() }
    // Gera de verdade a versão seguinte, com um passo a mais no caminho do formato.
    const addStep = {
      name: 'add-format-step',
      enforce: 'pre',
      transform(code, id) {
        if (!id.endsWith('/src/data/db.ts')) return
        const start = code.indexOf('const FORMAT_STEPS')
        const end = code.indexOf('\n]', start)
        expect(start > 0 && end > start, 'não achou os passos do formato')
        const step = `(db, tx) => {
          db.createObjectStore('future')
          tx.objectStore('transactions').createIndex('byName', 'description')
        },`
        return code.slice(0, end) + '\n' + step + code.slice(end)
      },
    }
    const current = JSON.parse(built['dist-e2e/version.json'])
    const { output } = await build({
      logLevel: 'warn',
      plugins: [addStep, fixedClock],
      define: { APP_VERSION: JSON.stringify(current) },
      build: { write: false },
    })
    const next = await publish('formato-novo', output.find(({ fileName }) => fileName === 'sw.js').code)
    await lookForUpdate()
    await page.locator('#app-version', { hasText: next.commit }).waitFor({ timeout: 40_000 })
    const format = await page.evaluate(
      () =>
        new Promise((resolve) => {
          indexedDB.open('open-financial').onsuccess = ({ target: { result: db } }) => {
            const indexes = [...db.transaction('transactions').objectStore('transactions').indexNames]
            resolve({ version: db.version, stores: [...db.objectStoreNames], indexes })
            db.close()
          }
        }),
    )
    expect(format.version === 2 && format.stores.includes('future'), JSON.stringify(format))
    expect(format.indexes.includes('byName') && format.indexes.includes('byDay'), JSON.stringify(format))
    expect((await eventIds()) === before.events, 'o histórico mudou')
    expect((await projection()) === before.projection, 'as contas ou as transações mudaram')
    await page.goto(BASE + '/')
    await visible('.total', '4.321,09')
  })
  await check('no celular nenhuma tela rola para o lado', async () => {
    for (const path of [
      '/',
      '/transactions',
      '/transactions/recurring',
      '/budget',
      '/budget/plan',
      '/accounts',
      '/bills',
      '/bills?card=card',
      '/investments',
      '/tags',
      '/settings',
      '/about.html',
      '/pluggy.html',
      '/privacy.html',
      '/terms.html',
    ]) {
      await page.goto(BASE + path)
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      expect(extra <= 0, path + ' sobra ' + extra + ' px')
    }
  })
  await check('no computador a sincronização fica no pé do menu', async () => {
    await page.setViewportSize({ width: 1280, height: 860 })
    await page.goto(BASE + '/')
    const [menu, badge, content] = await Promise.all(
      ['nav[aria-label=Principal]', '#sync-badge', 'main'].map((selector) => page.locator(selector).boundingBox()),
    )
    // O menu é estreito: a primeira linha do badge cabe inteira nele, com o aviso e o estado mais compridos.
    const cut = await page.evaluate(() => {
      const row = document.querySelector('#sync-badge summary')
      const [line] = row.querySelectorAll('span span')
      const fits = (text, look) => {
        const copy = line.cloneNode()
        copy.textContent = text
        copy.className = 'whitespace-nowrap font-medium ' + look
        line.before(copy)
        const isInside = copy.getBoundingClientRect().right <= row.getBoundingClientRect().right
        copy.remove()
        return isInside
      }
      return [
        ['Configure o Pluggy', 'inline-block px-1'],
        ['Conectando ao Drive…', ''],
        ['Ainda não sincronizado', ''],
        ['Sincronizado há 59 min', ''],
      ].filter(([text, look]) => !fits(text, look))
    })
    expect(cut.length === 0, 'não cabe no menu: ' + cut.join())
    await page.setViewportSize({ width: 390, height: 844 })
    expect(badge.y > menu.height / 2 && content.x >= menu.x + menu.width, 'menu fora do lugar')
  })
  await check('privacidade e termos abrem pelos Ajustes e também sem o app', async () => {
    for (const [path, title] of [
      ['/about.html', 'Open Financial'],
      ['/pluggy.html', 'Como conectar os seus bancos'],
      ['/privacy.html', 'Política de privacidade'],
      ['/terms.html', 'Termos de serviço'],
    ]) {
      // Direto da hospedagem, como o Google lê: sem service worker e sem JavaScript.
      const source = await (await fetch(BASE + path)).text()
      expect(source.includes(`<h1>${title}</h1>`) && source.includes('href="/privacy.html"'), path + ' incompleta')
      expect(!source.includes('<script'), path + ' depende de JavaScript')
      await page.goto(BASE + '/settings')
      await page.click(`#about a[href="${path}"]`)
      await visible('h1', title)
    }
    // Quem está com a folha da chave aberta chega ao passo a passo por ela, e volta aos Ajustes.
    await page.goto(BASE + '/settings')
    await page.click('#change-key, #connect-pluggy')
    await page.click('dialog a[href="/pluggy.html"]')
    await page.click('main a[href="/settings"]')
    await page.locator('#settings').waitFor()
  })
  await check('CSP sem unsafe e página desconhecida', async () => {
    const [csp, status] = await page.evaluate(async () => [
      (await fetch('/')).headers.get('content-security-policy'),
      (await fetch('/nada')).status,
    ])
    expect(csp && !csp.includes('unsafe') && status === 404, csp + ' ' + status)
  })
  if (screenshots) {
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme })
      for (const [name, width, height, path] of [
        ['mobile', 390, 844, '/'],
        ['mobile-transactions', 390, 844, '/transactions'],
        ['mobile-recurring', 390, 844, '/transactions/recurring'],
        ['desktop-recurring', 1280, 860, '/transactions/recurring'],
        ['desktop', 1280, 860, '/'],
        ['mobile-settings', 390, 844, '/settings'],
        ['mobile-about', 390, 844, '/about.html'],
        ['mobile-pluggy', 390, 844, '/pluggy.html'],
        ['mobile-privacy', 390, 844, '/privacy.html'],
        ['desktop-terms', 1280, 860, '/terms.html'],
        ['mobile-tags', 390, 844, '/tags'],
        ['mobile-budget', 390, 844, '/budget'],
        ['desktop-budget', 1280, 860, '/budget'],
        ['mobile-plan', 390, 844, '/budget/plan'],
        ['desktop-plan', 1280, 860, '/budget/plan'],
        ['mobile-accounts', 390, 844, '/accounts'],
        ['mobile-bills', 390, 844, '/bills?card=card'],
        ['desktop-bills', 1280, 860, '/bills?card=card'],
        ['mobile-all-bills', 390, 844, '/bills'],
        ['desktop-all-bills', 1280, 860, '/bills'],
        ['mobile-investments', 390, 844, '/investments'],
        ['desktop-investments', 1280, 860, '/investments'],
        ['desktop-accounts', 1280, 860, '/accounts'],
        ['desktop-settings', 1280, 860, '/settings'],
        ['desktop-transactions', 1280, 860, '/transactions'],
      ]) {
        await page.setViewportSize({ width, height })
        await page.goto(BASE + path)
        await page.waitForTimeout(300)
        await page.screenshot({ path: join(screenshots, name + '-' + scheme + '.png'), fullPage: path === '/' })
      }
    }
    await page.setViewportSize({ width: 390, height: 844 })
  }
  await check('nenhum erro inesperado no console', async () => {
    const unexpected = problems.filter((text) => !/status of (400|404|500)/.test(text))
    expect(!unexpected.length, [...new Set(unexpected)].join(' || '))
  })
  // Fica por último: derruba a hospedagem, o Pluggy e a rede.
  await check('offline, tudo continua visível, até reabrindo o navegador', async () => {
    app.closeAllConnections()
    await new Promise((resolve) => app.close(resolve))
    await context.close()
    await openBrowser()
    await context.setOffline(true)
    await page.goto(BASE + '/')
    await visible('.total', '4.321,09')
    expect(
      (await page.evaluate(() => getComputedStyle(document.querySelector('header')).backgroundColor)) !==
        'rgba(0, 0, 0, 0)',
      'sem estilos',
    )
    expect(
      await page.evaluate(async () => {
        await document.fonts.ready
        return [...document.fonts].some((font) => font.family.includes('Archivo') && font.status === 'loaded')
      }),
      'a fonte não abriu sem rede',
    )
    await page.goto(BASE + '/transactions')
    await visible('.transaction', 'Salário')
    await createManual({ amount: '3', day: daysAgo(0).slice(0, 10), description: 'Água sem rede' })
    await page.goto(BASE + '/investments')
    await page.locator('#by-kind share-donut circle').first().waitFor()
    await page.goto(BASE + '/settings')
    await visible('#app-version', 'Versão de')
    await visible('#version-status', 'Não deu para conferir')
    await page.goto(BASE + '/privacy.html')
    await visible('h1', 'Política de privacidade')
  })
} finally {
  await context?.close().catch(() => {})
  app.close()
  pluggy.close()
  googleServer.close()
  // O teste da versão troca estes arquivos; sem devolver, a próxima execução começaria deles.
  for (const [path, content] of Object.entries(built)) await writeFile(path, content)
  for (const directory of [profile, otherProfile]) await rm(directory, { recursive: true, force: true })
}
const total = durations.reduce((sum, { seconds }) => sum + seconds, 0)
const slowest = durations.sort((a, b) => b.seconds - a.seconds).slice(0, 5)
console.log(`${durations.length} testes em ${total.toFixed(0)} s. Os mais demorados:`)
for (const { name, seconds } of slowest) console.log(`${seconds.toFixed(1).padStart(6)} s  ${name}`)
console.log(failures ? failures + ' falharam' : 'tudo passou')
process.exitCode = failures ? 1 : 0
