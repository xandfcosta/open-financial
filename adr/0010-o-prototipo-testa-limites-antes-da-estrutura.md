# 0010 — O protótipo testa limites antes da estrutura

- **Status:** Aceita — concluída; as medições estão em
  [docs/medicoes.md](../docs/medicoes.md)
- **Data:** 2026-12-22

## Contexto

Hono, Datastar e SSE dentro de um service worker é uma combinação sem exemplo
conhecido. Estruturar o app antes de prová-la arrisca refazer tudo.

## Decisão

O primeiro código é um protótipo descartável em `prototype/`. Ele mede limites e
não segue as camadas do [0004](0004-o-hono-se-divide-em-app-dominio-e-data.md).

Cada ADR em "Proposta" só vira "Aceita" depois que o protótipo provar o que ela
afirma. O que cair ganha outra decisão antes de o app começar.

O app não importa nada do protótipo.

## Consequências

- A estrutura nasce sobre fatos medidos.
- Parte do código será jogada fora de propósito.

## Caminhos não tomados

- **Começar pela estrutura**: mais rápido se tudo desse certo, caro se o service
  worker não aguentasse.
