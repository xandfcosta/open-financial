# Open Financial

Um app gratuito e de código aberto para acompanhar as suas finanças. Ele junta contas, cartões,
faturas e investimentos de vários bancos num lugar só, sem mandar os seus dados para um servidor nosso:
esse servidor não existe.

**[Abrir o app](https://open-financial.github.io)**, no navegador do celular ou do computador. Dá para
instalar, e depois ele abre até sem internet.

## O que ele faz

- **Lê os seus bancos** pelo [Pluggy](https://pluggy.ai), um serviço de Open Finance. O app só lê: não
  movimenta dinheiro nem faz pagamentos.
- **Mostra o mês inteiro:** o que entrou, o que saiu, o que sobrou e o seu patrimônio.
- **Divide o mês em seis orçamentos**, com o limite de cada um.
- **Organiza os gastos** com tags, anotações, nomes seus e transações criadas à mão.
- **Acompanha as faturas** dos cartões e sugere os gastos que se repetem todo mês.
- **Deixa os seus aparelhos iguais**, se você quiser, por uma pasta no seu Google Drive.

## Onde ficam os seus dados

No seu aparelho. Se você conectar o Google Drive, uma cópia do histórico vai para uma pasta da sua
própria conta, e o app só alcança os arquivos que ele mesmo criou. A chave do Pluggy fica cifrada no
aparelho e nunca vai para o Drive.

Dois limites para conhecer antes de usar:

- Quem abre o seu aparelho desbloqueado vê tudo: o app não tem senha.
- Os arquivos no Drive não são cifrados pelo app. Quem entrar na sua conta Google consegue lê-los, então
  proteja-a com a verificação em duas etapas.

## Como começar

Você precisa de uma conta no Pluggy. É um serviço de outra empresa, com termos e preços próprios.

1. Abra <https://open-financial.github.io> e instale o app pelo menu do navegador.
2. Conecte os seus bancos no [Pluggy Passport](https://passport.pluggy.ai/).
3. No app, em **Ajustes**, toque em **Conectar ao Pluggy** e cole o Client ID e o Client Secret que estão lá.
4. Toque em **Adicionar banco** e cole o Item ID da conexão. Repita para cada banco.
5. Se quiser usar mais de um aparelho, conecte o Google Drive em **Ajustes**. Enquanto o app estiver em teste no
   Google, só as contas cadastradas por quem o mantém conseguem conectar. O resto funciona sem isso.

## O que esperar

É um projeto pessoal, feito para o uso de quem o mantém e aberto para quem quiser aproveitar. Não há suporte
nem garantia.

- Cada pessoa usa o app com os próprios dados. Não há conta compartilhada nem uso por várias pessoas ao mesmo tempo.
- O Pluggy costuma ler cada banco uma vez por dia, então uma compra pode demorar a aparecer.
- Uma mudança leva cerca de meio minuto para chegar ao outro aparelho, com os dois abertos.
- O app está só em português e foi pensado para bancos do Brasil.

## Dúvidas, problemas e código

Encontrou um erro ou tem uma ideia? Abra uma
[issue](https://github.com/xandfcosta/open-financial/issues). Elas são públicas: **não escreva nelas dados
pessoais ou bancários, nem mande capturas de tela com valores reais.**

Quer rodar o app na sua máquina, mudar o código ou publicar uma cópia sua? Comece por
[docs/desenvolvimento.md](docs/desenvolvimento.md).

## Licença

Copyright (C) 2026 xandfcosta. O código está sob a [GNU AGPL 3.0](LICENSE), sem garantia nenhuma. Você pode
usar, mudar e distribuir. Quem distribui uma versão modificada, ou a oferece pela rede, precisa abrir o código
dela sob a mesma licença.

Dois arquivos de terceiros têm licença própria:

- o Datastar, em `src/assets/datastar-rocket.js`: [MIT](src/assets/datastar-LICENSE.txt)
- a fonte Archivo, em `src/assets/fonts`: [OFL](src/assets/fonts/OFL.txt)
