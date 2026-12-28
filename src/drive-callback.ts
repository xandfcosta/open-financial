// Entrega ao service worker o acesso que o Google pôs depois do "#", e o tira do endereço.
// A renovação sem sair da tela acontece numa página escondida: ali não há para onde voltar.
const isHidden = window !== parent
const answer = location.hash.slice(1) || location.search.slice(1)
history.replaceState(null, '', location.pathname)

function showProblem(problem: string) {
  for (const id of ['drive-title', 'drive-retry']) document.getElementById(id)?.removeAttribute('hidden')
  const message = document.getElementById('drive-message') as HTMLElement
  message.textContent = problem
}

async function finish() {
  if (!answer) return isHidden || location.replace('/settings')
  const response = await fetch('/drive/token', { method: 'POST', body: new URLSearchParams(answer) })
  if (isHidden) return
  const text = await response.text()
  // O texto é a tela para onde voltar. O resto da conexão o badge mostra.
  if (response.ok) location.replace(text)
  else showProblem(text)
}

finish().catch(() => showProblem('Não foi possível concluir a conexão.'))
