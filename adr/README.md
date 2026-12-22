# Registros de decisão de arquitetura

Cada arquivo guarda UMA decisão: o que se decidiu, por quê, o que ela custa e o
que ficou de fora. O [CLAUDE.md](../CLAUDE.md) carrega a REGRA, em uma linha que
aponta para cá. Por que é assim está no
[0001](0001-decisoes-de-arquitetura-moram-em-adr.md).

## Quando escrever um

- Uma decisão muda como o código se organiza, e quem vier depois precisa saber
  POR QUE para não desfazê-la.
- Uma alternativa séria foi recusada por um motivo que vale guardar.
- Uma decisão antiga cai: escreve-se um ADR novo, e o antigo muda o status para
  "Substituída por NNNN". O texto do antigo não se reescreve.

Um ADR em "Proposta" ainda pode ser corrigido no lugar. Plano e roteiro não são
ADR.

## A forma

O nome é `NNNN-o-que-se-decidiu.md`, numerado em sequência, sem reaproveitar
número. O corpo:

```markdown
# NNNN — O que se decidiu, numa frase

- **Status:** Proposta | Aceita | Recusada | Substituída por NNNN
- **Data:** AAAA-MM-DD

## Contexto
## Decisão
## Consequências
## Caminhos não tomados
```

A seção dos caminhos não tomados é obrigatória. Quando não houve alternativa
séria, ela diz isso.
