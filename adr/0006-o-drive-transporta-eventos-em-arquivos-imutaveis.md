# 0006 — O Google Drive transporta eventos em arquivos imutáveis

- **Status:** Proposta — o protótipo confirma ou derruba
- **Data:** 2026-12-22

## Contexto

Os aparelhos precisam trocar eventos sem servidor nosso. O Drive guarda
arquivos, mas não oferece transação: dois aparelhos gravando no mesmo arquivo
podem se sobrescrever. Event sourcing sozinho não muda isso.

## Decisão

Cada aparelho publica seus eventos novos em arquivos próprios, cifrados e nunca
alterados. Nenhum aparelho escreve em arquivo de outro.

- O nome identifica o aparelho e a sequência. A sequência revela arquivo que
  ainda não chegou.
- O Drive aceita nomes repetidos, então a repetição se resolve pelo ID do evento,
  não pelo nome do arquivo.
- A permissão pedida é `drive.file`.
- O Drive é opcional e fica atrás de uma porta do domínio.
- A leitura do app é sempre local. O Drive nunca atende uma tela.

## Consequências

- Não há disputa de escrita, e repetir um envio que falhou é seguro.
- Sem backend, o acesso do Google dura pouco e a renovação pode pedir um toque.
- A mudança chega ao outro aparelho só depois que os dois sincronizam.
- Os arquivos se acumulam; juntá-los fica para quando o volume incomodar.
- Sincronizar não é backup: uma exclusão errada também se propaga, e se desfaz
  pelo histórico de eventos.

## Caminhos não tomados

- **Um arquivo único compartilhado**: a última gravação apagaria a outra.
- **Ler e gravar direto no Drive**: perderia o offline.
- **WebDAV ou pasta local**: a porta permite, mas não entram na primeira versão.
