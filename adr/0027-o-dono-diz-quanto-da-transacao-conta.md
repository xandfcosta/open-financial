# 0027 — O dono diz quanto da transação conta no mês

- **Status:** Aceita
- **Data:** 2026-12-27

## Contexto

Às vezes só uma parte de um pagamento é gasto do mês: a compra foi paga em parte com o resgate de uma meta, ou alguém
devolveu a metade em dinheiro vivo. Tirar o pagamento do mês e criar outro à mão, só com a diferença, deixa um
lançamento que não existe no banco e que se perde numa importação.

## Decisão

- A ficha tem "Valor que conta no mês" e "Descrição". Em branco, o valor é o do banco.
- O valor vai de um centavo ao total. Para não contar nada, há "Não contar no mês".
- As somas do mês, os orçamentos, os gastos por dia e por tag e a sobra leem `countedCents`.
- O que é do banco continua inteiro: a fatura, o saldo, o reconhecimento de transferência e de recorrente, o par da
  criada à mão e o filtro por valor. A lista mostra quanto conta e, à esquerda, o valor do banco menor e riscado.
- Se o banco corrige o valor e a parte escolhida não cabe mais, vale o valor novo.
- A descrição é livre, entra na busca e nunca muda uma soma.

## Consequências

- Cobre dinheiro vivo, conta dividida e resgate com o mesmo campo.
- Quem faz a subtração é o dono, e ele tira do mês os resgates que pagaram o resto.

## Caminhos não tomados

- **Ligar a compra aos resgates**: o app faria a conta, mas o dinheiro vivo não tem transação a que se ligar.
- **Contar a compra inteira e o resgate como entrada**: a sobra fica certa, mas o resgate aumentaria os limites dos
  orçamentos.
