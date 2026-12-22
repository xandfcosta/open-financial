# 0008 — Segredos são cifrados, e a credencial do Pluggy não sai do aparelho

- **Status:** Proposta — o protótipo confirma ou derruba
- **Data:** 2026-12-22

## Contexto

A PWA não alcança o cofre do sistema. O segredo do Pluggy abre os dados
bancários do dono, e os arquivos do Drive ficam numa conta de terceiros.

## Decisão

- Uma senha do dono gera a chave que cifra a credencial do Pluggy e o acesso ao
  Google, guardados no aparelho.
- A chave é não exportável. Desbloqueado, o app a guarda no IndexedDB até o dono
  bloquear ou o prazo vencer, porque a memória do service worker não dura.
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
- Perder a senha não perde dados: basta criar outra e digitar a credencial de novo.
- Enquanto está desbloqueado, código malicioso na página conseguiria usar a chave.

## Caminhos não tomados

- **Cifrar os arquivos do Drive**: funcionou no protótipo, e o dono recusou. Exigiria
  a senha de cada aparelho para ler o que ele gravou, e perdê-la perderia o
  histórico.
- **Chave só na memória**: pediria a senha sempre que o navegador encerrasse o
  service worker.
- **Cifrar também as transações locais**: encareceria toda leitura contra quem já
  tem o aparelho desbloqueado. Pode ser revisto.
- **Credencial cifrada no Drive**: pouparia uma digitação e aumentaria o estrago
  de um vazamento.
