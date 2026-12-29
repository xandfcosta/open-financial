# Open Financial

App pessoal de controle financeiro. Lê seus bancos pelo [Pluggy](https://pluggy.ai),
guarda tudo no seu aparelho e funciona offline. Não existe servidor nosso.

## Objetivo e limites

O projeto é para uso pessoal, por um único usuário, sem gastar dinheiro com hospedagem.
Estes limites são esperados e conhecidos:

- **Concorrência:** o tratamento é mínimo. Supõe uma pessoa com poucos aparelhos, e não
  várias usando ao mesmo tempo.
- **Segurança dos dados:** é a mínima. Quem abre o aparelho desbloqueado vê tudo, e os
  arquivos no Google Drive não têm cifra própria.
- **Latência:** é relativamente alta. Uma mudança leva cerca de meio minuto para chegar ao outro
  aparelho, com os dois abertos, e o Pluggy lê o banco cerca de uma vez por dia.

## Usar

O app está em <https://open-financial.github.io>. Ele começa vazio, e o que você puser nele fica no
seu aparelho.

A `main` vai ao ar sozinha quando a CI passa nela. Para publicar de novo, à mão:

```sh
gh workflow run publish.yml -R Open-Financial/open-financial.github.io
```

O porquê do endereço separado está no
[ADR 0038](adr/0038-o-app-e-publicado-num-endereco-so-dele.md).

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

- origens autorizadas: `http://localhost:4173` e `https://open-financial.github.io`
- endereços de redirecionamento: `http://localhost:4173/drive` e `https://open-financial.github.io/drive`

Ponha o Client ID em `VITE_GOOGLE_CLIENT_ID`, no `.env`. O Client Secret não é usado:
não o coloque em lugar nenhum. Enquanto o app estiver em teste no Google, sua conta
precisa estar em **Test users**.

As regras do projeto estão no [CLAUDE.md](CLAUDE.md) e as decisões, em [adr/](adr/).

## Licença

Copyright (C) 2026 xandfcosta. O código está sob a [GNU AGPL 3.0](LICENSE), sem garantia
nenhuma. Você pode usar, mudar e distribuir. Quem distribui uma versão modificada, ou a
oferece pela rede, precisa abrir o código dela sob a mesma licença
([0037](adr/0037-o-codigo-e-aberto-sob-a-agpl.md)).

Dois arquivos de terceiros têm licença própria:

- o Datastar, em `src/assets/datastar-rocket.js`: [MIT](src/assets/datastar-LICENSE.txt)
- a fonte Archivo, em `src/assets/fonts`: [OFL](src/assets/fonts/OFL.txt)
