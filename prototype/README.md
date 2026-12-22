# Protótipo de limites

Código descartável que mede se o Hono e o Datastar aguentam viver num service
worker. O motivo está no
[ADR 0010](../adr/0010-o-prototipo-testa-limites-antes-da-estrutura.md).

```sh
pnpm install
pnpm test                  # convergência dos eventos
pnpm limits                # bateria no Chromium do sistema
pnpm limits --slow         # inclui SSE longo; leva vários minutos
pnpm manual                # abre em http://localhost:4173
```

O `public/datastar.js` é o pacote oficial v1.0.5, copiado do repositório do
Datastar porque a versão publicada no npm é um beta antigo.

## Segredos no desenvolvimento

Copie `.env.example` para `.env`, preencha e rode `pnpm manual`. O botão **Usar o
.env** cria ou abre o cofre e guarda a credencial do Pluggy. Só o servidor local lê os
segredos; eles não entram no `dist/`. Mudou o `.env`? Rode `pnpm manual` de novo.

## Google Drive

Preencha `VITE_GOOGLE_CLIENT_ID` no `.env`. No console do Google, a origem é
`http://localhost:4173` e o redirecionamento, `http://localhost:4173/drive`.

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
| `providerId` no fluxo básico do sandbox | ausente, como documentado |
| Login e gravação no Google Drive de verdade | passou, em teste manual |
| Arquivo gravado num aparelho e lido em outro | passou, no Drive de verdade |
| Renovar o acesso com `prompt=none`, com várias contas abertas | recusado: `interaction_required` |
| O mesmo, indicando a conta em `login_hint` | renovou sem tela |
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
- iPhone.
- Android com a tela bloqueada por muito tempo.
- Firefox.
- Troca de versão do service worker com o app aberto.
