# 0029 — A compra do cartão conta no mês em que a fatura fecha

- **Status:** Aceita
- **Data:** 2026-12-27

## Contexto

Pelo [ADR 0019](0019-a-fatura-e-a-do-banco-e-o-dia-e-so-previsao.md), a compra do cartão contava no mês do dia dela. A
fatura quase nunca fecha no último dia: o que se compra depois do fechamento é pago junto com as compras do mês
seguinte. O dono vinha trocando à mão o mês dessas compras, uma por uma, e sempre para o mês em que a fatura fecha.

O banco já informa em que fatura cada compra entra e quando ela fecha.

## Decisão

- A compra conta no mês em que **fecha** a fatura dela. Antes do fechamento, conta naquele mês; depois, no seguinte.
- A fatura é a que o banco disser. Sem ele, vale a conta feita pelos dias, em que a compra do dia do fechamento entra na
  seguinte.
- O dia do fechamento é o que o banco informou para a fatura. Se ela ainda não fechou, é o previsto.
- Sem fatura conhecida, ou sem saber quando ela fecha, a compra conta no mês do dia dela. A criada à mão não está em
  nenhuma fatura e também conta no mês do dia.
- O mês que o dono escolhe numa transação vale mais, inclusive quando ele escolhe o do dia da compra.
- O mês é calculado na leitura (`markClosingMonths`) e nunca gravado.
- A parcela segue a mesma regra, pela fatura de cada uma.

O identificador da fatura continua sendo o mês do **vencimento**. Só o mês em que a compra conta usa o fechamento.

## Consequências

- Os meses antigos se corrigem junto, e a sobra deles também.
- Entre o fechamento e o fim do mês, a compra nova já conta no mês seguinte. O Início e o Orçamento só o mostram quando
  ele começa; em Transações, ele já pode ser aberto.
- O calendário de gastos não tem casa para o dia do mês anterior. Ele diz embaixo quanto veio de outros meses.
- Se o banco mudar a previsão da fatura aberta, a compra muda de mês com ela.
- Quando o dia do fechamento muda muito e passa de um mês para outro, duas faturas podem fechar no mesmo mês.

## Caminhos não tomados

- **Contar no mês do vencimento**: quase toda compra andaria um mês, e o gasto apareceria longe de quando foi feito.
- **Gravar o mês em cada compra**: a previsão do banco muda, e o histórico guardaria a antiga.
- **Calcular sempre pelo dia cadastrado**: o fechamento muda alguns dias, e o banco já sabe em que fatura a compra ficou.
