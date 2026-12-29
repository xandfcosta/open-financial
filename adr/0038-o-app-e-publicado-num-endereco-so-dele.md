# 0038 — O app é publicado num endereço só dele

- **Status:** Aceita
- **Data:** 2026-12-29

## Contexto

O app é estático ([0002](0002-o-app-e-uma-pwa-local-sem-servidor.md)) e cabe no GitHub Pages, de graça. O endereço padrão de
um projeto é uma pasta dentro do site da pessoa, e ali já existem outras páginas. Para o navegador, todas elas são o mesmo
site: qualquer uma poderia ler o banco local do app e usar a chave que abre a credencial do Pluggy.

## Decisão

- O app fica em `https://open-financial.github.io`, na raiz, pelo site da organização `Open-Financial`.
- Nenhuma outra página é publicada nessa organização.
- O código continua aqui. O repositório `Open-Financial/open-financial.github.io` só tem o workflow que baixa o app, o gera
  e o publica.
- Todo commit da `main` vai ao ar depois de a CI passar nele. Um job daqui grava lá, no arquivo `published`, qual é o
  commit, e isso dispara a publicação.
- A gravação usa uma chave de deploy que só alcança aquele repositório. Ela fica num ambiente que só aceita a `main`.
- O `404.html` é uma cópia da página inicial. Assim, uma rota aberta antes de o app se instalar chega a quem o instala.

## Consequências

- As rotas, o service worker e a volta do Google continuam na raiz do site.
- Mergear publica, em alguns minutos: o teste do dono, antes do merge, é a última conferência.
- O histórico do arquivo `published` diz o que foi ao ar e quando.
- Também dá para publicar à mão, sem merge novo.
- Quem controla a organização controla o código que roda ao lado dos dados bancários.
- O endereço novo começa vazio em cada aparelho. A credencial é digitada de novo, e o histórico volta pelo Drive.

## Caminhos não tomados

- **`xandfcosta.github.io/open-financial`**: dividiria o site com outros projetos e exigiria mudar todas as rotas.
- **Domínio próprio**: isola igual, mas custa dinheiro todo ano.
- **Publicar só à mão**: foi a primeira escolha. O dono preferiu não ter um passo a mais depois do merge.
- **Token pessoal**: vence, e precisaria ser trocado de tempos em tempos.
- **O outro repositório perguntar de tempos em tempos**: atrasa, e o GitHub desliga o agendamento de um repositório público
  parado há 60 dias.
