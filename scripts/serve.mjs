import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
}

/** Só a própria página lê: outro site aberto no navegador não passa nas duas checagens. */
function sendDevCredentials(req, res, port, env) {
  if (req.headers.host !== 'localhost:' + port || req.headers['sec-fetch-site'] !== 'same-origin')
    return res.writeHead(403).end()
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(
    JSON.stringify({
      clientId: env.PLUGGY_CLIENT_ID,
      clientSecret: env.PLUGGY_CLIENT_SECRET,
      itemId: env.PLUGGY_ITEM_ID,
    }),
  )
}

/** Imita uma hospedagem estática: rota desconhecida devolve o index.html. */
export function serve(port, folder = 'dist', env = {}) {
  const root = new URL(`../${folder}/`, import.meta.url).pathname
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname))
    if (path === '/dev/credentials') return sendDevCredentials(req, res, port, env)
    const target = extname(path) ? path : '/index.html'
    try {
      const body = await readFile(join(root, target))
      res.writeHead(200, {
        'Content-Type': TYPES[extname(target)] ?? 'application/octet-stream',
        'Cache-Control': 'no-cache',
      })
      res.end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)))
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const envFile = new URL('../.env', import.meta.url).pathname
  if (existsSync(envFile)) process.loadEnvFile(envFile)
  await serve(4173, 'dist', process.env)
  console.log('App em http://localhost:4173')
}
