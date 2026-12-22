// Página estática: só aparece enquanto o service worker não controla o endereço.
const statusLine = document.getElementById('boot-status') as HTMLElement
const LAST_BOOT = 'boot.at'

async function boot() {
  if (!('serviceWorker' in navigator)) throw new Error('este navegador não tem service worker')
  // Sem esta trava, um service worker que nunca assume faria a página recarregar para sempre.
  if (Date.now() - Number(sessionStorage.getItem(LAST_BOOT)) < 5000)
    throw new Error('o app não assumiu a página; feche as outras abas e abra de novo')
  await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
  await navigator.serviceWorker.ready
  if (!navigator.serviceWorker.controller) {
    // Num recarregar forçado a página nunca é controlada; por isso não se espera para sempre.
    await Promise.race([
      new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true })),
      new Promise((resolve) => setTimeout(resolve, 1000)),
    ])
  }
  sessionStorage.setItem(LAST_BOOT, String(Date.now()))
  location.reload()
}

boot().catch((error) => {
  statusLine.textContent = 'Não foi possível iniciar: ' + error.message
})
