# 0004 — O Hono se divide em app, domínio e data

- **Status:** Aceita
- **Data:** 2026-12-22

## Contexto

O service worker faz papel de backend. Sem separação, rota, regra financeira e
acesso ao Pluggy se misturam, e a regra só se testa dentro do navegador.

## Decisão

O código do service worker tem três camadas:

- **`app`**: rotas do Hono, casos de uso e HTML. Traduz requisição em comando ou
  leitura.
- **`domain`**: eventos, projeções e regras. TypeScript puro, sem Hono,
  IndexedDB, `fetch` nem relógio do sistema. Declara as portas de que precisa.
- **`data`**: implementa as portas com IndexedDB, Pluggy, Google Drive e Web
  Crypto.

`app` e `data` dependem de `domain`; `domain` não depende de ninguém. `app`
não importa `data`: quem liga os dois é a entrada do service worker.

A direção é conferida pelo Biome, em `biome.json`: `pnpm check` falha quando uma
camada importa o que não deve ou quando `domain` usa `fetch`, IndexedDB e afins.

## Consequências

- A regra financeira se testa sem navegador.
- Trocar o Drive por outro transporte mexe só em `data`.
- Uma leitura simples atravessa mais arquivos do que precisaria.

## Caminhos não tomados

- **Pastas por funcionalidade**: boas quando houver várias áreas; hoje
  esconderiam a fronteira que mais importa. Podem entrar dentro de cada camada.
- **Sem camadas**: aceito só no protótipo, pelo
  [0010](0010-o-prototipo-testa-limites-antes-da-estrutura.md).
