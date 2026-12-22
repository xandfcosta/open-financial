# 0011 — Todo comando traz o próprio ID

- **Status:** Proposta
- **Data:** 2026-12-22

## Contexto

Quando o navegador encerra o service worker no meio de um `@post`, o Datastar
repete a requisição sozinho. No protótipo, um comando que já tinha gravado foi
gravado de novo, sem nenhum erro na tela.

## Decisão

Todo comando que muda dado leva um ID gerado antes do envio, e a repetição leva o
mesmo ID. O ID do evento deriva dele, então gravar de novo não tem efeito.

## Consequências

- Toque duplo e repetição automática deixam de duplicar dados.
- O HTML de cada formulário ou botão que grava precisa nascer com um ID, e a
  resposta troca esse ID por outro.
- Tarefa longa também se repete do começo: a sincronização precisa aceitar isso.

## Caminhos não tomados

- **Desligar a repetição do Datastar**: o dono veria a falha sem saber se a
  mudança foi gravada.
- **Procurar evento parecido e recente**: confundiria repetição com duas mudanças
  legítimas.
