# 0040 — Investimentos mostra o valor antes dos impostos

- **Status:** Aceita
- **Data:** 2026-12-29

## Contexto

Pelo [ADR 0020](0020-o-investimento-soma-ao-saldo-e-vem-numa-lista-so.md), o app mostrava só o valor líquido. O dono
comparou com o aplicativo do banco, que mostra o bruto, e concluiu que o app estava errado: nos CDBs dele, o bruto é
quase 3% maior.

## Decisão

- A tela de Investimentos mostra o valor **antes dos impostos**, como o banco: no total, na lista, nos gráficos e no que
  rendeu.
- Embaixo do total aparece o líquido, quando ele é diferente.
- O patrimônio continua somando o líquido, que é o que o dono receberia.
- O evento passa a guardar também o bruto (`gross`). O campo é opcional: a leitura antiga, sem ele, vale pelo líquido, e a
  versão anterior do app o ignora.

## Consequências

- O total de Investimentos e o do Patrimônio são diferentes, e a tela diz por quê.
- O rendimento também é antes dos impostos, para bater com o total e com o banco.
- Quem já tinha a lista guardada só vê o bruto depois da próxima leitura do banco.
- O valor pode continuar diferente do que o banco mostra na hora: o Pluggy o entrega com alguns dias de atraso.

## Caminhos não tomados

- **Usar o bruto também no patrimônio**: contaria um dinheiro que o dono não receberia.
- **Calcular o imposto aqui**: o banco já informa os dois valores.
