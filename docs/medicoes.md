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
| Login e gravação no Google Drive de verdade | passou, em teste manual |
| Arquivo gravado num aparelho e lido em outro | passou, no Drive de verdade |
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

- Pluggy com bancos reais: frequência de atualização no uso pessoal, horário das
  datas e presença do `providerId`.
- Paginação com muitas transações contra a API de verdade.
- Renovação do acesso ao Drive depois de dias sem uso.
- Renovação na página escondida no Android e no Firefox.
- iPhone.
- Android com a tela bloqueada por muito tempo.
- Firefox.
- Troca de versão do service worker com o app aberto.
