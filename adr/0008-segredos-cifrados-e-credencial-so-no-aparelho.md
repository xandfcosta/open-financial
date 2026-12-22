# 0008 — Segredos são cifrados, e a credencial do Pluggy não sai do aparelho

- **Status:** Proposta — o protótipo confirma ou derruba
- **Data:** 2026-12-22

## Contexto

A PWA não alcança o cofre do sistema. O segredo do Pluggy abre os dados
bancários do dono, e os arquivos do Drive ficam numa conta de terceiros.

## Decisão

- Uma senha do dono gera a chave que cifra a credencial e tudo o que vai ao Drive.
- A chave é não exportável. Desbloqueado, o app a guarda no IndexedDB até o dono
  bloquear ou o prazo vencer, porque a memória do service worker não dura.
- O arquivo que vai ao Drive leva junto o sal da sua chave, que não é segredo. Cada
  aparelho sorteia o seu, e sem ele a mesma senha não abriria o arquivo do outro.
- A credencial do Pluggy não vai ao Drive, nem cifrada. Ela é digitada uma vez em
  cada aparelho.
- Transações locais não têm cifra própria: quem as protege é o bloqueio do
  aparelho.
- Nenhum script de terceiros. A CSP só permite conexão com o próprio app, o
  Pluggy e o Google.

## Consequências

- Vazar o Drive não expõe a credencial, e expõe as transações só a quem quebrar a
  senha. Ela precisa ser forte.
- Perder a senha torna os arquivos do Drive ilegíveis. O app avisa ao criá-la.
- Enquanto está desbloqueado, código malicioso na página conseguiria usar a chave.

## Caminhos não tomados

- **Chave só na memória**: pediria a senha sempre que o navegador encerrasse o
  service worker.
- **Cifrar também as transações locais**: encareceria toda leitura contra quem já
  tem o aparelho desbloqueado. Pode ser revisto.
- **Credencial cifrada no Drive**: pouparia uma digitação e aumentaria o estrago
  de um vazamento.
