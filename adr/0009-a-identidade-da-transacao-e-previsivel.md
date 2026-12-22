# 0009 — A identidade da transação é previsível

- **Status:** Proposta — falta confirmar com bancos reais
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

## Consequências

- A mesma compra vira uma só, sem coordenação.
- Mudança de descrição ou valor junto com a troca de ID ainda escapa, e o dono
  precisa poder ligar as duas à mão.

## Caminhos não tomados

- **ID do Pluggy como chave**: perderia categorias no fechamento da fatura.
- **ID aleatório com deduplicação posterior**: exigiria adivinhar em toda
  sincronização.
- **Só data, valor e descrição**: juntaria duas compras iguais no mesmo dia.
