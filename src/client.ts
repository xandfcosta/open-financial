// O pouco que precisa rodar na página, e não no service worker.
import './app/components/share-donut.ts'

const STALE_MS = Number(document.querySelector<HTMLMetaElement>('meta[name=sync-every-ms]')?.content)
const openedAt = Date.now()

navigator.storage?.persist?.()

function reloadUnlessTyping() {
  if (!document.querySelector('input:focus, textarea:focus')) location.reload()
}

// Versão nova assumiu.
navigator.serviceWorker.addEventListener('controllerchange', reloadUnlessTyping)

// No celular o app volta do segundo plano sem recarregar, e assim não sincronizaria.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Date.now() - openedAt > STALE_MS) reloadUnlessTyping()
})
