# 0033 — O tipo de operação completa o texto, e o documento nunca é guardado

- **Status:** Aceita
- **Data:** 2026-12-28

## Contexto

O Pluggy manda, em cada transação, o tipo da operação e quem está nas duas pontas. O app não guardava nenhum dos dois, e
sugeria "Nunca contar" ([0028](0028-o-dono-manda-nunca-contar-as-de-mesmo-nome.md)) só pelo texto, que muda de banco para
banco.

Em duas conexões reais ([medições](../docs/medicoes.md)):

- a aplicação feita à mão tem o mesmo tipo da automática;
- um banco manda a aplicação com o tipo do resgate;
- vários lançamentos vêm como `OUTROS`, até compra de título e rendimento;
- alguns nomes trazem o CPF ou o CNPJ dentro deles;
- o nome do dono nunca veio.

## Decisão

- O evento `TransactionOperationRecorded` guarda o tipo, como o banco o escreve, e o nome da outra ponta: quem pagou o que
  entrou ou recebeu o que saiu. O que o banco não disse é nulo.
- CPF, CNPJ, agência e conta não são lidos. O documento que vem dentro do nome é tirado antes de gravar
  (`withoutDocument`): os arquivos do Drive não são cifrados
  ([0006](0006-o-drive-transporta-eventos-em-arquivos-imutaveis.md)).
- O nome do dono não é guardado, mesmo que o banco o mande.
- O cartão fica de fora: o tipo é "pagamento" para toda compra, e o nome não vem.
- O tipo só completa o texto na sugestão. Se é investimento, basta o texto falar em automático. Se é outra coisa, como um
  Pix, o app não sugere. Ausente ou `OUTROS`, vale o texto, como antes.
- Rendimento nunca é sugerido, com qualquer tipo.
- A transação com CPF ou CNPJ na descrição também não: é pagamento a alguém (`hasDocument`). Sem pontuação, o número só
  conta como documento se os dígitos verificadores baterem.
- A ficha mostra os dois em "Dados do banco". Se é aplicação ou resgate, quem diz é o sinal.

## Consequências

- As transações já importadas recebem os dados na próxima leitura, até onde o banco ainda as mostra. É um evento a mais por
  transação, uma vez.
- Um aparelho com a versão antiga avisa que precisa ser atualizado, como em todo evento novo.
- O banco que para de informar não apaga o que já informou.
- A descrição que vem do banco não muda: ela identifica as parecidas. Se ele põe um documento nela, ele continua lá.

## Caminhos não tomados

- **Sugerir só pelo tipo**: perguntaria pelas aplicações que o dono faz e organiza à mão.
- **Pôr os campos em `TransactionImported`**: mudaria um formato já gravado.
- **Guardar as duas pontas**: a do dono não diz nada a ele, e o nome dele iria ao Drive em cada transação.
