# Open Financial

App pessoal de controle financeiro. Lê seus bancos pelo [Pluggy](https://pluggy.ai),
guarda tudo no seu aparelho e funciona offline. Não existe servidor nosso.

## Rodar

```sh
pnpm install
cp .env.example .env   # preencha com os dados do sandbox do Pluggy
pnpm dev               # http://localhost:4173
```

Em **Ajustes**, o botão **Usar o .env** guarda o acesso ao Pluggy. Só o servidor
local lê o `.env`, e ele não entra no app gerado. Mudou o `.env`? Rode `pnpm dev` de
novo.

## Google Drive

É opcional. No Google Cloud, com a Google Drive API ativada, crie um Client ID do tipo
**Aplicativo da Web** com:

- origem autorizada: `http://localhost:4173`
- endereço de redirecionamento: `http://localhost:4173/drive`

Ponha o Client ID em `VITE_GOOGLE_CLIENT_ID`, no `.env`. O Client Secret não é usado:
não o coloque em lugar nenhum. Enquanto o app estiver em teste no Google, sua conta
precisa estar em **Test users**.

As regras do projeto estão no [CLAUDE.md](CLAUDE.md) e as decisões, em [adr/](adr/).
