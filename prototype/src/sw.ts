import { handle } from '@hono/service-worker'
import { Hono } from 'hono'
import { html } from 'hono/html'
import { GOOGLE_CLIENT_ID } from './config.ts'
import { allEvents, database, deleteValue, increment, readValue, replaceEvents, writeValue } from './db.ts'
import { accountEmail, authorizationUrl, downloadFile, DRIVE_SCOPE, ensureFolder, listEventFiles, uploadEventFile } from './drive.ts'
import { fakeEvents, project } from './events.ts'
import { type Credential, sync } from './pluggy.ts'
import { decrypt, encrypt, type Encrypted, lock, openSealedFile, sealFile, sessionKey, unlock, vaultSalt } from './vault.ts'

declare const self: ServiceWorkerGlobalScope
const SHELL_CACHE = 'shell-3'
const SHELL_FILES = ['/', '/app.css', '/datastar.js', '/icon.svg', '/manifest.webmanifest', '/assets/index.js', '/assets/drive-callback.js']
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

/** Mostra cada linha assim que ela fica pronta e termina com o erro, se houver. */
function streamLog(id: string, messages: AsyncIterable<string>) {
  return streamFragments(
    (async function* () {
      const lines: Fragment[] = [html`<li>Conectando…</li>`]
      const log = () => html`<ul id="${id}">${lines}</ul>`
      yield log()
      try {
        for await (const text of messages) {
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
<section>
<h2>Google Drive</h2>
<p id="drive-status">${await driveStatus()}</p>
<p><a id="connect-drive" href="/app/drive/connect">Conectar Google Drive</a> · <a id="renew-drive" href="/app/drive/connect?silent=1">Renovar sem tela</a></p>
<button id="write-drive" data-on:click="@post('/app/drive/write')">Gravar um arquivo de teste</button>
<form id="drive-form" data-on:submit="@post('/app/drive/read', {contentType: 'form'})">
<label>Senha usada no aparelho que gravou <input type="password" name="drivePassword" required autocomplete="off"></label>
<button>Ler os arquivos</button>
</form>
<ul id="drive-log"></ul>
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
  return streamLog('pluggy-log', sync(credential))
})

type DriveAccess = { token: Encrypted; expiresAt: number }
const DRIVE_LOCKED = 'Destranque o cofre e conecte o Google Drive.'

async function driveToken() {
  const key = await sessionKey()
  const access = await readValue<DriveAccess>('drive.access')
  if (!key || !access || access.expiresAt < Date.now()) return
  return decrypt(key, access.token)
}
async function driveStatus() {
  const access = await readValue<DriveAccess>('drive.access')
  const notice = await readValue<string>('drive.notice')
  if (notice) return notice
  if (!access) return 'desconectado'
  const minutes = Math.floor((access.expiresAt - Date.now()) / 60_000)
  return minutes > 0 ? `conectado; o acesso vence em ${minutes} min` : 'o acesso venceu'
}

app.get('/app/drive/connect', async (c) => {
  const refuse = async (notice: string) => {
    await writeValue('drive.notice', notice)
    return c.redirect('/app')
  }
  if (!GOOGLE_CLIENT_ID) return refuse('falta preencher VITE_GOOGLE_CLIENT_ID no .env e rodar pnpm manual de novo')
  const key = await sessionKey()
  if (!key) return refuse('destranque o cofre antes de conectar')
  // Só a renovação indica a conta: conectar de novo continua permitindo trocá-la.
  const silent = c.req.query('silent') === '1'
  const savedAccount = silent ? await readValue<Encrypted>('drive.account') : undefined
  const account = savedAccount && (await decrypt(key, savedAccount))
  const state = crypto.randomUUID()
  await writeValue('drive.state', state)
  return c.redirect(authorizationUrl({ clientId: GOOGLE_CLIENT_ID, redirectUri: location.origin + '/drive', state, silent, account }))
})
app.get('/drive', (c) => {
  c.header('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'")
  c.header('Cache-Control', 'no-store')
  c.header('Referrer-Policy', 'no-referrer')
  return c.html(html`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Conectando…</title><link rel="icon" href="/icon.svg"><script type="module" src="/assets/drive-callback.js"></script></head><body><p>Conectando ao Google Drive…</p></body></html>`)
})
app.post('/app/drive/token', async (c) => {
  const answer = new URLSearchParams(await c.req.text())
  const expectedState = await readValue<string>('drive.state')
  await deleteValue('drive.state')
  const finish = async (notice: string) => {
    await writeValue('drive.notice', notice)
    return c.body(null, 204)
  }
  if (!expectedState || answer.get('state') !== expectedState) return finish('resposta do Google recusada: ela não corresponde ao pedido deste app')
  if (answer.has('error')) return finish(`o Google não liberou o acesso (${answer.get('error')})`)
  const token = answer.get('access_token')
  const key = await sessionKey()
  if (!token || !key) return finish('o cofre trancou durante o login; destranque e conecte de novo')
  if (!answer.get('scope')?.split(' ').includes(DRIVE_SCOPE)) return finish('a permissão do Drive não foi marcada na tela do Google')
  // Um minuto de folga, para o acesso não vencer no meio de um envio.
  const expiresAt = Date.now() + (Number(answer.get('expires_in')) - 60) * 1000
  await writeValue('drive.access', { token: await encrypt(key, token), expiresAt } satisfies DriveAccess)
  await deleteValue('drive.notice')
  // Sem o e-mail a conexão vale do mesmo jeito; só a renovação pode pedir a escolha da conta.
  const account = await accountEmail(token).catch(() => undefined)
  if (account) await writeValue('drive.account', await encrypt(key, account))
  else await deleteValue('drive.account')
  return c.body(null, 204)
})

async function* writeToDrive(token: string) {
  const key = await sessionKey()
  const salt = await vaultSalt()
  if (!key || !salt) throw new Error(DRIVE_LOCKED)
  const device = (await readValue<string>('device.id')) ?? crypto.randomUUID().slice(0, 8)
  await writeValue('device.id', device)
  const folderId = await ensureFolder(token)
  yield 'Pasta pronta'
  const name = `${device}-${String(await increment('drive.sequence')).padStart(6, '0')}.enc`
  const content = sealFile(salt, await encrypt(key, JSON.stringify(fakeEvents(1000))))
  const startedAt = performance.now()
  const sent = await uploadEventFile(token, folderId, name, content)
  yield `${name}: ${Math.round(content.length / 1024)} KB enviados em ${Math.round(performance.now() - startedAt)} ms`
  const files = await listEventFiles(token)
  yield `${files.length} arquivo(s) no Drive; o novo ${files.some((f) => f.id === sent.id) ? 'já aparece' : 'ainda não aparece'} na lista`
  const received = await downloadFile(token, sent.id)
  if (received.length !== content.length || received.some((byte, i) => byte !== content[i])) throw new Error('O arquivo voltou diferente do enviado')
  yield 'O arquivo voltou idêntico'
}
async function* readFromDrive(token: string, password: string) {
  const files = await listEventFiles(token)
  yield `${files.length} arquivo(s) no Drive`
  for (const file of files.slice(-5)) {
    const text = await openSealedFile(password, await downloadFile(token, file.id)).catch((error) => {
      if (error instanceof DOMException && error.name === 'OperationError') throw new Error(`${file.name}: senha incorreta ou arquivo adulterado`)
      throw error
    })
    yield `${file.name}: aberto, com ${(JSON.parse(text) as unknown[]).length} eventos`
  }
}
app.post('/app/drive/write', async (c) => {
  const token = await driveToken()
  if (!token) return c.html(html`<ul id="drive-log"><li class="error">${DRIVE_LOCKED}</li></ul>`)
  return streamLog('drive-log', writeToDrive(token))
})
app.post('/app/drive/read', async (c) => {
  const password = String((await c.req.formData()).get('drivePassword') ?? '')
  const token = await driveToken()
  if (!token) return c.html(html`<ul id="drive-log"><li class="error">${DRIVE_LOCKED}</li></ul>`)
  return streamLog('drive-log', readFromDrive(token, password))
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
  if (url.pathname === '/app' || url.pathname.startsWith('/app/') || url.pathname === '/drive') return void respond(event)
  if (event.request.method === 'GET') event.respondWith(caches.match(url.pathname).then((cached) => cached ?? fetch(event.request)))
})
