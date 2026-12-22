# open-financial

PWA de controle financeiro pessoal. Os dados vêm do Pluggy, ficam no aparelho e
pertencem ao dono. Não existe servidor nosso.

O porquê de cada regra está em `adr/`. **Leia o ADR antes de contrariar a regra.**
ADR em "Proposta" ainda não foi provado: não trate como fato.

**Estado atual:** só existe o protótipo de limites. As camadas abaixo valem para o
app, não para `prototype/` ([0010](adr/0010-o-prototipo-testa-limites-antes-da-estrutura.md)).

## Arquitetura

Hono no service worker, Datastar na tela
([0003](adr/0003-o-hono-roda-no-service-worker-e-o-datastar-desenha-a-tela.md)),
em três camadas ([0004](adr/0004-o-hono-se-divide-em-app-dominio-e-data.md)):

| Camada | Contém | Pode importar |
|---|---|---|
| `src/app` | rotas, casos de uso, HTML | `domain` |
| `src/domain` | eventos, projeções, regras, portas | nada |
| `src/data` | IndexedDB, Pluggy, Drive, cifra | `domain` |

A entrada do service worker liga `data` a `app`.

## Regras

**Service worker**
- Nada que importe vive só em variável global: ele morre a qualquer momento.
- Tarefa longa grava cada etapa e retoma de onde parou.
- Prefira HTML curto. SSE é para progresso.
- O Datastar corta o `@get` quando a tela some e o refaz do zero quando ela volta. Se
  isso atrapalhar, use `openWhenHidden: true`.
- O Datastar repete requisição interrompida. Todo comando que grava traz o próprio
  ID ([0011](adr/0011-todo-comando-traz-o-proprio-id.md)).

**Eventos** ([0005](adr/0005-o-estado-se-projeta-de-eventos-imutaveis.md))
- Evento gravado não muda nem some. Formato novo é versão nova, e a antiga
  continua sendo lida.
- Evento e projeção são gravados na mesma transação do IndexedDB.
- Projeção é função pura: sem relógio, sorteio ou rede.
- O tipo diz o que aconteceu, no particípio: `CategorySet`, não `SetCategory`.

**Dinheiro e datas**
- Dinheiro é inteiro em centavos, com a moeda junto. Nunca some ponto flutuante.
- O Pluggy manda a data em UTC, e a meia-noite de Brasília chega como 03:00. O dia da
  transação é calculado em `America/Sao_Paulo`, nunca cortando o texto da data.
  Falta conferir com bancos reais se algum manda 00:00 UTC, que cairia no dia
  anterior.

**Pluggy**
- O ID do Pluggy não é permanente
  ([0009](adr/0009-a-identidade-da-transacao-e-previsivel.md)).
- Lista longa usa os endpoints `/v2`, com cursor. O `/transactions` por página está
  sendo removido.
- No cartão, compra vem com valor positivo e pagamento com negativo; na conta é o
  contrário. Normalize o sinal na entrada.
- Reaproveite a API key enquanto valer e respeite o `429`.
- Falha de sincronização nunca apaga dado local.

**Segurança** ([0008](adr/0008-segredos-cifrados-e-credencial-so-no-aparelho.md))
- Credencial, token, senha ou dado bancário real não entra em log, URL, teste,
  fixture, commit ou conversa. Teste usa dado inventado.
- Credencial não entra em signal do Datastar: signals vão em toda requisição.
- Nenhum script de terceiros, `unsafe-eval` ou `unsafe-inline`.
- Texto vindo do banco é entrada não confiável: sempre escapado, nunca dentro de
  uma expressão do Datastar.

## Idioma

**Identificador em inglês, texto que uma pessoa lê em português**
([0012](adr/0012-identificador-em-ingles-texto-em-portugues.md)).

- **Inglês:** variável, função, tipo, campo, arquivo, tipo de evento, chave gravada,
  rota, id, classe CSS e sinal do Datastar, este em `snake_case`.
- **Português:** tela, mensagem de erro, comentário, descrição de teste,
  documentação e commit.

## Trabalho

- Regra de domínio nasce com teste. Projeção também é testada com eventos
  repetidos e fora de ordem.
- Mudança em service worker, offline ou cifra se prova no navegador, não só em
  teste unitário.
- Regra financeira que não está clara no código nem nos ADRs: pergunte.
- Dependência nova precisa de motivo: ela roda ao lado de dados bancários.
- Mudou uma decisão? Escreva o ADR na mesma mudança.
