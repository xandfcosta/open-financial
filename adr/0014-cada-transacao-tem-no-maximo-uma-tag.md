# 0014 — Cada transação tem no máximo uma tag

- **Status:** Aceita
- **Data:** 2026-12-23

## Contexto

O dono quer saber para onde vai o dinheiro, e os orçamentos vão somar os gastos por tag.
Com várias tags, o mesmo gasto contaria duas vezes.

## Decisão

- Uma transação tem uma tag ou nenhuma. Marcar, trocar e tirar são o mesmo evento,
  `TagSet`, e vale o último.
- Oito tags já vêm com o app, com ID fixo e sem evento. As que o dono cria são eventos
  `TagCreated`.
- O ID da tag criada vem do nome. A mesma tag criada em dois aparelhos sem conversar vira
  uma só.
- O banco nunca muda a tag. A categoria do Pluggy não é usada: ela é paga depois do
  período de teste e pode vir vazia.

## Consequências

- O valor inteiro ia para uma tag só. Desde o [ADR 0041](0041-o-valor-se-divide-entre-tags.md), o dono pode mandar uma
  parte dele para outras.
- Os totais por tag somam o total dos gastos, com o que ficou sem tag à parte.
- Um app antigo recusa o arquivo do Drive que traz esses eventos, pede para atualizar e o
  lê depois de atualizado.
- Se o banco recriar uma transação com outro ID, ela volta sem tag até existir a religação
  da [0009](0009-a-identidade-da-transacao-e-previsivel.md).
- Renomear uma tag, quando existir, não pode mudar o ID dela.

## Caminhos não tomados

- **Várias tags por transação**: exigiria escolher qual delas conta em cada total.
- **ID sorteado para a tag criada**: duplicaria a tag criada nos dois aparelhos.
- **Tags iniciais como eventos**: cada aparelho gravaria as suas oito.
