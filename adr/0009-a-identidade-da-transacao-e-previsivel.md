# 0009 — A identidade da transação é previsível

- **Status:** Aceita — conferida com contas reais em 2026-12-28
- **Data:** 2026-12-22

## Contexto

Dois aparelhos baixam a mesma transação do Pluggy sem conversar. Com ID aleatório,
ela apareceria duas vezes.

O ID do Pluggy também não é permanente: em cartão de crédito, uma transação pode
ser apagada e recriada com outro ID, sem ligação entre os dois. O `providerId` é
estável, mas só vem em conexões Open Finance.

## Decisão

O ID interno é calculado a partir da conta e do `providerId`; na falta dele, do ID
do Pluggy. Aparelhos diferentes chegam ao mesmo valor.

Quando uma transação some e outra surge na mesma conta com data, valor e descrição
iguais, um evento liga a nova à antiga, e categoria e notas a acompanham. Havendo
mais de uma candidata, o app não adivinha: pergunta ao dono.

- O evento é `TransactionRelinked`, na nova. As escolhas do dono são gravadas de novo nela (`carryChoices`), sem
  trocar o que ele já tinha escolhido ali.
- A ligação automática só olha a que acabou de chegar. A que já estava na lista e é igual pode ser outra compra.
- Se a antiga tinha escolhas do dono e não foi ligada, a tela de Transações avisa. Ele escolhe a nova entre as da mesma
  conta com o mesmo valor ou o mesmo nome, até 10 dias distantes, ou diz que ela não voltou
  (`TransactionLossAccepted`). Sem escolhas do dono, nada se perde e o app não pergunta.
- A citação da antiga leva à nova.

## O que as contas reais mostraram

Quatro contas de dois bancos, pelo Meu Pluggy ([medições](../docs/medicoes.md)):

- O `providerId` nunca veio. Na prática, o ID interno sai do ID do Pluggy.
- Dois aparelhos chegaram aos mesmos IDs em todas as transações.
- Em 3 fechamentos de fatura, nenhuma compra foi recriada: elas só mudaram de pendente para lançada.
- A troca de ID ainda não foi vista. A ligação continua por precaução: a documentação do Pluggy avisa que ela acontece,
  e sem ela as escolhas do dono se perderiam.

## Consequências

- A mesma compra vira uma só, sem coordenação.
- Mudança de descrição, dia ou valor junto com a troca de ID escapa da ligação automática,
  e o dono liga as duas à mão. Se descrição e valor mudarem juntos, a nova não é oferecida.
- O que o dono mudar na antiga em outro aparelho, depois de ela ser ligada aqui, não passa para a nova.

## Caminhos não tomados

- **ID do Pluggy como chave**: perderia categorias no fechamento da fatura.
- **ID aleatório com deduplicação posterior**: exigiria adivinhar em toda
  sincronização.
- **Só data, valor e descrição**: juntaria duas compras iguais no mesmo dia.
