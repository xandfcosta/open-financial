# 0037 — O código é aberto sob a AGPL

- **Status:** Aceita
- **Data:** 2026-12-29

## Contexto

O repositório vai ficar público. Sem licença, ninguém poderia usar o código. O app chega pela web, então uma versão
modificada pode ser oferecida como site sem que ninguém distribua uma cópia no sentido comum.

## Decisão

- O código fica sob a GNU AGPL 3.0. Quem distribui uma versão modificada, ou a oferece pela rede, abre o código dela.
- O que é de terceiros mantém a própria licença, com o texto ao lado do arquivo: o Datastar (MIT) e a fonte Archivo (OFL).
- Medição feita em conta real entra na documentação sem números que descrevam a vida financeira do dono, como quantas
  transações, contas e investimentos ele tem.

## Consequências

- Quem usa uma versão modificada pode conferir o que ela faz com os dados bancários.
- O dono pode mudar a licença do que ele escreveu. A contribuição de outra pessoa depende da autorização dela.
- Dependência nova precisa ter licença compatível com a AGPL.
- Os números antigos da documentação continuam no histórico do git.

## Caminhos não tomados

- **MIT**: mais simples, mas deixaria alguém fechar o app e vendê-lo.
- **GPL**: não obriga a abrir o código de quem só oferece o app como site.
- **Reescrever o histórico**: os números são genéricos, sem valores nem nomes de bancos, e o GitHub guardaria os commits
  antigos nos pull requests.
