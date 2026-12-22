import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'

const RAIZ = new URL('./dist/', import.meta.url).pathname
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' }

/** Imita uma hospedagem estática: rota desconhecida devolve o index.html. */
export function servir(porta) {
  const s = createServer(async (req, res) => {
    const caminho = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname))
    const alvo = extname(caminho) ? caminho : '/index.html'
    try {
      const corpo = await readFile(join(RAIZ, alvo))
      res.writeHead(200, { 'Content-Type': TIPOS[extname(alvo)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' })
      res.end(corpo)
    } catch {
      res.writeHead(404).end()
    }
  })
  return new Promise((ok) => s.listen(porta, '127.0.0.1', () => ok(s)))
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  await servir(4173)
  console.log('Protótipo em http://localhost:4173')
}
