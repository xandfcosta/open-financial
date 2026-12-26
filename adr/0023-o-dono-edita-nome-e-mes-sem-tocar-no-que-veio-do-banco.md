# 0023 — O dono edita o nome e o mês da transação, sem tocar no que veio do banco

- **Status:** Aceita
- **Data:** 2026-12-26

## Contexto

O nome que o banco manda muitas vezes não diz o que foi a compra. E o dia dela nem sempre é o mês em que o dono a planeja:
o salário do dia 30 pode ser o dinheiro do mês seguinte.

## Decisão

- Toda transação aceita um nome do dono (`TransactionRenamed`) e um mês de referência (`ReferenceMonthSet`). Nulo
  desfaz. Valor, dia e conta são do banco e não se editam.
- O nome do banco continua em `description`, à vista na folha. A busca acha pelos dois.
- O nome do dono é só para ler. O reconhecimento de transferência, de parcela e de recorrente usa o do banco.
- Orçamento, somas, gastos por tag e mês a mês usam o mês de referência (`monthOf`). Faturas, recorrentes e "últimas
  transações" usam o dia.
- Na lista, a transação aparece nos dois meses. No do dia dela, vem recuada e fora das somas, com o mês em que conta.
- A que não conta no mês fica só no do dia dela, mesmo com mês de referência.

## Consequências

- Uma sincronização nunca desfaz a edição: ela está em eventos próprios, e a importação só troca os campos do banco.
- Quem precisa das transações de um mês usa `transactionsIn` ou `listedIn`, e nunca compara o começo do dia.
- O calendário de gastos não tem casa para o dia de outro mês: ele diz embaixo quanto falta para fechar com o total.

## Caminhos não tomados

- **Trocar o dia da transação**: a fatura e o par da transferência dependem do dia do banco.
- **Mostrar só no mês de referência**: quem confere com o extrato do banco sentiria falta dela no mês do dia.
- **Reaproveitar o campo `countsIn`**: há eventos antigos com ele e com outro sentido (ADR 0017).
