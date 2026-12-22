// Tenta quebrar o protótipo num Chromium real. Uso: pnpm limits [--slow]
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { serve } from './serve.mjs'

const PORT = 4199
const BASE = 'http://localhost:' + PORT
const profile = await mkdtemp(join(tmpdir(), 'of-limits-'))
const results = []
const problems = []
const server = await serve(PORT, 'dist-limits', { VAULT_PASSWORD: 'senha-inventada-para-teste', PLUGGY_CLIENT_ID: 'id-inventado', PLUGGY_CLIENT_SECRET: 'segredo-inventado', PLUGGY_ITEM_ID: 'item-inventado' })
let context
let page
let current = ''

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
function expect(condition, message) {
  if (!condition) throw new Error(message)
}
async function limit(name, run) {
  current = name
  const startedAt = Date.now()
  let result
  try {
    result = { ok: true, detail: await run() }
  } catch (error) {
    result = { ok: false, detail: error.message.split('\n')[0] }
  }
  results.push(result)
  const detail = typeof result.detail === 'string' ? result.detail : JSON.stringify(result.detail)
  console.log(`${result.ok ? 'OK   ' : 'FALHA'} ${name} (${Date.now() - startedAt} ms): ${detail}`)
}
function watch(target) {
  target.on('console', (m) => m.type() === 'error' && problems.push(`[${current}] ${m.text()} ${m.location().url}`))
  target.on('pageerror', (error) => problems.push(`[${current}] pageerror: ${error.message}`))
}
/** Descarta do console os erros que o próprio teste provocou. */
function forgetProblems(fragment) {
  const remaining = problems.filter((p) => !p.includes(fragment))
  problems.splice(0, problems.length, ...remaining)
}
async function openBrowser() {
  context = await chromium.launchPersistentContext(profile, { executablePath: '/usr/bin/chromium', headless: true })
  page = context.pages()[0] ?? (await context.newPage())
  watch(page)
}
async function killServiceWorker() {
  const cdp = await context.newCDPSession(page)
  await cdp.send('ServiceWorker.enable')
  await cdp.send('ServiceWorker.stopAllWorkers')
  await cdp.detach()
  await sleep(300)
}
const instanceId = () => page.evaluate(() => fetch('/app/instance').then((r) => r.json()).then((body) => body.id))
const textOf = (selector) => page.locator(selector).textContent()
const waitForText = (selector, fragment, timeout = 10_000) =>
  page.waitForFunction(([s, f]) => document.querySelector(s)?.textContent.includes(f), [selector, fragment], { timeout })
/** Lê chaves da store `values` direto do IndexedDB. */
const storedValues = (keys) =>
  page.evaluate(async (wanted) => {
    const db = await new Promise((resolve) => { const r = indexedDB.open('prototype'); r.onsuccess = () => resolve(r.result) })
    const store = db.transaction('values').objectStore('values')
    const read = (key) => new Promise((resolve) => { const r = store.get(key); r.onsuccess = () => resolve(r.result) })
    const values = {}
    for (const key of wanted) values[key] = await read(key)
    db.close()
    return values
  }, keys)
/** Lê um SSE na página e devolve quando cada pedaço chegou. */
const readStream = (path) =>
  page.evaluate(async (url) => {
    const startedAt = performance.now()
    const arrivals = []
    try {
      const reader = (await fetch(url)).body.getReader()
      for (;;) {
        const { done } = await reader.read()
        if (done) return { arrivals, complete: true }
        arrivals.push(Math.round(performance.now() - startedAt))
      }
    } catch (error) {
      return { arrivals, complete: false, error: error.message }
    }
  }, path)

try {
  await openBrowser()

  await limit('primeiro acesso instala e abre', async () => {
    await page.goto(BASE + '/')
    await page.waitForURL('**/app')
    await page.locator('#increment').waitFor()
    return 'a tela veio do service worker'
  })
  await limit('@post altera a tela e grava', async () => {
    await page.click('#increment')
    await waitForText('#counter', '1')
    return 'contador em 1'
  })
  await limit('signals chegam no corpo e o texto é escapado', async () => {
    await page.fill('#sample-text', '<img src=x onerror=alert(1)>')
    await page.click('#send-text')
    await waitForText('#echo', '<img src=x')
    expect((await page.locator('#echo img').count()) === 0, 'o HTML foi interpretado')
    expect((await textOf('#local-text')).startsWith('<IMG'), 'a expressão local não rodou')
    return 'sem injeção; expressão local funciona'
  })
  await limit('CSP sem unsafe-eval', async () => {
    const csp = await page.evaluate(() => fetch('/app').then((r) => r.headers.get('content-security-policy')))
    expect(csp && !csp.includes('unsafe'), 'CSP frouxa: ' + csp)
    const blocked = await page.evaluate(() => { const s = document.createElement('script'); s.textContent = 'window.__injected = 1'; document.body.append(s); return !window.__injected })
    expect(blocked, 'script sem nonce rodou')
    forgetProblems('inline script')
    return 'script sem nonce foi barrado'
  })
  await limit('SSE chega aos poucos', async () => {
    const stream = await readStream('/app/progress?steps=10&ms=200')
    expect(stream.complete && stream.arrivals.length === 10, JSON.stringify(stream))
    expect(stream.arrivals[0] < 600 && stream.arrivals[9] - stream.arrivals[0] > 1500, 'veio tudo junto: ' + stream.arrivals)
    return 'chegadas em ms: ' + stream.arrivals.join(', ')
  })
  await limit('Datastar aplica o SSE na tela', async () => {
    await page.click('#start-progress')
    await waitForText('#progress', '3 de 10')
    await waitForText('#progress', '10 de 10')
    return 'passou por 3 de 10 e terminou'
  })
  await limit('esconder a tela não recomeça o SSE com openWhenHidden', async () => {
    const setHidden = (hidden) => page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { value, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
    const stepAfterHiding = async (button, fragment) => {
      await page.click(button)
      await waitForText('#progress', fragment)
      await setHidden(true)
      await sleep(1500)
      await setHidden(false)
      await sleep(300)
      return parseInt(await textOf('#progress'))
    }
    const byDefault = await stepAfterHiding('#start-progress', '5 de 10')
    await waitForText('#progress', '10 de 10')
    const keptOpen = await stepAfterHiding('#start-long-progress', '3 de 60')
    await page.reload()
    expect(byDefault < 5 && keptOpen >= 4, JSON.stringify({ byDefault, keptOpen }))
    return `por padrão voltou ao passo ${byDefault}; com a opção seguiu no ${keptOpen}`
  })
  await limit('service worker morto acorda sozinho', async () => {
    const before = await instanceId()
    await killServiceWorker()
    await page.click('#increment')
    await waitForText('#counter', '2')
    expect((await instanceId()) !== before, 'o service worker não chegou a morrer')
    return 'nova instância, contador preservado'
  })
  await limit('service worker morto no meio do SSE', async () => {
    await page.reload()
    await page.locator('#start-progress').waitFor()
    await page.click('#start-progress')
    await waitForText('#progress', '3 de 10')
    await killServiceWorker()
    const seen = []
    for (let i = 0; i < 40; i++) {
      const text = await textOf('#progress')
      if (text !== seen.at(-1)) seen.push(text)
      if (text === '10 de 10') break
      await sleep(150)
    }
    expect(seen.at(-1) === '10 de 10', 'parou em ' + seen.at(-1))
    return 'depois da morte a tela mostrou: ' + seen.join(' | ')
  })
  forgetProblems('net::ERR_FAILED')
  await limit('@post interrompido é repetido pelo Datastar', async () => {
    const interrupt = async (scenario, query) => {
      await page.evaluate(([s, q]) => {
        document.querySelector('#interrupted')?.remove()
        document.querySelector('#echo').textContent = ''
        const button = document.createElement('button')
        button.id = 'interrupted'
        button.setAttribute('data-on:click', `@post('/app/measure/command?scenario=${s}${q}')`)
        document.body.append(button)
      }, [scenario, query])
      await sleep(200)
      await page.evaluate(() => document.querySelector('#interrupted').click())
      await sleep(800)
      await killServiceWorker()
      await waitForText('#echo', 'concluído', 8000)
    }
    await interrupt('without-id', '')
    await interrupt('with-id', '&id=abc')
    const values = await storedValues(['arrivals:without-id', 'command-without-id', 'arrivals:with-id', 'command:abc'])
    forgetProblems('net::ERR_FAILED')
    expect(values['command:abc'], JSON.stringify(values))
    return values
  })
  await limit('duas abas gravando juntas não perdem escrita', async () => {
    const other = await context.newPage()
    watch(other)
    await other.goto(BASE + '/app')
    const before = Number(await other.locator('#counter').textContent())
    const batch = () => Promise.all(Array.from({ length: 50 }, () => fetch('/app/counter', { method: 'POST' }))).then(() => 1)
    await Promise.all([page.evaluate(batch), other.evaluate(batch)])
    await other.reload()
    const added = Number(await other.locator('#counter').textContent()) - before
    await other.close()
    expect(added === 100, `esperava 100, somou ${added}`)
    return '100 de 100'
  })
  await limit('cofre cria, recusa senha errada e resiste à morte', async () => {
    const password = 'senha-inventada-para-teste'
    const tryPassword = async (value) => { await page.fill('[name=password]', value); await page.click('#vault-form button') }
    const startedAt = Date.now()
    await tryPassword(password)
    await waitForText('#vault-status', 'aberto')
    const createdIn = Date.now() - startedAt
    await page.fill('[name=clientId]', '00000000-0000-4000-8000-000000000000')
    await page.fill('[name=clientSecret]', 'segredo-inventado')
    await page.fill('[name=itemId]', '00000000-0000-4000-8000-000000000001')
    await page.click('#pluggy-form button')
    await waitForText('#vault-status', 'credencial guardada')
    await killServiceWorker()
    await page.reload()
    await waitForText('#vault-status', 'aberto')
    await page.click('#lock')
    await waitForText('#vault-status', 'trancado')
    await tryPassword('outra-senha-errada')
    await waitForText('#vault-status', 'incorreta')
    await tryPassword(password)
    await waitForText('#vault-status', 'aberto')
    return `criado em ${createdIn} ms; chave usável depois da morte`
  })
  await limit('.env abre o cofre e só a própria página o lê', async () => {
    await page.click('#lock')
    await waitForText('#vault-status', 'trancado')
    await page.click('#dev-unlock')
    await waitForText('#vault-status', 'credencial do .env')
    const outside = await fetch(BASE + '/dev/credentials')
    const crossSite = await fetch(BASE + '/dev/credentials', { headers: { 'Sec-Fetch-Site': 'cross-site' } })
    expect(outside.status === 403 && crossSite.status === 403, 'o servidor entregou o .env a quem não devia')
    return 'aberto com um clique; pedido de fora recebeu 403'
  })
  await limit('credencial não fica legível no IndexedDB', async () => {
    const found = await page.evaluate(async () => {
      const db = await new Promise((resolve) => { const r = indexedDB.open('prototype'); r.onsuccess = () => resolve(r.result) })
      const store = db.transaction('values').objectStore('values')
      const read = (key) => new Promise((resolve) => { const r = store.get(key); r.onsuccess = () => resolve(r.result) })
      const credential = await read('pluggy.credential')
      const session = await read('vault.session')
      db.close()
      const exportable = await crypto.subtle.exportKey('raw', session.key).then(() => true, () => false)
      return { readable: new TextDecoder().decode(credential.data).includes('segredo-inventado'), exportable }
    })
    expect(!found.readable && !found.exportable, JSON.stringify(found))
    return 'cifrada, e a chave não se exporta'
  })
  await limit('Pluggy responde ao service worker', async () => {
    await page.click('#sync-pluggy')
    await waitForText('#pluggy-log', 'O Pluggy respondeu', 30_000)
    return 'credencial falsa: ' + (await textOf('#pluggy-log .error'))
  })
  await limit('login do Drive guarda o acesso cifrado e limpa a URL', async () => {
    let request
    let answer = {}
    await context.route('https://accounts.google.com/**', (route) => {
      request = new URL(route.request().url()).searchParams
      const hash = new URLSearchParams({ access_token: 'token-inventado', expires_in: '3599', scope: request.get('scope'), state: request.get('state'), ...answer })
      return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(request.get('redirect_uri') + '#' + hash)})</script>` })
    })
    const connect = async (selector, expected) => {
      await page.click(selector)
      await page.waitForURL('**/app')
      await waitForText('#drive-status', expected)
    }
    answer = { state: 'forjado' }
    await connect('#connect-drive', 'recusada')
    answer = { scope: 'openid' }
    await connect('#connect-drive', 'não foi marcada')
    answer = { error: 'interaction_required' }
    await connect('#renew-drive', 'interaction_required')
    expect(request.get('prompt') === 'none', 'a renovação não pediu prompt=none')
    answer = {}
    await connect('#connect-drive', 'conectado')
    expect(request.get('scope') === 'https://www.googleapis.com/auth/drive.file', 'permissão larga demais: ' + request.get('scope'))
    expect(!page.url().includes('token'), 'o token ficou na URL')
    const readable = await page.evaluate(async () => {
      const db = await new Promise((resolve) => { const r = indexedDB.open('prototype'); r.onsuccess = () => resolve(r.result) })
      const access = await new Promise((resolve) => { const r = db.transaction('values').objectStore('values').get('drive.access'); r.onsuccess = () => resolve(r.result) })
      db.close()
      return new TextDecoder().decode(access.token.data).includes('token-inventado')
    })
    expect(!readable, 'o token está legível')
    return 'recusou resposta forjada e permissão ausente'
  })
  await limit('Drive recusa token inválido com mensagem clara', async () => {
    await page.click('#write-drive')
    await waitForText('#drive-log', 'Conecte de novo', 30_000)
    return textOf('#drive-log .error')
  })
  await limit('recarregar ignorando o cache', async () => {
    const cdp = await context.newCDPSession(page)
    await cdp.send('Page.reload', { ignoreCache: true })
    await sleep(3000)
    await page.locator('#increment').waitFor({ timeout: 5000 })
    return 'voltou para a tela'
  })
  for (const count of [10_000, 50_000, 100_000])
    await limit(`${count} eventos`, () => page.evaluate((n) => fetch('/app/measure/events?count=' + n, { method: 'POST' }).then((r) => r.json()), count))
  await limit('armazenamento persistente', () =>
    page.evaluate(async () => ({ granted: await navigator.storage.persist(), quotaMB: Math.round((await navigator.storage.estimate()).quota / 1e6) })))

  if (process.argv.includes('--slow')) {
    await limit('SSE com 45 s de silêncio', async () => {
      const stream = await readStream('/app/progress?steps=2&ms=45000')
      expect(stream.complete, JSON.stringify(stream))
      return 'chegadas em ms: ' + stream.arrivals.join(', ')
    })
    await limit('SSE por seis minutos', async () => {
      const stream = await readStream('/app/progress?steps=36&ms=10000')
      expect(stream.complete, JSON.stringify(stream))
      return { chunks: stream.arrivals.length, lastMs: stream.arrivals.at(-1) }
    })
  }

  // Fica por último: derruba a hospedagem e a rede.
  await limit('offline: recarrega, grava e reabre o navegador', async () => {
    const before = Number(await textOf('#counter'))
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    await context.setOffline(true)
    await killServiceWorker()
    await page.reload()
    await page.click('#increment')
    await waitForText('#counter', String(before + 1))
    await context.close()
    await openBrowser()
    await context.setOffline(true)
    await page.goto(BASE + '/app')
    expect(Number(await textOf('#counter')) === before + 1, 'o contador se perdeu')
    await page.goto(BASE + '/')
    await page.waitForURL('**/app')
    return 'funciona sem rede nem hospedagem, inclusive após reabrir'
  })
  await limit('nenhum erro inesperado no console', async () => {
    const unexpected = problems.filter((p) => !/status of 40[0-9]/.test(p))
    expect(!unexpected.length, [...new Set(unexpected)].join(' || '))
    return 'limpo'
  })
} finally {
  await context?.close().catch(() => {})
  server.close()
  await rm(profile, { recursive: true, force: true })
}
const failures = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failures} de ${results.length} passaram`)
process.exitCode = failures ? 1 : 0
