# 0001 — Decisões de arquitetura moram em ADR

- **Status:** Aceita
- **Data:** 2026-12-22

## Contexto

O desenho deste app foge do comum: um backend dentro do navegador e um
armazenamento de arquivos no papel de sincronizador. Sem o motivo escrito, cada
escolha parece descuido e convida a ser refeita.

## Decisão

Toda decisão que muda como o código se organiza vira um arquivo em `adr/`. O
CLAUDE.md traz só a regra e aponta para o ADR.

## Consequências

- Quem chega entende o porquê sem procurar conversa antiga.
- Mudar uma decisão aceita custa escrever outro ADR.

## Caminhos não tomados

- **Tudo no CLAUDE.md**: ele cresceria até ninguém ler, misturando regra e motivo.
