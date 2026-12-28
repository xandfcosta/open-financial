// O pouco que precisa rodar na página, e não no service worker.
import './app/components/cite-field.ts'
import './app/components/share-donut.ts'

const STALE_MS = Number(document.querySelector<HTMLMetaElement>('meta[name=sync-every-ms]')?.content)
const openedAt = Date.now()

navigator.storage?.persist?.()

// O menu leva o mês que o dono está vendo. A tela sem mês, como Contas, guarda o da anterior. Vale até fechar a aba.
const address = new URLSearchParams(location.search)
if (document.querySelector('#month') && !address.has('bill'))
  sessionStorage.setItem('shown-month', address.get('month') ?? '')
const shownMonth = sessionStorage.getItem('shown-month')
if (shownMonth)
  for (const link of document.querySelectorAll<HTMLAnchorElement>('nav[aria-label=Principal] a'))
    link.search = '?month=' + encodeURIComponent(shownMonth)

function reloadUnlessTyping() {
  if (!document.querySelector('input:focus, textarea:focus')) location.reload()
}

// Versão nova assumiu.
navigator.serviceWorker.addEventListener('controllerchange', reloadUnlessTyping)

// No celular o app volta do segundo plano sem recarregar, e assim não sincronizaria.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Date.now() - openedAt > STALE_MS) reloadUnlessTyping()
})
