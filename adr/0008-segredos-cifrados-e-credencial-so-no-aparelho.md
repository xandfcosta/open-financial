# 0008 — Segredos são cifrados, e a credencial do Pluggy não sai do aparelho

- **Status:** Proposta — o protótipo confirma ou derruba
- **Data:** 2026-12-22

## Contexto

A PWA não alcança o cofre do sistema. O segredo do Pluggy abre os dados
bancários do dono, e os arquivos do Drive ficam numa conta de terceiros.

## Decisão

- O app não tem senha. A credencial do Pluggy e o acesso ao Google ficam cifrados no
  aparelho com uma chave criada pelo navegador, que a usa mas não a exporta.
- Os arquivos do Drive não têm cifra nossa: quem os protege é a conta Google do
  dono.
- A credencial do Pluggy não vai ao Drive, nem cifrada. Ela é digitada uma vez em
  cada aparelho.
- Transações locais não têm cifra própria: quem as protege é o bloqueio do
  aparelho.
- Nenhum script de terceiros. A CSP só permite conexão com o próprio app, o
  Pluggy e o Google.

## Consequências

- Quem entrar na conta Google lê as transações, mas não a credencial. A conta
  precisa de verificação em duas etapas.
- O app sincroniza sozinho ao abrir, sem pedir nada.
- A chave fica no mesmo perfil do navegador que os segredos. A cifra evita que
  apareçam numa leitura casual, mas não detém um programa que copie o perfil, nem
  código malicioso na página. Nesse caso, o dono troca o Client Secret no Pluggy.

## Caminhos não tomados

- **Cifrar os arquivos do Drive**: funcionou no protótipo, e o dono recusou. Exigiria
  a senha de cada aparelho para ler o que ele gravou, e perdê-la perderia o
  histórico.
- **Senha do dono gerando a chave**: funcionou, e o dono recusou. Pedia a senha a
  quase toda sincronização e não escondia as transações, que já aparecem sem ela.
- **Digital ou PIN**: serviria para esconder o app de quem pega o aparelho. Pode
  entrar depois, como bloqueio de tela.
- **Cifrar também as transações locais**: encareceria toda leitura contra quem já
  tem o aparelho desbloqueado. Pode ser revisto.
- **Credencial cifrada no Drive**: pouparia uma digitação e aumentaria o estrago
  de um vazamento.
