# 0007 — Os dados locais ficam no IndexedDB

- **Status:** Proposta — o protótipo confirma ou derruba
- **Data:** 2026-12-22

## Contexto

O Hono roda no service worker, e o acesso rápido a arquivos de que o SQLite
depende no navegador só existe em workers dedicados.

## Decisão

Eventos e projeções ficam no IndexedDB. Registrar o evento e atualizar a projeção
acontecem na mesma transação.

A exportação oferece JSON, com todos os eventos, e CSV, com o estado atual.

## Consequências

- O service worker acessa os dados diretamente, sem outro worker no meio.
- Não há SQL: total e filtro saem de projeções e índices preparados.
- Gravar muitos eventos de uma vez é lento, enquanto ler e projetar é rápido. A
  carga inicial precisa ser em lotes, com progresso; o uso diário grava poucos.
- O navegador pode apagar tudo. O app pede armazenamento persistente e avisa
  quando ele não é concedido.

## Caminhos não tomados

- **SQLite WASM num worker dedicado**: o service worker dependeria de uma aba
  aberta para ler dados.
- **SQLite WASM sobre IndexedDB**: soma uma camada sem necessidade provada.
