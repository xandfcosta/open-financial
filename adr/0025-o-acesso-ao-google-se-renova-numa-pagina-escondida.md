# 0025 — O acesso ao Google se renova numa página escondida

- **Status:** Proposta — confirmada no Chrome do computador; falta o Android e o Firefox
- **Data:** 2026-12-27

## Contexto

O acesso ao Google dura cerca de uma hora, e renová-lo exigia sair do app e voltar. Com o app aberto, isso tiraria o
dono da tela. Então a troca com o Drive parava até ele tocar em renovar
([0006](0006-o-drive-transporta-eventos-em-arquivos-imutaveis.md)).

## Decisão

- Nos últimos 5 minutos do acesso, ou com ele já vencido, a conexão ao vivo põe na tela uma página escondida
  (`iframe`) que faz a mesma ida ao Google, com `prompt=none`. A resposta vai ao service worker, e nada muda na tela.
- Cada acesso tem uma tentativa só, anotada antes de pedir. Se o navegador barrar, tudo fica como era: o badge avisa
  quando o acesso vence, e um toque renova.
- Ao abrir com a sincronização vencida, o Início continua indo ao Google pela tela inteira: funciona em mais
  navegadores.
- A CSP aceita dentro das páginas do app só o próprio app e a origem do login. Só a volta do Google (`/drive`) pode
  ser aberta dentro de outra página, e só do app. O `sandbox` impede a página escondida de trocar a tela em volta.

## Consequências

- Com o app aberto e na tela, a troca com o Drive não para mais a cada hora, onde o navegador permite.
- Depende de o navegador mandar os cookies do Google a uma página dentro de outra. O Firefox e o Safari costumam
  separá-los, e lá se espera que valha o caminho antigo. O Chrome pode mudar.
- O Google não documenta esse uso. Hoje ele não o barra: só a tela de login vem com `X-Frame-Options: DENY`, e com
  `prompt=none` ela nunca aparece. Se isso mudar, volta o aviso do badge.

## Caminhos não tomados

- **Refresh token**: medido em 2026-12-27, o Google responde `client_secret is missing` à troca do código e à
  renovação, mesmo com PKCE. Um app sem servidor não consegue esconder o segredo. Além disso, com o app em teste no
  Google, esse acesso venceria em 7 dias.
- **Janela pequena do Google**: a documentação pede um toque do dono para abri-la. Um toque já renova hoje, pelo badge.
- **Biblioteca do Google (Identity Services)**: também pede um toque, e seria um script de terceiros ao lado de dados
  bancários.
- **Aproveitar a troca de tela para passar pelo Google**: deixaria uma navegação por hora mais lenta e não ajudaria quem
  fica na mesma tela.
