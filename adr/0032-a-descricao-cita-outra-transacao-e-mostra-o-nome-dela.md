# 0032 — A descrição cita outra transação e mostra o nome dela

- **Status:** Aceita
- **Data:** 2026-12-28

## Contexto

Quando uma transação conta só em parte ([0027](0027-o-dono-diz-quanto-da-transacao-conta.md)), o resto veio de outra: um
resgate, um presente, uma ajuda de custo. A descrição dizia isso em palavras, sem caminho até ela.

O ID da transação no app é longo e traz o da conta, que muda quando o banco é reconectado
([0009](0009-a-identidade-da-transacao-e-previsivel.md)). O nome não serve de ligação: o dono pode mudá-lo, e duas
transações podem ter o mesmo.

## Decisão

- O que se guarda na descrição é `#` e um código de sete letras ou números. Ele é um resumo do ID que a citada tem no
  banco, sem a conta (`codeOf`), calculado na leitura.
- O dono nunca vê o código. Na tela, o nome da citada fica no lugar dele (`readNote`), e volta a ser código ao guardar
  (`storedNote`). Se duas citadas têm o mesmo nome, o dia entra junto.
- Ao digitar `#`, o app mostra as transações, pelo nome ou pelo valor. No computador a lista abre junto do campo e se usa
  pelo teclado. No celular é um seletor com a busca dentro.
- A descrição que cita alguém aparece como texto, com os nomes sendo links, e um toque abre o campo. Sem citação, o campo
  já está aberto.
- A ficha da citada mostra "Citada em", com a frase inteira.
- A que foi juntada a outra leva à que ficou. A que saiu da conta continua dizendo qual era, sem link.
- Se o código é de duas transações de valores diferentes, ele não leva a nenhuma. Se nenhuma o tem, é só texto.
- A citação não muda nenhuma soma.

## Consequências

- Nenhum evento novo. Um aparelho com a versão antiga mostra o código no texto.
- A conta do código não pode mudar. Outra quebraria as citações já escritas.
- Mudar o nome da citada no meio da descrição desfaz a citação, e ele vira só texto.
- Sem `providerId`, o ID é o do Pluggy, que muda na reconexão. Nesse caso a citação antiga leva à transação antiga.

## Caminhos não tomados

- **Mostrar o código no campo**: foi a primeira versão. Quem lê a frase não sabe de que transação ela fala.
- **Um campo "Ligada a", fora do texto**: não diz o motivo e pediria um evento novo.
- **Ligar a parte que não conta à entrada que a pagou**: só serve para gasto pago em parte, e a descrição serve para tudo.
- **Um editor de texto rico, com o link dentro do campo**: mais frágil nos teclados do celular.
- **Numerar as transações**: dois aparelhos sem conversar dariam o mesmo número a duas.
