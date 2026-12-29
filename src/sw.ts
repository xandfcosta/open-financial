import { handle } from '@hono/service-worker'
import { parseItemIds } from './app/credential.ts'
import type { AppVersion } from './app/deps.ts'
import { createApp } from './app/routes.ts'
import { createBankLogos } from './data/bank-logos.ts'
import { eraseDatabase } from './data/db.ts'
import { createGoogleDrive } from './data/google-drive.ts'
import { driveReports, ledger, syncReports } from './data/ledger.ts'
import { createPluggy } from './data/pluggy.ts'
import { preferences } from './data/preferences.ts'
import { secrets } from './data/secrets.ts'

declare const self: ServiceWorkerGlobalScope
declare const APP_VERSION: AppVersion

const SHELL_CACHE = 'shell-' + APP_VERSION.id
const SHELL_FILES = [
  '/assets/styles.css',
  '/assets/client.js',
  '/assets/drive-callback.js',
  '/fonts/archivo.woff2',
  '/datastar-rocket.js',
  '/icon.svg',
  '/manifest.webmanifest',
  '/about.html',
  '/pluggy.html',
  '/privacy.html',
  '/terms.html',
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

async function latestVersion() {
  try {
    const response = await fetch('/version.json', { cache: 'no-store', signal: AbortSignal.timeout(5000) })
    if (response.ok) return (await response.json()) as AppVersion
  } catch {
    // Sem rede, o app segue na versão que tem.
  }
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
  logos: createBankLogos({
    url: import.meta.env.VITE_LOGO_URL || 'https://cdn.pluggy.ai/assets/connector-icons',
  }),
  drive,
  driveReports,
  reports: syncReports,
  preferences,
  // Lido a cada vez: os testes de navegador adiantam o relógio.
  now: () => Date.now(),
  isOnline: () => navigator.onLine,
  isStoragePersistent: () => navigator.storage.persisted(),
  eraseDevice: eraseDatabase,
  version: APP_VERSION,
  latestVersion,
  isUpdateWaiting: () => Boolean(self.registration.waiting),
  updateApp: () => self.registration.update(),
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
