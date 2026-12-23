# 0011 — Todo comando traz o próprio ID

- **Status:** Aceita
- **Data:** 2026-12-22

## Contexto

Quando o navegador encerra o service worker no meio de um `@post`, o Datastar
repete a requisição sozinho. O próprio navegador também repete: ele religa o service
worker e entrega o mesmo pedido outra vez, sem a página saber. No protótipo, um comando
que já tinha gravado foi gravado de novo, sem nenhum erro na tela.

## Decisão

Todo comando que muda dado do histórico leva um ID, e a repetição leva o mesmo. O
aparelho lembra dos últimos 100, gravados na mesma transação que os eventos, e ignora o
que já viu.

O ID nasce no toque, e não com o HTML. Se viesse com o HTML, uma segunda escolha feita
antes da resposta levaria o ID da primeira, pareceria repetição e se perderia.

## Consequências

- Repetição automática deixa de duplicar dados. Toque duplo gera dois comandos, então
  cada regra também precisa ignorar o que não muda nada.
- Todo formulário que grava no histórico precisa de um campo para o ID.
- Tarefa longa também se repete do começo: a sincronização precisa aceitar isso.

## Caminhos não tomados

- **Derivar o ID do evento do ID do comando**: o ID do evento é o aparelho e o número
  dele, e é assim que se confere cada arquivo do Drive.
- **Desligar a repetição do Datastar**: o dono veria a falha sem saber se a
  mudança foi gravada.
- **Procurar evento parecido e recente**: confundiria repetição com duas mudanças
  legítimas.
