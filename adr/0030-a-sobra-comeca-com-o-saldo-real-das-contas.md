# 0030 — A sobra começa com o saldo real das contas

- **Status:** Aceita
- **Data:** 2026-12-27

## Contexto

Pelo [ADR 0026](0026-a-sobra-do-mes-e-calculada-e-passa-adiante.md), a sobra começava em zero no mês escolhido. O dono
comparou o que sobrava com o saldo da conta menos a fatura, e o app mostrava mais. A diferença estava na largada: a
fatura que fechou antes do começo foi paga depois dele. As compras dela contam antes, o pagamento nunca conta, e o
dinheiro saiu da conta sem aparecer em mês nenhum. O erro passava de um mês para o outro.

## Decisão

- A sobra começa com o que havia de verdade: o saldo das contas quando o mês escolhido começou, menos as faturas que já
  tinham fechado e ainda não estavam pagas (`openingBalance`).
- O saldo daquele dia é o de hoje menos tudo o que se mexeu desde então, até o que não conta no mês. Ninguém o digita.
- O mês do começo mostra esse valor embaixo de "Entrou" ou de "Gastou", como sobra ou falta "no começo".
- Sem mês escolhido, vale o primeiro com transações.
- A fatura paga em parte antes do começo só deve o resto. A compra que o dono pôs do outro lado do começo conta uma vez.
- Ficam fora: a conta sem saldo, a de outra moeda, o cartão sem os dias da fatura e a transação à mão.

## Consequências

- O que sobra no mês aberto é o saldo das contas menos a fatura que fecha nele, fora o que o dono mandou não contar.
- Se o banco deixar de mandar uma transação, a diferença aparece no saldo do começo, e não no mês dela.
- Conectar uma conta soma ao começo o que já havia nela.
- Um saldo alto no começo aumenta a base dos orçamentos do primeiro mês, como qualquer sobra.

## Caminhos não tomados

- **O dono digitar o saldo**: ele teria que descontar a fatura à mão, e refazer a conta ao trocar o mês do começo.
- **Começar um mês antes**: o problema só muda de lugar, com a fatura do mês anterior.
- **Contar o pagamento da primeira fatura como gasto**: acertaria a fatura, e não o que havia na conta.
- **Partir do saldo que o banco dá ao cartão**: alguns somam nele as parcelas futuras, e outros, não.
