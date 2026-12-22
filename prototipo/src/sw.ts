import { handle } from '@hono/service-worker'
import { Hono } from 'hono'
import { html } from 'hono/html'
import { banco, gravar, ler, semear, somar, todosEventos } from './banco.ts'
import { chaveAberta, cifrar, type Cifrado, decifrar, destrancar, trancar } from './cofre.ts'
import { inventar, projetar } from './eventos.ts'
import { type Credencial, sincronizar } from './pluggy.ts'

declare const self: ServiceWorkerGlobalScope
const CASCA = 'casca-1'
const ESTATICOS = ['/', '/app.css', '/datastar.js', '/icone.svg', '/manifest.webmanifest', '/assets/index.js']
/** Muda a cada vez que o navegador acorda o service worker. */
const VIDA = crypto.randomUUID()

const app = new Hono()
const pausa = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
type Pedaco = ReturnType<typeof html>

function sse(passos: AsyncIterable<Pedaco>) {
  const te = new TextEncoder()
  let ativo = true
  return new Response(
    new ReadableStream({
      async start(c) {
        try {
          for await (const p of passos) {
            if (!ativo) return
            const linhas = String(await p).split('\n').map((l) => 'data: elements ' + l)
            c.enqueue(te.encode('event: datastar-patch-elements\n' + linhas.join('\n') + '\n\n'))
          }
          c.close()
        } catch (e) {
          if (ativo) c.error(e)
        }
      },
      cancel() {
        ativo = false
      },
    }),
    { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' } },
  )
}

const contador = (n: number) => html`<output id="contador">${n}</output>`
const estadoCofre = (texto: string) => html`<p id="cofre-estado">${texto}</p>`

app.get('/app', async (c) => {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
  c.header('Content-Security-Policy', `default-src 'self'; script-src 'self' 'nonce-${nonce}'; connect-src 'self' https://api.pluggy.ai https://www.googleapis.com; object-src 'none'; base-uri 'none'; form-action 'self'`)
  c.header('Cache-Control', 'no-store')
  const aberto = Boolean(await chaveAberta())
  return c.html(html`<!doctype html>
<html lang="pt-BR" data-nonce="${nonce}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Protótipo de limites</title>
<link rel="stylesheet" href="/app.css"><link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/icone.svg">
<script type="module" src="/datastar.js" nonce="${nonce}"></script>
</head>
<body>
<h1>Protótipo de limites</h1>
<section data-signals="{nome: ''}">
<h2>Hono + Datastar</h2>
${contador((await ler<number>('contador')) ?? 0)}
<button id="somar" data-on:click="@post('/app/contador')">Somar</button>
<input id="nome" data-bind:nome placeholder="Texto qualquer">
<button id="saudar" data-on:click="@post('/app/eco')">Enviar</button>
<p id="eco"></p>
<p>No navegador: <span id="local" data-text="$nome.toUpperCase()"></span></p>
</section>
<section>
<h2>SSE</h2>
<button id="progresso-iniciar" data-on:click="@get('/app/progresso?passos=10&ms=200')">Progresso</button>
<button id="longo-iniciar" data-on:click="@get('/app/progresso?passos=60&ms=1000')">Um minuto</button>
<p id="progresso">parado</p>
</section>
<section>
<h2>Cofre e Pluggy</h2>
${estadoCofre(aberto ? 'aberto' : 'trancado')}
<form id="form-cofre" data-on:submit="@post('/app/cofre', {contentType: 'form'})">
<label>Senha deste app <input type="password" name="senha" minlength="12" required autocomplete="off"></label>
<button>Destrancar</button>
</form>
<form id="form-pluggy" data-on:submit="@post('/app/credencial', {contentType: 'form'})">
<label>Client ID <input name="clientId" required autocomplete="off"></label>
<label>Client Secret <input type="password" name="clientSecret" required autocomplete="off"></label>
<label>Item ID <input name="itemId" required autocomplete="off"></label>
<button>Guardar cifrado</button>
</form>
<button id="trancar" data-on:click="@post('/app/cofre/trancar')">Trancar</button>
<button id="sincronizar" data-on:click="@post('/app/pluggy')">Buscar no Pluggy</button>
<ul id="pluggy"></ul>
</section>
</body></html>`)
})

app.post('/app/contador', async (c) => c.html(contador(await somar('contador'))))
app.post('/app/eco', async (c) => {
  const { nome } = await c.req.json<{ nome: string }>()
  return c.html(html`<p id="eco">Recebido: ${nome}</p>`)
})
app.get('/app/vida', (c) => c.json({ vida: VIDA }))

app.get('/app/progresso', (c) => {
  const passos = Number(c.req.query('passos'))
  const ms = Number(c.req.query('ms'))
  return sse(
    (async function* () {
      for (let i = 1; i <= passos; i++) {
        await pausa(ms)
        yield html`<p id="progresso">${i} de ${passos}</p>`
      }
    })(),
  )
})

app.post('/app/cofre', async (c) => {
  const senha = (await c.req.formData()).get('senha')
  if (typeof senha !== 'string' || senha.length < 12) return c.html(estadoCofre('a senha precisa de ao menos 12 caracteres'))
  return c.html(estadoCofre((await destrancar(senha)) ? 'aberto' : 'senha incorreta'))
})
app.post('/app/cofre/trancar', async (c) => {
  await trancar()
  return c.html(estadoCofre('trancado'))
})
app.post('/app/credencial', async (c) => {
  const chave = await chaveAberta()
  if (!chave) return c.html(estadoCofre('trancado: destranque antes de guardar'))
  const f = await c.req.formData()
  const credencial = Object.fromEntries(['clientId', 'clientSecret', 'itemId'].map((k) => [k, String(f.get(k) ?? '').trim()]))
  await gravar('pluggy', await cifrar(chave, JSON.stringify(credencial)))
  return c.html(estadoCofre('aberto, com credencial guardada'))
})
app.post('/app/pluggy', async (c) => {
  const chave = await chaveAberta()
  const guardada = await ler<Cifrado>('pluggy')
  if (!chave || !guardada) return c.html(html`<ul id="pluggy"><li class="erro">Destranque o cofre e guarde a credencial.</li></ul>`)
  const credencial = JSON.parse(await decifrar(chave, guardada)) as Credencial
  return sse(
    (async function* () {
      const linhas: Pedaco[] = [html`<li>Conectando…</li>`]
      const lista = () => html`<ul id="pluggy">${linhas}</ul>`
      yield lista()
      try {
        for await (const texto of sincronizar(credencial)) {
          linhas.push(html`<li>${texto}</li>`)
          yield lista()
        }
        linhas.push(html`<li>Concluído.</li>`)
      } catch (e) {
        linhas.push(html`<li class="erro">${(e as Error).message}</li>`)
      }
      yield lista()
    })(),
  )
})

// Rotas de medição, chamadas só por limites.mjs.
// Grava e demora a responder: a janela em que uma morte faz o Datastar repetir o comando.
app.post('/app/medir/comando', async (c) => {
  const id = c.req.query('id')
  const chegadas = await somar('chegadas:' + c.req.query('caso'))
  if (id) await gravar('comando:' + id, true)
  else await somar('comando-sem-id')
  await pausa(chegadas === 1 ? 3000 : 0)
  return c.html(html`<p id="eco">comando concluído</p>`)
})
app.post('/app/medir/eventos', async (c) => {
  const n = Number(c.req.query('n'))
  const marcas: Record<string, number> = {}
  const medir = async <T>(nome: string, f: () => T | Promise<T>) => {
    const t = performance.now()
    const r = await f()
    marcas[nome] = Math.round(performance.now() - t)
    return r
  }
  const inventados = inventar(n)
  await medir('gravar', () => semear(inventados))
  const lidos = await medir('ler', todosEventos)
  const estado = await medir('projetar', () => projetar(lidos))
  const chave = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  const texto = JSON.stringify(lidos)
  const cifrado = await medir('cifrar', () => cifrar(chave, texto))
  const volta = await medir('decifrar', () => decifrar(chave, cifrado))
  await (await banco()).clear('eventos')
  return c.json({ eventos: lidos.length, transacoes: estado.size, ...marcas, jsonKB: Math.round(texto.length / 1024), cifradoKB: Math.round(cifrado.dados.byteLength / 1024), integro: volta === texto })
})

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CASCA).then((c) => c.addAll(ESTATICOS)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const nome of await caches.keys()) if (nome !== CASCA) await caches.delete(nome)
      await self.clients.claim()
    })(),
  )
})

const responder = handle(app)
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (url.origin !== location.origin) return
  if (url.pathname.startsWith('/app') && url.pathname !== '/app.css') return void responder(e)
  if (e.request.method === 'GET') e.respondWith(caches.match(url.pathname).then((r) => r ?? fetch(e.request)))
})
