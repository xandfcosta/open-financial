# 0028 — O dono manda nunca contar as de mesmo nome, e o app sugere

- **Status:** Aceita
- **Data:** 2026-12-27
- **Mudou em parte:** a pergunta do app oferece "Só esconder" ([0031](0031-o-dono-pode-so-esconder-uma-transacao.md))

## Contexto

Alguns bancos aplicam sozinhos o dinheiro parado na conta e o resgatam quando há uma compra. O mesmo dinheiro aparece
várias vezes no extrato. O resgate parece renda e aumenta os limites dos orçamentos, e a aplicação parece gasto.

O [ADR 0017](0017-dinheiro-que-so-muda-de-lugar-e-reconhecido-na-leitura.md) não deixa aplicação e resgate saírem do mês
sozinhos: só o dono sabe o que são. Só que marcar uma por uma não acaba nunca, porque o banco repete isso toda semana.

## Decisão

- O dono pode mandar nunca contar as transações de um nome, numa conta. A escolha vira o evento `IgnoredNameSet` e
  vale para as que já existem e para as próximas.
- O nome é o do banco, comparado sem números, sinais e acentos, como nos recorrentes.
- A regra é aplicada na leitura (`markIgnoredNames`), depois do reconhecimento das transferências. Ela não grava nada em
  cada transação.
- O que o dono escolheu numa transação vale mais que a regra. Se ele cria a regra a partir de uma que tinha mandado
  contar, essa também sai.
- A criada à mão fica fora da regra.
- Quando o texto parece aplicação ou resgate automático, o app pergunta uma vez por conta, em Transações
  (`suggestIgnored`). Até a resposta, tudo conta. Recusada, a pergunta não volta.
- O texto que fala em rendimento ou remuneração não é sugerido: é renda de verdade.

## Consequências

- Os meses antigos se corrigem junto, e a sobra deles também.
- Desfazer a regra devolve todas às somas, menos as que o dono tirou uma a uma.
- Um banco com outro texto fica sem a pergunta, mas a regra funciona pela ficha.
- O rendimento que o banco só mostra dentro do resgate deixa de contar como entrada.

## Caminhos não tomados

- **Reconhecer só pelo texto**: cada banco escreve de um jeito, e um erro tiraria um resgate de verdade das somas.
- **Reconhecer pelo padrão de datas e valores**: os valores não batem ao centavo, porque o rendimento entra no meio.
- **Gravar a escolha em cada transação**: a próxima chegaria contando.
