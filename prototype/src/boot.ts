// Página estática: só instala o service worker e devolve o controle a ele.
const statusLine = document.getElementById('boot-status')!

async function boot() {
  if (!('serviceWorker' in navigator)) throw new Error('Este navegador não tem service worker.')
  await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
  await navigator.serviceWorker.ready
  if (!navigator.serviceWorker.controller) {
    // Num recarregar forçado a página nunca é controlada; por isso não se espera para sempre.
    await Promise.race([
      new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true })),
      new Promise((resolve) => setTimeout(resolve, 1000)),
    ])
  }
  location.replace(location.pathname.startsWith('/app') ? location.pathname : '/app')
}

boot().catch((error) => {
  statusLine.textContent = 'Não foi possível iniciar: ' + error.message
})
