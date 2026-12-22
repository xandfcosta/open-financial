// Entrega ao service worker o acesso que o Google pôs depois do "#", e o tira do endereço.
const answer = location.hash.slice(1) || location.search.slice(1)
history.replaceState(null, '', location.pathname)

function showProblem(problem: string) {
  const message = document.getElementById('drive-message') as HTMLElement
  message.textContent = problem
  const retry = document.getElementById('drive-retry') as HTMLElement
  retry.hidden = false
}

async function finish() {
  if (!answer) return location.replace('/settings')
  const response = await fetch('/drive/token', { method: 'POST', body: new URLSearchParams(answer) })
  const text = await response.text()
  // Quando dá certo, o texto é a tela para onde voltar.
  if (response.ok) location.replace(text)
  else showProblem(text)
}

finish().catch(() => showProblem('Não foi possível concluir a conexão.'))
