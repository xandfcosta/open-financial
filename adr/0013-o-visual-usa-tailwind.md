# 0013 — O visual usa Tailwind

- **Status:** Aceita
- **Data:** 2026-12-22

## Contexto

As telas são HTML escrito em TypeScript. Uma folha de estilos à parte cresce longe
do HTML que ela descreve, e ninguém sabe o que pode apagar.

## Decisão

O dono escolheu o Tailwind. Ele roda só no build e gera um CSS estático.

- Cor vem dos nomes do tema em `src/app/styles.css` (`surface`, `ink`, `accent`),
  que já trazem o claro e o escuro. Tela não usa cor solta nem `dark:`.
- Só vira classe própria o que se repete em várias telas, como `button` e `field`.

## Consequências

- Nada do Tailwind roda no navegador, e a CSP continua sem `unsafe-inline`.
- Classe montada aos pedaços (`'text-' + cor`) não é encontrada pelo build: o nome
  precisa aparecer inteiro no código.
- O HTML fica mais comprido.

## Caminhos não tomados

- **CSS escrito à mão**: menos uma dependência, mais um lugar para manter.
- **Biblioteca de componentes**: traria script de terceiros para perto dos dados
  bancários.
