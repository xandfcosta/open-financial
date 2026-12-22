# 0003 — O Hono roda no service worker e o Datastar desenha a tela

- **Status:** Proposta — confirmada no desktop e no Android; faltam iPhone e Firefox
- **Data:** 2026-12-22

## Contexto

O Datastar espera um servidor que devolva HTML ou eventos SSE. Numa PWA local
não existe servidor, mas o service worker intercepta requisições e o Hono tem
adaptador oficial para ele.

## Decisão

O Hono responde às rotas do app de dentro do service worker. O HTML nasce ali, e
o Datastar aplica as respostas na tela.

- Resposta comum é HTML curto. SSE fica para progresso de tarefa longa.
- Nenhum estado que importe vive só na memória do service worker: o navegador
  pode encerrá-lo a qualquer momento.
- Tarefa longa grava cada etapa e sabe continuar de onde parou.
- O Datastar roda no modo CSP com nonce, sem `unsafe-eval`.

## Consequências

- O código de tela tem o formato de um backend comum, e funciona offline.
- O primeiro acesso depende de uma página estática que instala o service worker.
- Recarregar ignorando o cache pula o service worker, e a hospedagem precisa
  devolver essa mesma página para qualquer rota.
- Depurar é mais difícil do que num servidor comum.
- Se o service worker morre no meio de uma resposta, o Datastar repete a
  requisição desde o início. O [0011](0011-todo-comando-traz-o-proprio-id.md)
  trata dos comandos.
- Provado no Chromium de desktop e no Android, inclusive offline. Falta provar no
  Safari do iPhone e no Firefox.

## Caminhos não tomados

- **Svelte ou React**: caminho mais convencional, recusado pela preferência por
  hipermídia com pouco JavaScript de tela.
- **Hono em servidor remoto**: perderia o offline.
