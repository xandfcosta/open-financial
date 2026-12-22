// Tenta quebrar o protótipo num Chromium real. Uso: pnpm limites [--demorado]
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { servir } from './servir.mjs'

const PORTA = 4199
const BASE = 'http://localhost:' + PORTA
const perfil = await mkdtemp(join(tmpdir(), 'of-limites-'))
const resultados = []
const problemas = []
let servidor = await servir(PORTA)
let ctx
let pagina

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms))
function exigir(condicao, mensagem) {
  if (!condicao) throw new Error(mensagem)
}
let atual = ''
async function limite(nome, f) {
  atual = nome
  const t = Date.now()
  try {
    resultados.push({ ok: true, nome, detalhe: await f() })
  } catch (e) {
    resultados.push({ ok: false, nome, detalhe: e.message.split('\n')[0] })
  }
  const r = resultados.at(-1)
  console.log(`${r.ok ? 'OK   ' : 'FALHA'} ${nome} (${Date.now() - t} ms): ${typeof r.detalhe === 'string' ? r.detalhe : JSON.stringify(r.detalhe)}`)
}
/** Descarta do console os erros que o próprio teste provocou. */
function esquecerProblemas(trecho) {
  const restantes = problemas.filter((p) => !p.includes(trecho))
  problemas.splice(0, problemas.length, ...restantes)
}
async function abrirNavegador() {
  ctx = await chromium.launchPersistentContext(perfil, { executablePath: '/usr/bin/chromium', headless: true })
  pagina = ctx.pages()[0] ?? (await ctx.newPage())
  vigiar(pagina)
}
function vigiar(p) {
  p.on('console', (m) => m.type() === 'error' && problemas.push(`[${atual}] ${m.text()} ${m.location().url}`))
  p.on('pageerror', (e) => problemas.push('pageerror: ' + e.message))
}
async function matarSW() {
  const cdp = await ctx.newCDPSession(pagina)
  await cdp.send('ServiceWorker.enable')
  await cdp.send('ServiceWorker.stopAllWorkers')
  await cdp.detach()
  await espera(300)
}
const vida = () => pagina.evaluate(() => fetch('/app/vida').then((r) => r.json()).then((j) => j.vida))
const texto = (seletor) => pagina.locator(seletor).textContent()
const aguardarTexto = (seletor, trecho, timeout = 10_000) =>
  pagina.waitForFunction(([s, t]) => document.querySelector(s)?.textContent.includes(t), [seletor, trecho], { timeout })
/** Lê um SSE na página e devolve quando cada pedaço chegou. */
const lerStream = (url) =>
  pagina.evaluate(async (u) => {
    const t0 = performance.now()
    const chegadas = []
    try {
      const leitor = (await fetch(u)).body.getReader()
      for (;;) {
        const { done } = await leitor.read()
        if (done) return { chegadas, completo: true }
        chegadas.push(Math.round(performance.now() - t0))
      }
    } catch (e) {
      return { chegadas, completo: false, erro: e.message }
    }
  }, url)

try {
  await abrirNavegador()

  await limite('primeiro acesso instala e abre', async () => {
    await pagina.goto(BASE + '/')
    await pagina.waitForURL('**/app')
    await pagina.locator('#somar').waitFor()
    return 'a tela veio do service worker'
  })
  await limite('@post altera a tela e grava', async () => {
    await pagina.click('#somar')
    await aguardarTexto('#contador', '1')
    return 'contador em 1'
  })
  await limite('signals chegam no corpo e o texto é escapado', async () => {
    await pagina.fill('#nome', '<img src=x onerror=alert(1)>')
    await pagina.click('#saudar')
    await aguardarTexto('#eco', '<img src=x')
    exigir((await pagina.locator('#eco img').count()) === 0, 'o HTML foi interpretado')
    exigir((await texto('#local')).startsWith('<IMG'), 'a expressão local não rodou')
    return 'sem injeção; expressão local funciona'
  })
  await limite('CSP sem unsafe-eval', async () => {
    const csp = await pagina.evaluate(() => fetch('/app').then((r) => r.headers.get('content-security-policy')))
    exigir(csp && !csp.includes('unsafe'), 'CSP frouxa: ' + csp)
    const bloqueado = await pagina.evaluate(() => { const s = document.createElement('script'); s.textContent = 'window.__invadiu = 1'; document.body.append(s); return !window.__invadiu })
    exigir(bloqueado, 'script sem nonce rodou')
    esquecerProblemas('inline script')
    return 'script sem nonce foi barrado'
  })
  await limite('SSE chega aos poucos', async () => {
    const r = await lerStream('/app/progresso?passos=10&ms=200')
    exigir(r.completo && r.chegadas.length === 10, JSON.stringify(r))
    exigir(r.chegadas[0] < 600 && r.chegadas[9] - r.chegadas[0] > 1500, 'veio tudo junto: ' + r.chegadas)
    return 'chegadas em ms: ' + r.chegadas.join(', ')
  })
  await limite('Datastar aplica o SSE na tela', async () => {
    await pagina.click('#progresso-iniciar')
    await aguardarTexto('#progresso', '3 de 10')
    await aguardarTexto('#progresso', '10 de 10')
    return 'passou por 3 de 10 e terminou'
  })
  await limite('service worker morto acorda sozinho', async () => {
    const antes = await vida()
    await matarSW()
    await pagina.click('#somar')
    await aguardarTexto('#contador', '2')
    exigir((await vida()) !== antes, 'o service worker não chegou a morrer')
    return 'nova instância, contador preservado'
  })
  await limite('service worker morto no meio do SSE', async () => {
    await pagina.reload()
    await pagina.locator('#progresso-iniciar').waitFor()
    await pagina.click('#progresso-iniciar')
    await aguardarTexto('#progresso', '3 de 10')
    await matarSW()
    const vistos = []
    for (let i = 0; i < 40; i++) {
      const t = await texto('#progresso')
      if (t !== vistos.at(-1)) vistos.push(t)
      if (t === '10 de 10') break
      await espera(150)
    }
    return 'depois da morte a tela mostrou: ' + vistos.join(' | ')
  })
  esquecerProblemas('net::ERR_FAILED')
  await limite('@post interrompido é repetido pelo Datastar', async () => {
    const disparar = async (caso, query) => {
      await pagina.evaluate(([c, q]) => {
        document.querySelector('#disparo')?.remove()
        document.querySelector('#eco').textContent = ''
        const b = document.createElement('button')
        b.id = 'disparo'
        b.setAttribute('data-on:click', `@post('/app/medir/comando?caso=${c}${q}')`)
        document.body.append(b)
      }, [caso, query])
      await espera(200)
      await pagina.evaluate(() => document.querySelector('#disparo').click())
      await espera(800)
      await matarSW()
      await aguardarTexto('#eco', 'concluído', 8000).catch(() => {})
    }
    await disparar('sem-id', '')
    await disparar('com-id', '&id=abc')
    const r = await pagina.evaluate(async () => {
      const db = await new Promise((ok) => { const p = indexedDB.open('prototipo'); p.onsuccess = () => ok(p.result) })
      const s = db.transaction('chaves').objectStore('chaves')
      const pegar = (k) => new Promise((ok) => { const p = s.get(k); p.onsuccess = () => ok(p.result) })
      const v = { chegadasSemId: await pegar('chegadas:sem-id'), gravacoesSemId: await pegar('comando-sem-id'), chegadasComId: await pegar('chegadas:com-id'), gravadoComId: await pegar('comando:abc') }
      db.close()
      return v
    })
    esquecerProblemas('net::ERR_FAILED')
    exigir(r.chegadasSemId >= 1 && r.gravadoComId, JSON.stringify(r))
    return r
  })
  await limite('duas abas gravando juntas não perdem escrita', async () => {
    const outra = await ctx.newPage()
    vigiar(outra)
    await outra.goto(BASE + '/app')
    const antes = Number(await outra.locator('#contador').textContent())
    const lote = () => Promise.all(Array.from({ length: 50 }, () => fetch('/app/contador', { method: 'POST' })))
    await Promise.all([pagina.evaluate(`(${lote})().then(() => 1)`), outra.evaluate(`(${lote})().then(() => 1)`)])
    await outra.reload()
    const depois = Number(await outra.locator('#contador').textContent())
    await outra.close()
    exigir(depois - antes === 100, `esperava 100, somou ${depois - antes}`)
    return '100 de 100'
  })
  await limite('cofre cria, recusa senha errada e resiste à morte', async () => {
    const senha = 'senha-inventada-para-teste'
    const tentar = async (s) => { await pagina.fill('[name=senha]', s); await pagina.click('#form-cofre button') }
    const t = Date.now()
    await tentar(senha)
    await aguardarTexto('#cofre-estado', 'aberto')
    const criou = Date.now() - t
    for (const [k, v] of [['clientId', '00000000-0000-4000-8000-000000000000'], ['clientSecret', 'segredo-inventado'], ['itemId', '00000000-0000-4000-8000-000000000001']]) await pagina.fill(`[name=${k}]`, v)
    await pagina.click('#form-pluggy button')
    await aguardarTexto('#cofre-estado', 'credencial guardada')
    await matarSW()
    await pagina.reload()
    await aguardarTexto('#cofre-estado', 'aberto')
    await pagina.click('#trancar')
    await aguardarTexto('#cofre-estado', 'trancado')
    await tentar('outra-senha-errada')
    await aguardarTexto('#cofre-estado', 'incorreta')
    await tentar(senha)
    await aguardarTexto('#cofre-estado', 'aberto')
    return `criado em ${criou} ms; chave usável depois da morte`
  })
  await limite('credencial não fica legível no IndexedDB', async () => {
    const achou = await pagina.evaluate(async () => {
      const db = await new Promise((ok, erro) => { const r = indexedDB.open('prototipo'); r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error) })
      const s = db.transaction('chaves').objectStore('chaves')
      const pegar = (k) => new Promise((ok) => { const r = s.get(k); r.onsuccess = () => ok(r.result) })
      const [cred, sessao] = [await pegar('pluggy'), await pegar('cofre.sessao')]
      db.close()
      const exportou = await crypto.subtle.exportKey('raw', sessao.chave).then(() => true, () => false)
      return { claro: new TextDecoder().decode(cred.dados).includes('segredo-inventado'), exportou }
    })
    exigir(!achou.claro && !achou.exportou, JSON.stringify(achou))
    return 'cifrada, e a chave não se exporta'
  })
  await limite('Pluggy responde ao service worker', async () => {
    await pagina.click('#sincronizar')
    await aguardarTexto('#pluggy', 'O Pluggy respondeu', 30_000)
    return 'credencial falsa: ' + (await texto('#pluggy .erro'))
  })
  await limite('recarregar ignorando o cache', async () => {
    const cdp = await ctx.newCDPSession(pagina)
    await cdp.send('Page.reload', { ignoreCache: true })
    await espera(3000)
    await pagina.locator('#somar').waitFor({ timeout: 5000 })
    return 'voltou para a tela'
  })
  for (const n of [10_000, 50_000, 100_000])
    await limite(`${n} eventos`, () => pagina.evaluate((q) => fetch('/app/medir/eventos?n=' + q, { method: 'POST' }).then((r) => r.json()), n))
  await limite('armazenamento persistente', () =>
    pagina.evaluate(async () => ({ concedido: await navigator.storage.persist(), cotaMB: Math.round((await navigator.storage.estimate()).quota / 1e6) })))

  if (process.argv.includes('--demorado')) {
    await limite('SSE com 45 s de silêncio', async () => {
      const r = await lerStream('/app/progresso?passos=2&ms=45000')
      exigir(r.completo, JSON.stringify(r))
      return 'chegadas em ms: ' + r.chegadas.join(', ')
    })
    await limite('SSE por seis minutos', async () => {
      const r = await lerStream('/app/progresso?passos=36&ms=10000')
      return { completo: r.completo, pedacos: r.chegadas.length, ultimoMs: r.chegadas.at(-1), erro: r.erro }
    })
  }

  // Fica por último: derruba a hospedagem e a rede.
  await limite('offline: recarrega, grava e reabre o navegador', async () => {
    const antes = Number(await texto('#contador'))
    servidor.closeAllConnections()
    await new Promise((ok) => servidor.close(ok))
    await ctx.setOffline(true)
    await matarSW()
    await pagina.reload()
    await pagina.click('#somar')
    await aguardarTexto('#contador', String(antes + 1))
    await ctx.close()
    await abrirNavegador()
    await ctx.setOffline(true)
    await pagina.goto(BASE + '/app')
    exigir(Number(await texto('#contador')) === antes + 1, 'o contador se perdeu')
    await pagina.goto(BASE + '/')
    await pagina.waitForURL('**/app')
    return 'funciona sem rede nem hospedagem, inclusive após reabrir'
  })
  await limite('nenhum erro inesperado no console', async () => {
    const outros = problemas.filter((p) => !/status of 40[0-9]/.test(p))
    exigir(!outros.length, [...new Set(outros)].join(' || '))
    return 'limpo'
  })
} finally {
  await ctx?.close().catch(() => {})
  servidor.close()
  await rm(perfil, { recursive: true, force: true })
}
const falhas = resultados.filter((r) => !r.ok).length
console.log(`\n${resultados.length - falhas} de ${resultados.length} passaram`)
process.exitCode = falhas ? 1 : 0
