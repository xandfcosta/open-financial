import type { html } from 'hono/html'

export type Fragment = ReturnType<typeof html>

/**
 * Manda cada pedaço de HTML à tela assim que `work` o mostra. Se a tela sair, `work` vai até o
 * fim do mesmo jeito, a não ser que pergunte por `isWatched`, e `keepAlive` pede ao navegador para não encerrar o app antes disso.
 * `reconnectIn` diz à tela quanto esperar antes de abrir a próxima conexão.
 */
export function streamFragments(
  work: (
    show: (fragment: Fragment) => Promise<void>,
    isWatched: () => boolean,
    reconnectIn: (ms: number) => void,
  ) => Promise<void>,
  keepAlive: (work: Promise<void>) => void,
) {
  const encoder = new TextEncoder()
  let watching = true
  const body = new ReadableStream({
    start(controller) {
      const show = async (fragment: Fragment) => {
        const lines = String(await fragment)
          .split('\n')
          .map((line) => 'data: elements ' + line)
        if (watching) controller.enqueue(encoder.encode('event: datastar-patch-elements\n' + lines.join('\n') + '\n\n'))
      }
      const reconnectIn = (ms: number) => {
        if (watching) controller.enqueue(encoder.encode('retry: ' + ms + '\n\n'))
      }
      const finished = work(show, () => watching, reconnectIn).then(
        () => {
          if (watching) controller.close()
        },
        (error) => {
          if (watching) controller.error(error)
        },
      )
      keepAlive(finished)
    },
    cancel() {
      watching = false
    },
  })
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' } })
}
