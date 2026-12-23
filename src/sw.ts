import { handle } from '@hono/service-worker'
import { parseItemIds } from './app/credential.ts'
import { createApp } from './app/routes.ts'
import { eraseDatabase } from './data/db.ts'
import { createGoogleDrive } from './data/google-drive.ts'
import { driveReports, ledger, syncReports } from './data/ledger.ts'
import { createPluggy } from './data/pluggy.ts'
import { secrets } from './data/secrets.ts'

declare const self: ServiceWorkerGlobalScope
declare const BUILD_ID: string

const SHELL_CACHE = 'shell-' + BUILD_ID
const SHELL_FILES = [
  '/assets/styles.css',
  '/assets/client.js',
  '/assets/drive-callback.js',
  '/datastar.js',
  '/icon.svg',
  '/manifest.webmanifest',
]

async function readDevCredential() {
  const response = await fetch('/dev/credentials').catch(() => null)
  if (!response?.ok) return
  const {
    clientId = '',
    clientSecret = '',
    itemId = '',
  } = (await response.json()) as Record<string, string | undefined>
  return { clientId, clientSecret, itemIds: parseItemIds(itemId) }
}

// Não é segredo: aparece no endereço de login, e o Google só responde aos endereços autorizados.
const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID
const drive = googleClientId
  ? createGoogleDrive({
      clientId: googleClientId,
      redirectUri: location.origin + '/drive',
      loginUrl: import.meta.env.VITE_GOOGLE_LOGIN_URL || 'https://accounts.google.com/o/oauth2/v2/auth',
      apiUrl: import.meta.env.VITE_GOOGLE_API_URL || 'https://www.googleapis.com',
    })
  : undefined

const app = createApp({
  ledger,
  secrets,
  bank: createPluggy({ apiUrl: import.meta.env.VITE_PLUGGY_URL || 'https://api.pluggy.ai', secrets }),
  drive,
  driveReports,
  reports: syncReports,
  now: Date.now,
  isOnline: () => navigator.onLine,
  isStoragePersistent: () => navigator.storage.persisted(),
  eraseDevice: eraseDatabase,
  readDevCredential: location.hostname === 'localhost' ? readDevCredential : undefined,
})

self.addEventListener('install', (event) => {
  const files = SHELL_FILES.map((path) => new Request(path, { cache: 'reload' }))
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(files))
      .then(() => self.skipWaiting()),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name !== SHELL_CACHE) await caches.delete(name)
      await self.clients.claim()
    })(),
  )
})

// Sem `fetch` nas opções, um endereço desconhecido vira a nossa página 404, e não um pedido à hospedagem.
const respond = handle(app, {})
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (url.origin !== location.origin) return
  if (SHELL_FILES.includes(url.pathname))
    return void event.respondWith(caches.match(url.pathname).then((cached) => cached ?? fetch(event.request)))
  respond(event)
})
