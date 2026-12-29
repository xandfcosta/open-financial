# 0039 — A fatura fecha no dia previsto e leva o nome do mês em que fecha

- **Status:** Aceita
- **Data:** 2026-12-29

## Contexto

Pelo [ADR 0019](0019-a-fatura-e-a-do-banco-e-o-dia-e-so-previsao.md), a fatura só deixava de estar aberta quando o banco
mandava a fechada ou quando o vencimento passava, e o nome dela era o mês do vencimento.

Num cartão real, a fatura que fechou no fim de dezembro continuava aberta dias depois e aparecia como "janeiro". O dono
leu aquilo como as compras de dezembro e de janeiro somadas. Ele chama a fatura pelo mês em que ela fecha, que também é o
mês em que as compras contam ([0029](0029-a-compra-do-cartao-conta-no-mes-em-que-a-fatura-fecha.md)).

## Decisão

- Passado o dia previsto para fechar, a fatura aparece fechada, "aguardando o banco confirmar", e a seguinte abre.
- Se o banco mandar a fechada antes desse dia, a seguinte abre na hora.
- O total e as datas continuam sendo os do banco assim que ele os manda. Até lá, o total é a soma das compras.
- Na tela, a fatura tem o nome do mês em que **fecha**: o dia que o banco informou ou, sem ele, o previsto. Sem saber
  quando fecha, vale o mês do vencimento.
- O que identifica a fatura, nos eventos e no endereço, continua sendo o mês do **vencimento**.

## Consequências

- O fechamento muda alguns dias de um mês para outro: a fatura pode aparecer fechada um pouco antes ou depois do real.
- O mês que o banco dá à compra continua valendo. Se ele previr a compra nova para a fatura que já fechou, ela fica lá
  até o banco corrigir.
- Se o fechamento passar de um mês para outro, duas faturas podem ter o mesmo nome. As datas embaixo as distinguem.

## Caminhos não tomados

- **Continuar esperando o banco**: a fatura já fechada passava dias como aberta.
- **Trocar o identificador para o mês do fechamento**: mudaria os eventos já gravados, e o fechamento, ao contrário do
  vencimento, muda de mês.
- **Juntar os dois meses no nome** ("dezembro, vence em janeiro"): o vencimento já aparece embaixo.
