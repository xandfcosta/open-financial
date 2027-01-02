# 0022 — O app sugere o gasto recorrente, e o dono decide

- **Status:** Aceita
- **Data:** 2026-12-26

## Contexto

O dono quer ver num lugar só o que se repete todo mês, como assinaturas e contas. O Pluggy não diz o que é recorrente.
O nome é a única pista em comum, e alguns bancos põem nele a data ou um código, que mudam a cada mês.

A primeira versão punha na lista tudo o que a regra achava. Com os dados reais, ela marcou transferências que não são
recorrentes: repetir o destinatário por alguns meses não diz por que o dinheiro foi.

## Decisão

- Só é recorrente o que o dono confirma. A escolha vira o evento `RecurrenceSet`, com o nome da transação como veio do
  banco, e vale para todas com esse nome.
- O app sugere o gasto com o mesmo nome em três cobranças seguidas ou mais, separadas por 24 a 38 dias. O nome é
  comparado sem números, sinais e acentos, e por moeda.
- Não é sugerido o que o dono já recusou, a compra parcelada ("2/10" e depois "3/10"), o que não conta no mês, o que se
  guarda, o que ainda vai cair e o que passou um mês inteiro sem vir.
- A sugestão é calculada na leitura (`findRecurring`), com todas as transações. Ela não entra em soma nenhuma e nunca
  é gravada.
- O valor pode variar: a tela usa o último e avisa quando ele sobe.
- A soma do mês usa a parte que o dono mandou contar da última cobrança
  ([0027](0027-o-dono-diz-quanto-da-transacao-conta.md)), como o Início e o Orçamento. O aviso de que subiu compara os
  valores do banco. (Mudou em 2027-01-01: antes, a soma usava o valor cheio.)

## Consequências

- Mudar a regra não exige mexer no histórico: o evento guarda o nome inteiro, e a comparação é refeita.
- Uma sugestão errada custa um toque, e não um número errado.
- Duas assinaturas com o mesmo nome se misturam: só a cobrança mais recente entra na soma.
- Quando for possível editar o nome (ALE-806), a comparação continua sendo pelo nome do banco.

## Caminhos não tomados

- **Pôr na lista o que o app reconhece**: foi o que se fez primeiro, e a soma do mês saía errada.
- **Não sugerir transferências**: o aluguel e a faxina muitas vezes são pagos assim.
- **Exigir o mesmo valor**: perderia a conta de luz e toda assinatura que reajusta.
- **Contar por mês do calendário**: o fim de semana empurra a cobrança do dia 31 para o mês seguinte.
- **Repetir sozinho a parte que conta no mês seguinte**: quem divide a conta pode não pagar, ou pagar outro valor. O dono
  liga as duas transações e diz quanto conta a cada mês.
- **Guardar a escolha em cada transação**: a do mês seguinte chegaria sem ela.
