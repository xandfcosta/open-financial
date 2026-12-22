import type { html } from 'hono/html'

export type Fragment = ReturnType<typeof html>

/** Manda cada pedaço de HTML à tela assim que fica pronto. */
export function streamFragments(fragments: AsyncIterable<Fragment>) {
  const encoder = new TextEncoder()
  let active = true
  return new Response(
    new ReadableStream({
      async start(controller) {
        try {
          for await (const fragment of fragments) {
            if (!active) return
            const lines = String(await fragment)
              .split('\n')
              .map((line) => 'data: elements ' + line)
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

/** Percorre os itens com a trava em mãos. Se outra aba já a tem, não faz nada. */
export async function* withLock<T>(name: string, items: AsyncIterable<T>): AsyncGenerator<T> {
  let release!: () => void
  const held = new Promise<void>((resolve) => (release = resolve))
  const acquired = await new Promise<boolean>((resolve) => {
    navigator.locks.request(name, { ifAvailable: true }, (lock) => {
      resolve(Boolean(lock))
      return lock ? held : undefined
    })
  })
  if (!acquired) return
  try {
    yield* items
  } finally {
    release()
  }
}
