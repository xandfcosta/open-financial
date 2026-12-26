# 0024 — O dono cria transações, e o app avisa quando o banco manda a mesma

- **Status:** Aceita
- **Data:** 2026-12-26

## Contexto

Há compra que o banco demora a mandar, e há a que ele nunca manda. O dono quer lançá-la na hora, numa conta ou num
cartão que já existe. Depois, o banco pode mandar a mesma, e ela contaria duas vezes.

## Decisão

- A criada à mão é um evento só, inteiro (`ManualTransactionRecorded`). Corrigir grava outro com o mesmo ID. O ID sai
  do comando, então um comando repetido não cria outra.
- O dono corrige tudo nela e pode apagá-la. Apagar é definitivo: uma correção feita em outro aparelho não a traz de volta.
- O banco nunca a altera nem remove (`reconcile`).
- Ela entra no mês e no orçamento. O saldo da conta e a fatura do cartão continuam os do banco.
- Ela nunca forma par de transferência ou de pagamento de fatura.
- Uma do dono e uma do banco parecem a mesma com conta, moeda e valor iguais e até 5 dias entre elas. Cada uma forma um
  par só, com a mais próxima. O par é calculado na leitura (`markTwins`).
- O app só avisa. As duas contam até o dono juntar (`TransactionsMerged`) ou dizer que são diferentes
  (`TwinDismissed`).
- Ao juntar, fica a do banco. Ela recebe a tag, o nome, o mês, o orçamento e a escolha de contar da do dono, menos onde
  ele já tinha escolhido na do banco. A que já foi juntada não serve de par para outra.

## Consequências

- Enquanto o dono não decide, o gasto conta em dobro. O aviso fica no alto das Transações e nas duas linhas.
- A compra lançada à mão no cartão não aparece na fatura até o banco a mandar.
- Juntar grava vários eventos na mesma transação do IndexedDB, em duas transações do dono (`perform`).

## Caminhos não tomados

- **Juntar sozinho**: dois cafés de mesmo preço na mesma semana são duas compras.
- **Conta "Dinheiro"**: o dono desistiu dela. Toda transação é de uma conta ou de um cartão do banco.
- **Somar ao saldo**: o saldo é o que o banco diz, e a compra pode já estar nele.
