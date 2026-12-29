# 0019 — A fatura é a que o banco diz, e o dia só serve de previsão

- **Status:** Aceita
- **Data:** 2026-12-25

## Contexto

O combinado era o dono cadastrar o dia do fechamento, e a compra do próprio dia entrar na fatura que fecha.
Num cartão real, pelo Meu Pluggy, o banco informou mais do que se esperava: as faturas fechadas, com total e
datas, e o mês da fatura de cada compra. O fechamento mudou de dia entre um mês e outro, e nenhuma
compra feita no dia do fechamento entrou na fatura que fechava: todas foram para a seguinte.

## Decisão

- A fatura é identificada pelo mês em que vence.
- O mês que o banco dá à compra vale sempre. Ele vem da fatura fechada ou, antes disso, da previsão do banco.
- Total, datas e pagamento da fatura fechada são os do banco.
- Só sem essa informação o app calcula, pelo dia da compra. A do dia do fechamento entra na **seguinte**. O dia que
  não existe no mês vira o último.
- Os dias saem da última fatura do banco. Se ele não mandar nenhuma, o app pede os dias ao dono (`CardBillDaysSet`).
- Fatura que ainda não veio do banco é a soma das compras, sem o pagamento da anterior, com datas "por volta de".
- A fatura aberta só deixa de estar aberta quando o banco manda a fechada ou quando passa o vencimento previsto.
  Sem faturas do banco, vale o dia cadastrado.

## Consequências

- Na primeira leitura depois da mudança, cada compra de cartão ganha um evento com o mês da fatura.
- Entre o fechamento e a chegada da fatura do banco, a que fechou ainda aparecia como aberta. Isso, e o nome da fatura na
  tela, mudaram no [ADR 0039](0039-a-fatura-fecha-no-dia-previsto-e-leva-o-mes-em-que-fecha.md).
- A fatura não mudava o mês em que a compra conta no orçamento. Isso mudou no
  [ADR 0029](0029-a-compra-do-cartao-conta-no-mes-em-que-a-fatura-fecha.md).
- A regra do dia do fechamento foi conferida num banco só.

## Caminhos não tomados

- **Pedir o dia a todos**: o banco já o informa, e um dia fixo erra quando o fechamento muda.
- **Adivinhar as parcelas futuras**: o total pareceria certo sem ser. A fatura aparece como incompleta.
