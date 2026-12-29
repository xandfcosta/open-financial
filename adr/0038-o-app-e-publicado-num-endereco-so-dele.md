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
- O código continua aqui. O repositório `Open-Financial/open-financial.github.io` só tem o workflow que baixa a `main`, gera
  o app e o publica.
- A publicação é um comando do dono, e só acontece se a CI passou naquele commit.
- O `404.html` é uma cópia da página inicial. Assim, uma rota aberta antes de o app se instalar chega a quem o instala.

## Consequências

- As rotas, o service worker e a volta do Google continuam na raiz do site.
- Ninguém precisa de token entre os dois repositórios, porque o código é público.
- Mergear não publica: os aparelhos só recebem a versão nova depois do comando.
- Quem controla a organização controla o código que roda ao lado dos dados bancários.
- O endereço novo começa vazio em cada aparelho. A credencial é digitada de novo, e o histórico volta pelo Drive.

## Caminhos não tomados

- **`xandfcosta.github.io/open-financial`**: dividiria o site com outros projetos e exigiria mudar todas as rotas.
- **Domínio próprio**: isola igual, mas custa dinheiro todo ano.
- **Publicar a cada merge**: pediria um token entre os repositórios, e o dono perderia a escolha da hora.
