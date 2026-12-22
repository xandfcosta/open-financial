// Página estática: só instala o service worker e devolve o controle a ele.
const aviso = document.getElementById('partida')!

async function partir() {
  if (!('serviceWorker' in navigator)) throw new Error('Este navegador não tem service worker.')
  await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
  await navigator.serviceWorker.ready
  if (!navigator.serviceWorker.controller) {
    // Num recarregar forçado a página nunca é controlada; por isso não se espera para sempre.
    await Promise.race([
      new Promise((ok) => navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true })),
      new Promise((ok) => setTimeout(ok, 1000)),
    ])
  }
  const destino = location.pathname.startsWith('/app') ? location.pathname : '/app'
  location.replace(destino)
}

partir().catch((e) => {
  aviso.textContent = 'Não foi possível iniciar: ' + e.message
})
