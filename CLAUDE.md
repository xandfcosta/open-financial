# open-financial

PWA de controle financeiro pessoal. Os dados vêm do Pluggy, ficam no aparelho e
pertencem ao dono. Não existe servidor nosso.

O porquê de cada regra está em `adr/`. **Leia o ADR antes de contrariar a regra.**
ADR em "Proposta" ainda não foi provado: não trate como fato. Os termos do projeto estão no
[CONTEXT.md](CONTEXT.md).

**Estado atual:** o app em `src/` sincroniza com o Pluggy e mostra contas e
transações, que o dono marca com tags e divide em seis orçamentos. Os aparelhos trocam eventos pelo Google Drive ao abrir e, com
o app na tela, a cada 30 segundos. O que já se
mediu, e o que falta provar, está em [docs/medicoes.md](docs/medicoes.md).

## Arquitetura

Hono no service worker, Datastar na tela
([0003](adr/0003-o-hono-roda-no-service-worker-e-o-datastar-desenha-a-tela.md)),
em três camadas ([0004](adr/0004-o-hono-se-divide-em-app-dominio-e-data.md)):

| Camada | Contém | Pode importar |
|---|---|---|
| `src/app` | rotas, casos de uso, HTML | `domain` |
| `src/domain` | eventos, projeções, regras, portas | nada |
| `src/data` | IndexedDB, Pluggy, Drive, cifra | `domain` |

A entrada do service worker liga `data` a `app`. O Biome barra importação na direção
errada; não contorne a regra com `biome-ignore`.

## Regras

**Service worker**
- Nada que importe vive só em variável global: ele morre a qualquer momento.
- Tarefa longa grava cada etapa e retoma de onde parou. Ela não depende da tela que a pediu:
  sair da tela cancela a resposta, e não o trabalho (`streamFragments`).
- Prefira HTML curto. SSE é para progresso e para a conexão ao vivo.
- O Datastar corta o `@get` quando a tela some e o refaz do zero quando ela volta. Se
  isso atrapalhar, use `openWhenHidden: true`.
- O que o app faz sozinho com a tela aberta parte da conexão ao vivo (`/live`). Ela nunca tira o
  dono da tela, nem para renovar o acesso ao Google.
- A conexão ao vivo dura 30 segundos e é reaberta: o navegador encerra o worker que demora, e uma
  versão nova só assume quando a atual não tem resposta pendente. Com uma esperando, a tela só
  reconecta depois de `UPDATE_PAUSE_MS`: antes disso, a atual não para e a troca trava.
- Versão nova espera a sincronização terminar. A tela antiga recarrega assim que não houver folha aberta nem campo em uso
  (`reloadWhenIdle`), e até lá não recebe HTML da nova. A folha aberta ainda se guarda pela versão nova: rota que muda de
  campos aceita também o envio da anterior.
- O Datastar repete requisição interrompida. Todo comando que grava traz o próprio
  ID ([0011](adr/0011-todo-comando-traz-o-proprio-id.md)).

**Avisos da sincronização** ([0034](adr/0034-a-sincronizacao-e-os-avisos-dela-moram-no-badge.md))
- Moram no badge, e não nas telas. A ordem é a de `syncWarnings`, e cada um traz a ação que o resolve.
- A volta do Google leva na hora à tela de antes, e o app termina de conectar sozinho: o que demora não segura a resposta.

**Eventos** ([0005](adr/0005-o-estado-se-projeta-de-eventos-imutaveis.md))
- Evento gravado não muda nem some. Formato novo é versão nova, e a antiga
  continua sendo lida.
- Evento e projeção são gravados na mesma transação do IndexedDB.
- Mudar o formato do banco local é acrescentar um passo ao fim de `FORMAT_STEPS`. Passo já publicado não muda.
- Projeção é função pura: sem relógio, sorteio ou rede.
- O que um fato muda se diz só em `applyFacts`. Gravar, receber e refazer do zero passam por ele, e dão o mesmo resultado.
- O arquivo exportado se importa pelo mesmo caminho do Drive (`receive`). Um só evento inválido recusa o arquivo inteiro
  ([0007](adr/0007-os-dados-locais-ficam-no-indexeddb.md)).
- O tipo diz o que aconteceu, no particípio: `TagSet`, não `SetTag`.

**Orçamentos** ([0016](adr/0016-a-divisao-em-orcamentos-e-guardada-por-mes.md))
- A divisão é de cada mês. Mudar um mês nunca altera outro que já começou.
- Os limites somam sempre a base, ao centavo (`limitsOf`).
- Metas e Liberdade Financeira guardam: o valor aparece em violeta, sem sinal, fora dos gastos.
- O Início e o Orçamento somam com o mesmo `monthBudget`: um número novo sai dele ou de `month-summary.ts`.
- O ajuste ainda não salvo mora no `sessionStorage` da aba, por mês. Só o que foi salvo vira evento.

**Tags** ([0014](adr/0014-cada-transacao-tem-no-maximo-uma-tag.md), [0041](adr/0041-o-valor-se-divide-entre-tags.md))
- A transação tem uma tag ou nenhuma, e o dono pode mandar partes do valor para outras (`split`). O resto fica na dela.
- Soma ou filtro por tag, orçamento ou tipo passa por `partsOf`, e nunca lê `tagId` direto da transação inteira.

**Sobra do mês** ([0026](adr/0026-a-sobra-do-mes-e-calculada-e-passa-adiante.md))
- É calculada na leitura (`carryInto`) e nunca gravada. O dono escolhe o mês em que ela começa (`CarryStartSet`).
- Começa com o saldo das contas menos a fatura fechada e não paga (`openingBalance`), e não em zero
  ([0030](adr/0030-a-sobra-comeca-com-o-saldo-real-das-contas.md)).
- Entra já na virada do mês, em Brasília. Até o dia 5, ou enquanto faltar ler um banco, a tela avisa que ela pode mudar
  ([0043](adr/0043-o-mes-que-vira-sincroniza-na-hora-e-a-sobra-ja-entra.md)).
- Soma em "Entrou" (a falta, em "Gastou") só no resultado do mês, com o valor dela embaixo. A sobra aumenta a base
  dos orçamentos (`surplusOf`). Não entra nos gastos por dia e por tag nem nas barras do mês a mês.

**Início**
- O aviso de gasto sem tag só existe no cartão "Por tag", em Despesas.
- O Patrimônio tem três linhas. O detalhe das contas, dos cartões e dos investimentos fica nas telas próprias.

**Fora do mês** ([0017](adr/0017-dinheiro-que-so-muda-de-lugar-e-reconhecido-na-leitura.md))
- Transferência entre contas do dono e pagamento de fatura saem das somas, e nunca do histórico.
- O reconhecimento é calculado na leitura (`markOwnMovements`). A escolha do dono sempre vale mais.
- As marcas da leitura saem todas de `markTransactions`, porque uma depende da outra. Marca nova entra ali, e teste que
  precise de mais de uma usa ela.
- `StoredTransaction` é a gravada, e `Transaction`, a já marcada. Somar e listar pedem a marcada; decidir o que gravar pede a
  gravada, em que `excluded` é só a escolha do dono. `AnyTransaction` é para o que dá no mesmo com as duas.
- O tipo de operação (`operation`) só completa o texto na sugestão: a aplicação à mão tem o mesmo tipo da automática. CPF e
  CNPJ nunca são guardados, nem dentro do nome
  ([0033](adr/0033-o-tipo-de-operacao-completa-o-texto-e-o-documento-nunca-e-guardado.md)).
- Aplicação e resgate nunca saem sozinhos: quem diz o que são é o dono. Ele pode mandar nunca contar as de mesmo nome
  numa conta (`markIgnoredNames`), e o app só sugere ([0028](adr/0028-o-dono-manda-nunca-contar-as-de-mesmo-nome.md)).
- A escondida (`hidden`) também tem `excluded`: fica fora de tudo, menos do que sobra. O que sobra soma `carriedCents`
  ([0031](adr/0031-o-dono-pode-so-esconder-uma-transacao.md)).
- A lista esconde o que não conta no mês até o dono pedir (`showOutside`), e diz quantas escondeu. A fatura mostra tudo:
  o total dela é o do banco.

**Edições do dono** ([0023](adr/0023-o-dono-edita-nome-e-mes-sem-tocar-no-que-veio-do-banco.md))
- Na tela, o nome sai de `nameOf`. Reconhecimento usa `description`, que é o do banco.
- O nome do banco, da conta e do cartão na tela sai de `withChosenNames`. `ledger.accounts()` traz o que veio do banco.
- Toda escolha do dono numa transação mora em `owner-choices.ts`: o que a grava e como ela passa para a que fica no lugar, quando
  o banco troca o ID ou ele junta duas. Evento novo também diz, em `changes.ts`, se é mudança do dono.
- Soma do mês usa `countedCents`, a parte que o dono mandou contar. Fatura, saldo e reconhecimento usam `cents`
  ([0027](adr/0027-o-dono-diz-quanto-da-transacao-conta.md)).
- A descrição guarda `#código` para citar outra transação, e a tela mostra sempre o nome (`readNote`, `storedNote`). A conta
  do código não pode mudar ([0032](adr/0032-a-descricao-cita-outra-transacao-e-mostra-o-nome-dela.md)).
- As ligadas por citação formam um grupo (`linkedGroups`), que segue a cadeia inteira. A conta dele usa `cents` e só existe
  na folha do grupo ([0042](adr/0042-as-ligadas-se-veem-juntas-num-grupo.md)).
- As transações de um mês saem de `transactionsIn` ou `listedIn`, pelo mês de referência, e nunca do começo do dia.

**Transações à mão** ([0024](adr/0024-o-dono-cria-transacoes-e-o-app-avisa-da-repetida.md))
- Têm `manual`. O banco nunca as muda nem remove, e elas ficam fora do saldo, da fatura e das transferências.
- A que parece repetida (`markTwins`) conta até o dono decidir. O app nunca junta sozinho.

**Recorrentes** ([0022](adr/0022-o-app-sugere-o-gasto-recorrente-e-o-dono-decide.md))
- Só é recorrente o que o dono confirma. O app sugere (`findRecurring`), e sugestão nunca entra em soma.
- A escolha vale para o nome, comparado sem números, e não para uma transação.
- "Somam por mês" usa `countedCents` da última cobrança. A parte que conta nunca passa sozinha para a do mês seguinte. O
  aviso "Subiu" compara os valores do banco.

**Faturas** ([0019](adr/0019-a-fatura-e-a-do-banco-e-o-dia-e-so-previsao.md))
- `/bills` mostra todos os cartões, com poucas faturas de cada grupo. `?card=` mostra um só, com todas.
- O mês do vencimento identifica a fatura. Na tela, o nome dela é o do mês em que fecha (`billName`). O que o banco diz vale
  mais que a conta feita pelo dia.
- Passado o dia previsto, ela aparece fechada sem esperar o banco, e a seguinte abre
  ([0039](adr/0039-a-fatura-fecha-no-dia-previsto-e-leva-o-mes-em-que-fecha.md)).
- Sem o banco, a compra do dia do fechamento entra na fatura seguinte.
- A compra e a parcela contam no mês em que a fatura delas **fecha** (`markClosingMonths`), e não no do dia nem no do
  vencimento ([0029](adr/0029-a-compra-do-cartao-conta-no-mes-em-que-a-fatura-fecha.md)). A escolha do dono vale mais.

**Investimentos** ([0020](adr/0020-o-investimento-soma-ao-saldo-e-vem-numa-lista-so.md))
- Somam ao patrimônio pelo valor líquido (`cents`). "Livre hoje", em Contas, não os inclui. A tela deles mostra o bruto
  (`grossOf`), como o banco ([0040](adr/0040-investimentos-mostra-o-valor-antes-dos-impostos.md)).
- O evento leva a lista inteira da conexão. Só uma leitura completa do banco pode esvaziá-la.

**Dinheiro e datas**
- Dinheiro é inteiro em centavos, com a moeda junto. Nunca some ponto flutuante.
- O Pluggy manda a data em UTC, e a meia-noite de Brasília chega como 03:00. O dia da
  transação é calculado em `America/Sao_Paulo`, nunca cortando o texto da data.
  Dos bancos reais conferidos, nenhum manda 00:00 UTC, que cairia no dia anterior.

**Pluggy**
- O ID do Pluggy não é permanente
  ([0009](adr/0009-a-identidade-da-transacao-e-previsivel.md)). A que volta igual com outro ID é ligada à antiga
  (`relinkArrived`) e fica com as escolhas do dono. Na dúvida, quem liga é ele (`findLost`).
- Lista longa usa os endpoints `/v2`, com cursor. O `/transactions` por página já foi
  desligado.
- O banco muda uma vez por dia. Sozinho, o app só lê a conexão cuja hora de atualização mudou (`isUpToDate`); o botão e a
  primeira do mês leem sempre ([0035](adr/0035-o-app-so-le-o-banco-que-mudou.md)).
- O campo `type` diz se o dinheiro entrou (`CREDIT`) ou saiu (`DEBIT`). O sinal do
  valor não serve: no cartão ele vem invertido. Normalize na entrada.
- Transação só é dada como removida quando o banco terminou de atualizar e ela está
  dentro do período que ele mostrou.
- A chave e cada Item ID são conferidos no Pluggy antes de serem guardados. Recusados, nada muda.
- O detalhe da conta (`AccountDetailRecorded`) guarda só o que o banco informou. Campo ausente não vira zero.
- O logo do banco é baixado uma vez e servido pelo próprio app
  ([0018](adr/0018-o-logo-do-banco-vem-do-pluggy-e-fica-no-aparelho.md)).
- Reaproveite a API key enquanto valer e respeite o `429`.
- Falha de sincronização nunca apaga dado local.

**Google Drive** ([0006](adr/0006-o-drive-transporta-eventos-em-arquivos-imutaveis.md))
- Só a permissão `drive.file`. Arquivo de eventos nunca é alterado. Só vai para a lixeira o que foi juntado em outro, depois
  de relido no Drive (`joinFiles`, [0036](adr/0036-o-app-junta-os-arquivos-pequenos-do-drive.md)).
- Mudança do dono chama `checkSoon`; o que o app faz sozinho chama `check`, que não mostra
  erro. `run` é para o toque do dono e para a sincronização.
- Trocar de conta apaga o que se sabia do Drive (`connectDrive`) e só acontece sem troca em andamento:
  senão, o que está na conta antiga pareceria já entregue na nova.
- Com o app aberto, o acesso se renova numa página escondida, uma tentativa por acesso
  ([0025](adr/0025-o-acesso-ao-google-se-renova-numa-pagina-escondida.md)). Falhou, vale o aviso do badge.
- Evento recebido pode ser anterior aos daqui: refaça a projeção, não aplique por cima.
- O que falta enviar sai da comparação do histórico com o que se viu no Drive (`createPending`).
  Não guarde uma fila à parte: ela poderia discordar dos eventos.

**Mês na tela**
- Quem troca o mês da tela é o `monthPicker`. O `monthGrid` são os meses dentro de um seletor.
- O menu leva o mês que o dono está vendo (`src/client.ts`, no `sessionStorage` da aba). Toda tela com `#month` lê
  `?month=`; sem ele, mostra o atual.

**Visual** ([0013](adr/0013-o-visual-usa-tailwind.md), [0015](adr/0015-o-visual-tem-cores-com-sentido-e-uma-fonte-propria.md))
- Cada cor do tema tem um sentido só: verde é bom, vermelho é ruim, amarelo é a sincronização
  pedindo atenção. A referência das telas novas é `docs/design/prototipo.html`.
- `src/assets` vai como está para a raiz do site. O `datastar-rocket.js` ali é o pacote
  oficial v1.0.5, com o Rocket, copiado do repositório porque o do npm é um beta antigo.
- Gráfico de rosca é o `donut` de `src/app/views/donut.ts`. Componente do Rocket só para o que se redesenha
  sozinho na página ([0021](adr/0021-o-componente-de-tela-usa-o-rocket.md)).
- Tailwind, com as cores do tema em `src/app/styles.css`. Nome de classe aparece
  inteiro no código.
- Espera só aparece no que depende do Google, do Pluggy ou da internet. O que deu certo vira aviso
  curto (`toast`); o que falhou fica ao lado de quem pediu, com o texto digitado no lugar.
- A folha (`sheet`) fica fora do que a conexão ao vivo redesenha. O que o dono digita mora nela ou
  num formulário com `data-ignore-morph`.
- Na ficha, campo com opções é uma linha que abre um seletor (`picker.ts`), e nunca um `select`. Na da transação a escolha
  se grava ao tocar (`savedRow`); na de criar, vai com o resto (`fieldPickerRow`).
- O que se digita na ficha se guarda junto, num botão só (`typed-form.ts`): o campo diz de qual formulário é com
  `form="…"`. O que se muda pouco fica em "Mais opções", e a linha dela diz o que foge do comum. O que veio do banco e não muda fica à parte, em "Dados do banco".
- `style="…"` no HTML é barrado pela CSP. Isso inclui o `display:none` que o
  `data-show` costuma pedir.

**Segurança** ([0008](adr/0008-segredos-cifrados-e-credencial-so-no-aparelho.md))
- Credencial, token, senha ou dado bancário real não entra em log, URL, teste,
  fixture, commit ou conversa. Teste usa dado inventado.
- Credencial não entra em signal do Datastar: signals vão em toda requisição.
- Nenhum script de terceiros, `unsafe-eval` ou `unsafe-inline`.
- Mudou o que o app guarda, envia ou apaga? Atualize `src/assets/privacy.html` e a data dela na mesma mudança.
- Texto vindo do banco é entrada não confiável: sempre escapado, nunca dentro de
  uma expressão do Datastar.

## Idioma

**Identificador em inglês, texto que uma pessoa lê em português**
([0012](adr/0012-identificador-em-ingles-texto-em-portugues.md)).

- **Inglês:** variável, função, tipo, campo, arquivo, tipo de evento, chave gravada,
  rota, id, classe CSS e sinal do Datastar, este em `snake_case`.
- **Português:** tela, mensagem de erro, comentário, descrição de teste,
  documentação e commit.

## Comandos

```sh
pnpm dev         # gera e abre em http://localhost:4173
pnpm check       # Biome (estilo, erros e direção das camadas) e tipos
pnpm fix         # corrige o que o Biome sabe corrigir
pnpm test        # domínio e Pluggy
pnpm e2e         # Chromium real contra um Pluggy de mentira
pnpm verify      # tudo acima, sem o fix
```

O `pnpm install` liga o hook de commit. Ele barra o commit que leva um valor do `.env` e
corrige com o Biome os arquivos.

## Trabalho

- **Rode `pnpm verify` antes de qualquer merge na `main`.** Falhou, não mergeia.
  O GitHub roda o mesmo comando em cada pull request.
- Regra de domínio nasce com teste. Projeção também é testada com eventos
  repetidos e fora de ordem.
- Teste nenhum depende do dia, da hora ou do fuso de quem roda. Todos vivem em 16/12/2026, ao meio-dia
  (`scripts/fixed-clock.mjs`); quem precisa de outro dia o escreve no próprio teste.
- Mudança em service worker, offline ou cifra se prova no navegador, não só em
  teste unitário.
- Regra financeira que não está clara no código nem nos ADRs: pergunte.
- Dependência nova precisa de motivo: ela roda ao lado de dados bancários.
- Mudou uma decisão? Escreva o ADR na mesma mudança.

## Entrega

1. Mudança pronta e com `pnpm verify` verde: publique no servidor local e passe ao dono um
   roteiro de teste, sem commit.
2. **"Funcionou" do dono autoriza a entrega inteira daquela mudança:** commit, envio, PR em
   rascunho, tirar do rascunho e mergear com a CI verde no mesmo commit, apagar a branch e o
   worktree e concluir a issue no Linear. Não peça licença de novo para cada passo.
3. Pare e avise se a CI falhar, se a `main` tiver mudado ou se algo além do testado entrar no PR.
4. Começar a issue seguinte depende do dono.

Mudança que não dá para testar no app, como regra ou documentação, fica no PR em rascunho até
o dono revisar.
