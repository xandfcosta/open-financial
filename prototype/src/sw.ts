import { handle } from '@hono/service-worker'
import { Hono } from 'hono'
import { html } from 'hono/html'
import { allEvents, database, increment, readValue, replaceEvents, writeValue } from './db.ts'
import { fakeEvents, project } from './events.ts'
import { type Credential, sync } from './pluggy.ts'
import { decrypt, encrypt, type Encrypted, lock, sessionKey, unlock } from './vault.ts'

declare const self: ServiceWorkerGlobalScope
const SHELL_CACHE = 'shell-2'
const SHELL_FILES = ['/', '/app.css', '/datastar.js', '/icon.svg', '/manifest.webmanifest', '/assets/index.js']
/** Muda a cada vez que o navegador acorda o service worker. */
const INSTANCE_ID = crypto.randomUUID()

const app = new Hono()
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
type Fragment = ReturnType<typeof html>

function streamFragments(fragments: AsyncIterable<Fragment>) {
  const encoder = new TextEncoder()
  let active = true
  return new Response(
    new ReadableStream({
      async start(controller) {
        try {
          for await (const fragment of fragments) {
            if (!active) return
            const lines = String(await fragment).split('\n').map((line) => 'data: elements ' + line)
            controller.enqueue(encoder.encode('event: datastar-patch-elements\n' + lines.join('\n') + '\n\n'))
          }
          controller.close()
        } catch (error) {
          if (active) controller.error(error)
        }
      },
      cancel() {
        active = false
      },
    }),
    { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' } },
  )
}

const counter = (total: number) => html`<output id="counter">${total}</output>`
const vaultStatus = (text: string) => html`<p id="vault-status">${text}</p>`

app.get('/app', async (c) => {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
  c.header('Content-Security-Policy', `default-src 'self'; script-src 'self' 'nonce-${nonce}'; connect-src 'self' https://api.pluggy.ai https://www.googleapis.com; object-src 'none'; base-uri 'none'; form-action 'self'`)
  c.header('Cache-Control', 'no-store')
  const unlocked = Boolean(await sessionKey())
  return c.html(html`<!doctype html>
<html lang="pt-BR" data-nonce="${nonce}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Protótipo de limites</title>
<link rel="stylesheet" href="/app.css"><link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/icon.svg">
<script type="module" src="/datastar.js" nonce="${nonce}"></script>
</head>
<body>
<h1>Protótipo de limites</h1>
<section data-signals="{sample_text: ''}">
<h2>Hono + Datastar</h2>
${counter((await readValue<number>('counter')) ?? 0)}
<button id="increment" data-on:click="@post('/app/counter')">Somar</button>
<input id="sample-text" data-bind:sample_text placeholder="Texto qualquer">
<button id="send-text" data-on:click="@post('/app/echo')">Enviar</button>
<p id="echo"></p>
<p>No navegador: <span id="local-text" data-text="$sample_text.toUpperCase()"></span></p>
</section>
<section>
<h2>SSE</h2>
<button id="start-progress" data-on:click="@get('/app/progress?steps=10&ms=200')">Progresso</button>
<button id="start-long-progress" data-on:click="@get('/app/progress?steps=60&ms=1000')">Um minuto</button>
<p id="progress">parado</p>
</section>
<section>
<h2>Cofre e Pluggy</h2>
${vaultStatus(unlocked ? 'aberto' : 'trancado')}
${location.hostname === 'localhost' ? html`<button id="dev-unlock" data-on:click="@post('/app/dev/unlock')">Usar o .env</button>` : ''}
<form id="vault-form" data-on:submit="@post('/app/vault', {contentType: 'form'})">
<label>Senha deste app <input type="password" name="password" minlength="12" required autocomplete="off"></label>
<button>Destrancar</button>
</form>
<form id="pluggy-form" data-on:submit="@post('/app/credential', {contentType: 'form'})">
<label>Client ID <input name="clientId" required autocomplete="off"></label>
<label>Client Secret <input type="password" name="clientSecret" required autocomplete="off"></label>
<label>Item ID <input name="itemId" required autocomplete="off"></label>
<button>Guardar cifrado</button>
</form>
<button id="lock" data-on:click="@post('/app/vault/lock')">Trancar</button>
<button id="sync-pluggy" data-on:click="@post('/app/pluggy')">Buscar no Pluggy</button>
<ul id="pluggy-log"></ul>
</section>
</body></html>`)
})

app.post('/app/counter', async (c) => c.html(counter(await increment('counter'))))
app.post('/app/echo', async (c) => {
  const signals = await c.req.json<{ sample_text: string }>()
  return c.html(html`<p id="echo">Recebido: ${signals.sample_text}</p>`)
})
app.get('/app/instance', (c) => c.json({ id: INSTANCE_ID }))

app.get('/app/progress', (c) => {
  const steps = Number(c.req.query('steps'))
  const ms = Number(c.req.query('ms'))
  return streamFragments(
    (async function* () {
      for (let i = 1; i <= steps; i++) {
        await sleep(ms)
        yield html`<p id="progress">${i} de ${steps}</p>`
      }
    })(),
  )
})

app.post('/app/vault', async (c) => {
  const password = (await c.req.formData()).get('password')
  if (typeof password !== 'string' || password.length < 12) return c.html(vaultStatus('a senha precisa de ao menos 12 caracteres'))
  return c.html(vaultStatus((await unlock(password)) ? 'aberto' : 'senha incorreta'))
})
// Só em desenvolvimento: usa os valores do .env, entregues pelo servidor local.
app.post('/app/dev/unlock', async (c) => {
  if (location.hostname !== 'localhost') return c.notFound()
  const response = await fetch('/dev/credentials').catch(() => null)
  if (!response?.ok) return c.html(vaultStatus('o servidor local não entregou o .env; rode pnpm manual'))
  const { password, ...credential } = (await response.json()) as Partial<Credential & { password: string }>
  if (!password || password.length < 12) return c.html(vaultStatus('preencha VAULT_PASSWORD no .env com ao menos 12 caracteres e reinicie o servidor'))
  if (!(await unlock(password))) return c.html(vaultStatus('a senha do .env não abre este cofre'))
  if (!credential.clientId || !credential.clientSecret || !credential.itemId) return c.html(vaultStatus('aberto; faltam dados do Pluggy no .env'))
  await writeValue('pluggy.credential', await encrypt((await sessionKey())!, JSON.stringify(credential)))
  return c.html(vaultStatus('aberto, com a credencial do .env'))
})
app.post('/app/vault/lock', async (c) => {
  await lock()
  return c.html(vaultStatus('trancado'))
})
app.post('/app/credential', async (c) => {
  const key = await sessionKey()
  if (!key) return c.html(vaultStatus('trancado: destranque antes de guardar'))
  const form = await c.req.formData()
  const field = (name: string) => String(form.get(name) ?? '').trim()
  const credential: Credential = { clientId: field('clientId'), clientSecret: field('clientSecret'), itemId: field('itemId') }
  await writeValue('pluggy.credential', await encrypt(key, JSON.stringify(credential)))
  return c.html(vaultStatus('aberto, com credencial guardada'))
})
app.post('/app/pluggy', async (c) => {
  const key = await sessionKey()
  const saved = await readValue<Encrypted>('pluggy.credential')
  if (!key || !saved) return c.html(html`<ul id="pluggy-log"><li class="error">Destranque o cofre e guarde a credencial.</li></ul>`)
  const credential = JSON.parse(await decrypt(key, saved)) as Credential
  return streamFragments(
    (async function* () {
      const lines: Fragment[] = [html`<li>Conectando…</li>`]
      const log = () => html`<ul id="pluggy-log">${lines}</ul>`
      yield log()
      try {
        for await (const text of sync(credential)) {
          lines.push(html`<li>${text}</li>`)
          yield log()
        }
        lines.push(html`<li>Concluído.</li>`)
      } catch (error) {
        lines.push(html`<li class="error">${(error as Error).message}</li>`)
      }
      yield log()
    })(),
  )
})

// Rotas de medição, chamadas só por limits.mjs.
// Grava e demora a responder: a janela em que uma morte faz o Datastar repetir o comando.
app.post('/app/measure/command', async (c) => {
  const id = c.req.query('id')
  const arrivals = await increment('arrivals:' + c.req.query('scenario'))
  if (id) await writeValue('command:' + id, true)
  else await increment('command-without-id')
  await sleep(arrivals === 1 ? 3000 : 0)
  return c.html(html`<p id="echo">comando concluído</p>`)
})
app.post('/app/measure/events', async (c) => {
  const timings: Record<string, number> = {}
  const measure = async <T>(name: string, run: () => T | Promise<T>) => {
    const startedAt = performance.now()
    const result = await run()
    timings[name] = Math.round(performance.now() - startedAt)
    return result
  }
  const fakes = fakeEvents(Number(c.req.query('count')))
  await measure('write', () => replaceEvents(fakes))
  const events = await measure('read', allEvents)
  const state = await measure('project', () => project(events))
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  const text = JSON.stringify(events)
  const encrypted = await measure('encrypt', () => encrypt(key, text))
  const decrypted = await measure('decrypt', () => decrypt(key, encrypted))
  await (await database()).clear('events')
  return c.json({ events: events.length, transactions: state.size, ...timings, jsonKB: Math.round(text.length / 1024), encryptedKB: Math.round(encrypted.data.byteLength / 1024), intact: decrypted === text })
})

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name !== SHELL_CACHE) await caches.delete(name)
      await self.clients.claim()
    })(),
  )
})

const respond = handle(app)
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (url.origin !== location.origin) return
  if (url.pathname === '/app' || url.pathname.startsWith('/app/')) return void respond(event)
  if (event.request.method === 'GET') event.respondWith(caches.match(url.pathname).then((cached) => cached ?? fetch(event.request)))
})