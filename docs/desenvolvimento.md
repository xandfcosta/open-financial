# Desenvolvimento

O app é uma PWA sem servidor: um service worker responde às telas, e os dados ficam no IndexedDB do navegador.

- As regras do projeto e a arquitetura: [CLAUDE.md](../CLAUDE.md)
- O porquê de cada decisão: [adr/](../adr/README.md)
- Os termos usados no código e na tela: [CONTEXT.md](../CONTEXT.md)

## Rodar

Precisa do Node, do [pnpm](https://pnpm.io) e, para os testes de navegador, do Chromium.

```sh
pnpm install
cp .env.example .env   # preencha com os dados do sandbox do Pluggy
pnpm dev               # http://localhost:4173
```

Em **Ajustes**, o botão **Usar o .env** guarda o acesso ao Pluggy. Só o servidor local lê o `.env`, e a chave do
Pluggy não entra no app gerado. Mudou o `.env`? Rode `pnpm dev` de novo.

Antes de propor uma mudança, rode `pnpm verify`, o mesmo comando da CI. Se o Chromium não estiver em
`/usr/bin/chromium`, diga onde ele está em `CHROMIUM_PATH`. Nunca use dados bancários reais em teste, exemplo ou
captura de tela.

## Google Drive

É opcional: sem ele, o app funciona num aparelho só. No Google Cloud, com a Google Drive API ativada, crie um
Client ID do tipo **Aplicativo da Web** com:

- origem autorizada: `http://localhost:4173`
- endereço de redirecionamento: `http://localhost:4173/drive`

Ponha o Client ID em `VITE_GOOGLE_CLIENT_ID`, no `.env`. O Client Secret não é usado: não o coloque em lugar
nenhum. Enquanto o app estiver em teste no Google, a sua conta precisa estar em **Test users**.

## Publicar uma cópia sua

`pnpm build` gera em `dist` um site estático, que qualquer hospedagem com HTTPS serve.

- Ele precisa ficar na raiz de um endereço só dele, porque outra página no mesmo endereço poderia ler os dados do app
  ([ADR 0038](../adr/0038-o-app-e-publicado-num-endereco-so-dele.md)).
- Uma rota desconhecida precisa devolver o `index.html`.
- Para usar o Drive, acrescente no Google Cloud a origem do seu endereço e o redirecionamento para `/drive` nele.
- Quem usa uma versão modificada precisa conseguir o código dela: é o que pede a [AGPL](../LICENSE).

## O site oficial

Para quem mantém o projeto. A `main` vai ao ar sozinha em <https://open-financial.github.io> quando a CI passa nela.
Para publicar de novo, à mão:

```sh
gh workflow run publish.yml -R Open-Financial/open-financial.github.io
```

No Google Cloud, o Client ID do site tem a origem `https://open-financial.github.io` e o redirecionamento
`https://open-financial.github.io/drive`.
