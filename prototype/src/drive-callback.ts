// O Google devolve o acesso depois do "#", que o service worker não enxerga.
const answer = new URLSearchParams(location.hash.slice(1))
history.replaceState(null, '', '/drive')
fetch('/app/drive/token', { method: 'POST', body: answer }).finally(() => location.replace('/app'))
