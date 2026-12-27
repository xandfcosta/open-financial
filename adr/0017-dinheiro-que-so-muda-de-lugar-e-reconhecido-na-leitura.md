# 0017 — Dinheiro que só muda de lugar é reconhecido na leitura

- **Status:** Aceita
- **Data:** 2026-12-24

## Contexto

Transferir entre contas próprias não é renda nem gasto, e pagar a fatura contaria de novo compras que
já contaram. O Pluggy tem categorias para os dois casos, mas elas podem vir vazias fora do período de
teste.

## Decisão

- São duas pontas do mesmo movimento uma saída de conta e uma entrada em outra conta do dono, com o
  mesmo valor e a mesma moeda e até 3 dias entre elas. Se a entrada é num cartão, é pagamento de fatura.
- Cada transação entra num par só. Ganha o par mais próximo no tempo, e o empate sai dos IDs: todo
  aparelho forma os mesmos pares.
- O par mais próximo cede quando trocar dá par a mais uma transação. O dinheiro que vai de uma conta a outra
  passando por uma terceira tem quatro pontas iguais, e a passagem pelo meio não pode contar como gasto.
- Entrada no cartão sem a outra ponta é pagamento quando o texto diz isso, como "Pagamento recebido".
- O par é calculado na leitura, com todas as transações, e nunca vira evento.
- A escolha do dono (`MonthCountSet`) vale mais. Se ele manda contar uma ponta, ela não forma par, e a
  outra também volta a contar, a menos que combine com outra transação.
- Aplicação e resgate, reconhecidos pelo texto, nunca formam par. A aplicação pode ser de Metas ou de
  Liberdade Financeira, e o resgate pode cumprir uma meta ou pagar uma conta: quem decide é o dono.
- Compra no cartão contava no mês da compra, e a parcela, no dia em que o banco a lança. Agora as duas contam no mês em
  que a fatura fecha ([ADR 0029](0029-a-compra-do-cartao-conta-no-mes-em-que-a-fatura-fecha.md)).

## Consequências

- Nenhuma transação some: ela continua na lista, com o motivo e o jeito de corrigir.
- Melhorar a regra corrige os meses antigos sem evento novo.
- Dois valores iguais por coincidência saem das somas até o dono corrigir.
- Conectar uma conta pode formar pares em meses passados e mudar as somas deles.
- Cada tela lê todas as transações do aparelho, e não só as do mês.
- Alguns eventos trazem o campo `countsIn`, de uma versão de teste que recalculava o mês da parcela. O app
  o ignora; não reaproveite o nome.

## Caminhos não tomados

- **Contar cada parcela um mês depois da anterior**: a parcela segue a fatura, e a data do banco já diz isso.
- **Gravar o par como evento**: dois aparelhos gravariam pares diferentes, e a regra antiga ficaria no
  histórico.
- **Usar a categoria do Pluggy**: é paga e pode vir vazia.
- **Reconhecer pelo texto a saída que paga a fatura**: se o cartão não está no app, a fatura é o único
  registro do gasto.
- **Contar as compras no mês em que a fatura vence**: depende do dia do fechamento, que o app ainda não
  conhece (ALE-800).
