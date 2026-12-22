# 0012 — Identificador em inglês, texto em português

- **Status:** Aceita
- **Data:** 2026-12-22

## Contexto

O dono já segue essa divisão no `tormenta20`, e trocar de regra entre projetos
custa atenção. Lá a rota é a exceção, em português, porque aparece na barra de
endereço. Aqui o app se usa instalado, sem barra de endereço.

## Decisão

O que o compilador consome é em **inglês**: variável, função, tipo, campo, arquivo,
pasta, tipo de evento, chave gravada, id, classe CSS, sinal do Datastar e **rota**.

O que uma pessoa lê é em **português**: tela, mensagem de erro, comentário,
descrição de teste, documentação e commit.

- Sinal do Datastar usa `snake_case`: o HTML passa nome de atributo para
  minúsculas, e `camelCase` ligaria outro sinal sem avisar.
- Tipo de evento é particípio: `CategorySet`, `TransactionImported`.

## Consequências

- As camadas do [0004](0004-o-hono-se-divide-em-app-dominio-e-data.md) são as pastas
  `app`, `domain` e `data`.
- O tipo do evento fica gravado para sempre, então a grafia precisa sair certa na
  primeira vez.
- A regra se confere na revisão, sem verificação automática.

## Caminhos não tomados

- **Rota em português, como no `tormenta20`**: recusada pelo dono; a pessoa quase
  não vê a rota num app instalado.
- **Domínio em português e o resto em inglês**: misturaria as duas línguas na mesma
  linha.
