# 0006 — O Google Drive transporta eventos em arquivos imutáveis

- **Status:** Proposta — confirmada no desktop e no Android; falta o iPhone
- **Data:** 2026-12-22

## Contexto

Os aparelhos precisam trocar eventos sem servidor nosso. O Drive guarda
arquivos, mas não oferece transação: dois aparelhos gravando no mesmo arquivo
podem se sobrescrever. Event sourcing sozinho não muda isso.

## Decisão

Cada aparelho publica seus eventos novos em arquivos JSON próprios, nunca
alterados e sem cifra nossa ([0008](0008-segredos-cifrados-e-credencial-so-no-aparelho.md)). Nenhum aparelho escreve em arquivo de outro.

- O nome identifica o aparelho e a sequência. A sequência revela arquivo que
  ainda não chegou.
- O Drive aceita nomes repetidos, então a repetição se resolve pelo ID do evento,
  não pelo nome do arquivo.
- O app acha seus arquivos por uma marca nos metadados, não pela pasta: dois
  aparelhos podem criar a pasta ao mesmo tempo.
- A permissão pedida é `drive.file`: o Google só deixa o app mexer nos arquivos que
  ele mesmo criou. O Client ID vai no código gerado, porque não
  é segredo; o Client Secret não é usado.
- O Drive é opcional e fica atrás de uma porta do domínio.
- Desconectar apaga o acesso só no aparelho. Os arquivos ficam no Drive, e a permissão
  se retira na conta Google.
- A leitura do app é sempre local. O Drive nunca atende uma tela.

## Consequências

- Não há disputa de escrita, e repetir um envio que falhou é seguro.
- Sem backend, o acesso do Google dura cerca de uma hora. Ele se renova sem tela
  quando o app indica a conta, cujo e-mail fica guardado cifrado. Se o Google
  recusar, a renovação pede um toque.
- A mudança chega ao outro aparelho só depois que os dois sincronizam.
- Os arquivos se acumulam; juntá-los fica para quando o volume incomodar.
- Sincronizar não é backup: uma exclusão errada também se propaga, e se desfaz
  pelo histórico de eventos.

## Caminhos não tomados

- **Permissão ampla (`drive`)**: daria ao app o Drive inteiro do dono.
- **Pasta oculta de app (`appDataFolder`)**: isolamento parecido, mas o dono não
  veria nem copiaria os próprios arquivos.
- **Um arquivo único compartilhado**: a última gravação apagaria a outra.
- **Ler e gravar direto no Drive**: perderia o offline.
- **Revogar a permissão ao desconectar**: ela é do app inteiro, então derrubaria também
  os outros aparelhos.
- **WebDAV ou pasta local**: a porta permite, mas não entram na primeira versão.
