import type { BankLogos } from '../domain/ports.ts'
import { readValue, writeValue } from './db.ts'

// Os logos têm poucos KB. O limite evita guardar por engano algo que não é um logo.
const MAX_SIZE = 200_000

export function createBankLogos({ url }: { url: string }): BankLogos {
  // A mesma tela mostra o logo na conta e no cartão, e pede os dois juntos.
  const downloading = new Map<string, Promise<string | undefined>>()
  async function download(connector: string) {
    const response = await fetch(`${url}/${connector}.svg`, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(5000),
    })
    const isSvg = response.headers.get('content-type')?.startsWith('image/svg+xml')
    const svg = response.ok && isSvg ? await response.text() : ''
    return svg && svg.length <= MAX_SIZE ? svg : undefined
  }
  return {
    async read(connector) {
      const key = 'logo.' + connector
      const saved = await readValue<string>(key)
      if (saved) return saved
      // Sem internet, a tela mostra as iniciais e tenta de novo na próxima vez.
      const started =
        downloading.get(connector) ??
        download(connector)
          .then(async (svg) => {
            if (svg) await writeValue(key, svg)
            return svg
          })
          .catch(() => undefined)
          .finally(() => downloading.delete(connector))
      downloading.set(connector, started)
      return started
    },
  }
}
