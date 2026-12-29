# O que o protótipo mediu

Um protótipo testou os limites da arquitetura antes de o app começar
([0010](../adr/0010-o-prototipo-testa-limites-antes-da-estrutura.md)). A pasta saiu do
projeto em 2026-12-22. O código, inclusive o do Google Drive, está no histórico:
`git show 46188d4:prototype/src/drive.ts`.

## O que se mediu

Chromium 155 de desktop, sem interface, em Linux.

| Limite | Resultado |
|---|---|
| Hono responde de dentro do service worker | passou |
| Datastar com CSP sem `unsafe-eval` | passou |
| SSE chega aos poucos | passou |
| SSE com silêncio de 45 s, e por 6 min | passou |
| Service worker morto e acordado | dados e cofre preservados |
| Morte no meio de um SSE | o Datastar recomeça do início |
| Morte no meio de um `@post` | **grava duas vezes** se o comando não tiver ID |
| Duas abas gravando juntas | nenhuma escrita perdida |
| Offline, com a hospedagem fora do ar | abre, grava e reabre |
| Pluggy chamado do service worker | sandbox lido do login às transações |
| Datas do Pluggy no sandbox | quase todas às 03:00 UTC, meia-noite de Brasília |
| Datas do Pluggy com bancos reais, pelo Meu Pluggy | a hora da compra ou 03:00 UTC; nenhuma às 00:00 UTC |
| Datas das parcelas num cartão real | a primeira na compra, as outras quando a fatura vira |
| Detalhes de um cartão real, pelo Meu Pluggy | limite, disponível, mínimo, vencimento e bandeira vieram; o fechamento, não |
| Faturas de um cartão real (`/bills`) | 16, todas com fechamento e vencimento, às 00:00 UTC |
| Mês da fatura dado a cada compra (`billForecastDate`) | igual ao mês do vencimento nas 246 compras já faturadas |
| Soma das compras contra o total do banco | 12 de 16 faturas ao centavo, 2 por centavos; as 2 mais antigas têm compras fora do período lido |
| Compra no dia do fechamento, num cartão real | na fatura seguinte, 12 de 12 |
| Dia do fechamento, num cartão real | 4 dias diferentes em 16 faturas |
| Investimentos de duas conexões reais (`/v2/investments`) | 5 e 48, das quais 14 já resgatadas e zeradas |
| Valor da aplicação (`balance`) | líquido nas 39 em aberto: o bruto menos os impostos |
| Compras de CDB contra as aplicações que saem da conta | 26 e 26, nos mesmos 18 dias |
| Rendimento dos CDBs pelo valor aplicado (`amountOriginal`) | de 13,5% a 14,5% ao ano, como o CDI |
| `operationType` em três contas correntes reais | em todas as 514 transações; no cartão, sempre "pagamento" nas compras |
| Aplicação feita à mão contra a automática | os mesmos tipos; num banco, a aplicação vem com o tipo do resgate |
| Nome da outra ponta nas mesmas contas | em 236 de 514; em parte deles, com CPF ou CNPJ junto |
| Cheque especial e aplicação automática em contas reais | informados, inclusive como zero |
| `providerId` no fluxo básico do sandbox | ausente, como documentado |
| `providerId` em quatro contas reais, pelo Meu Pluggy | ausente nas 794 transações |
| ID do Pluggy no fechamento da fatura de um cartão real | não mudou em 3 fechamentos: as 52 compras lidas antes deles continuam com o mesmo |
| As mesmas contas reais lidas por dois aparelhos | 794 transações, todas com o mesmo ID nos dois |
| Frequência de atualização de duas conexões do Meu Pluggy | uma vez por dia, 24 horas depois da anterior; a hora escorrega alguns minutos por dia |
| Demora entre a compra no cartão e ela aparecer | até 3 dias, nas mesmas 52 compras |
| Transações reais cujo dia em UTC não é o de Brasília | 92 de 794, todas feitas à noite |
| Página do `/v2/transactions` | sempre de 500, sem como mudar; a maior conta real tem 464 e cabe numa só |
| Continuar a lista real a partir do meio, com o cursor | sem falta nem repetição, em 9 pontos de duas contas |
| `/transactions` por página | já desligado: responde 410 |
| Login e gravação no Google Drive de verdade | passou, em teste manual |
| Arquivo gravado num aparelho e lido em outro | passou, no Drive de verdade |
| Juntar no Drive de verdade os 26 arquivos de um aparelho | viraram um, com os 2.550 eventos; o que foi para a lixeira ainda é lido pelo ID |
| Baixar o histórico de quatro aparelhos do Drive, com 67 arquivos e 1,6 MB | de 3,6 a 5,6 s; só os quatro maiores, cerca de 1 s |
| Renovar o acesso com `prompt=none`, com várias contas abertas | recusado: `interaction_required` |
| O mesmo, indicando a conta em `login_hint` | renovou sem tela |
| O mesmo, numa página escondida dentro do app, no Chrome do computador | renovou em 0,6 s, sem sair da tela |
| Trocar o código ou renovar sem o Client Secret, com PKCE | recusado: `client_secret is missing` |
| Android, pelo Tailscale: instalar, Drive, renovação e offline | passou, em teste manual |
| Tela bloqueada durante um `@get` | o Datastar recomeça do zero, salvo com `openWhenHidden: true` |
| Armazenamento persistente | não concedido neste ambiente |

Tempo por volume, na faixa das execuções feitas:

| Eventos | Gravar tudo | Ler | Projetar | Cifrado |
|---|---|---|---|---|
| 10 mil | menos de 1 s | até 0,2 s | menos de 0,1 s | 156 KB |
| 50 mil | 3 a 7 s | 0,3 a 0,9 s | 0,1 s | 775 KB |
| 100 mil | 6 a 17 s | 0,6 a 2,7 s | 0,2 s | 1,5 MB |

Os eventos são inventados e repetitivos, então dados reais devem comprimir menos.

## O que falta provar

- Uma transação real recriada com outro ID, e a ligação automática dela
  ([0009](../adr/0009-a-identidade-da-transacao-e-previsivel.md)).
- Uma conta real com mais de 500 transações, em que o próprio Pluggy manda o cursor.
- Renovação do acesso ao Drive depois de dias sem uso.
- Renovação na página escondida no Android e no Firefox.
- iPhone.
- Android com a tela bloqueada por muito tempo.
- Firefox.
