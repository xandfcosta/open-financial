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

As regras do projeto estão no [CLAUDE.md](CLAUDE.md) e as decisões, em [adr/](adr/).
