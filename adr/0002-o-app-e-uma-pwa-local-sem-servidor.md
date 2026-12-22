# 0002 — O app é uma PWA local, sem servidor nosso

- **Status:** Aceita
- **Data:** 2026-12-22

## Contexto

O app precisa funcionar em celular e desktop, abrir offline e deixar os dados
com o dono. Cada pessoa usa a própria credencial do Pluggy, então não existe
segredo nosso para proteger num servidor.

A API do Pluggy respondeu com CORS liberado nos endpoints consultados, o que
permite chamá-la direto do navegador.

## Decisão

O app é uma PWA instalável. A hospedagem é estática e entrega só código: nenhum
dado financeiro, credencial ou telemetria passa por servidor nosso.

A sincronização com o Pluggy acontece ao abrir o app, e não com ele fechado.

## Consequências

- Não há servidor para manter, pagar ou proteger.
- Não há webhook: o app pergunta ao Pluggy o que mudou.
- O CORS do Pluggy é uma observação, não um contrato. Se ele fechar, a
  sincronização para e os dados locais continuam acessíveis.
- O Pluggy recomenda usar o segredo só em servidor. Aqui o risco se limita aos
  dados do próprio dono, e o [0008](0008-segredos-cifrados-e-credencial-so-no-aparelho.md)
  trata dele.
- O navegador pode apagar os dados locais, então exportação e cópia externa são
  parte do produto.

## Caminhos não tomados

- **Servidor próprio**: daria sincronização contínua, ao custo de operar uma
  máquina que guarda dados financeiros.
- **Tauri ou Capacitor**: dariam cofre do sistema e segundo plano, ao custo de
  build por plataforma. Continuam sendo a saída se a PWA não bastar.
- **irgo (Go + Datastar)**: resolve a ponte nativa, mas é um projeto novo, com
  versão publicada defasada, e guarda valores no Android sem cifra própria.
