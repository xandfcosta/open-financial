import { html } from 'hono/html'

export const REVISION_HEADER = 'X-Revision'

/**
 * Atributos que mantêm a tela em dia com os outros aparelhos: perguntam a cada 30 segundos e
 * quando o app volta a aparecer. `revision` é o tamanho do histórico que a tela mostra; ausente,
 * a tela não pergunta nada.
 */
export function liveAttributes(revision: number | undefined) {
  if (revision === undefined) return ''
  const refresh = `document.hidden || !navigator.onLine || @post('/refresh' + location.pathname + location.search, {headers: {'${REVISION_HEADER}': '${revision}'}})`
  return html`data-on-interval__duration.30s="${refresh}" data-on:visibilitychange__document="${refresh}"`
}
