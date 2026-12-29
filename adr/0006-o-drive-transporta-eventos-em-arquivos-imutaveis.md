# 0006 — O Google Drive transporta eventos em arquivos imutáveis

- **Status:** Proposta — confirmada no desktop e no Android; falta o iPhone
- **Data:** 2026-12-22

## Contexto

Os aparelhos precisam trocar eventos sem servidor nosso. O Drive guarda
arquivos, mas não oferece transação: dois aparelhos gravando no mesmo arquivo
podem se sobrescrever. Event sourcing sozinho não muda isso.

## Decisão

Cada aparelho publica seus eventos novos em arquivos JSON próprios, nunca
alterados e sem cifra nossa ([0008](0008-segredos-cifrados-e-credencial-so-no-aparelho.md)). Nenhum aparelho altera arquivo
de outro; só recria o que sumiu.

- O nome diz o aparelho e o trecho do histórico que o arquivo cobre:
  `aparelho-000100-000103.json` traz tudo depois do evento 100 até o 103. Cada arquivo
  começa onde o anterior termina, então um salto nos nomes é um arquivo que falta.
- Para enviar, o aparelho compara os nomes com o próprio histórico e cria só o que
  falta. Novidade, arquivo apagado, pasta apagada e conta trocada são o mesmo caso.
- Cada aparelho anota os trechos que já recebeu dos outros e baixa só os arquivos com
  trechos que não tem. Olhar os eventos guardados não basta: os números saltam
  ([0005](0005-o-estado-se-projeta-de-eventos-imutaveis.md)), e um salto não diz se falta algo.
- Quem tem um trecho por inteiro recria o arquivo dele que sumiu, mesmo que seja de
  outro aparelho. Um buraco não impede de usar os outros arquivos.
- Uma troca recebe e depois envia, e só uma roda por vez. Um pedido feito durante outra
  gera mais uma rodada no fim: a que está em andamento pode já ter passado da mudança.
- O Drive não avisa o navegador: o aviso dele exige um servidor nosso. Então o app pergunta
  se algo mudou desde a última troca (`changes.list`), a cada 30 segundos e ao voltar à
  tela, só com ela visível. Se nada mudou lá nem aqui, para por aí.
- Uma mudança do dono vai ao Drive 3 segundos depois, junto com as que vierem nesse tempo.
- Falha de uma troca automática não vira aviso. Se o Drive reclamar (429, 5xx ou limite de
  pedidos), as automáticas esperam de 1 a 15 minutos, dobrando a cada vez. O toque do dono
  não espera.
- Os arquivos ficam em `open-financial/eventos/<aparelho>/`. É só para o dono se achar: os
  de versões antigas, soltos na raiz, valem igual.
- Sincronizar é trocar, ler o banco e trocar de novo. Assim, o que outro aparelho já leu do
  banco não vira evento de novo.
- Arquivo recebido é conferido por inteiro antes de entrar. Um evento errado, ou de uma
  versão que o app não conhece, recusa o arquivo todo, com aviso.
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
  quando o app indica a conta, cujo e-mail fica guardado cifrado.
- A renovação sai do app e volta. Ao abrir, ela acontece antes da sincronização, e só se
  o Google responder a um pedido de teste: sem internet, o navegador trocaria o app por
  uma página de erro. O app tenta sozinho uma vez; se não der, pede um toque até a
  próxima troca que funcionar.
- Com os dois aparelhos abertos, uma mudança chega ao outro em cerca de meio minuto. Fechado,
  ele a recebe ao abrir.
- Com o app aberto, o acesso se renova numa página escondida
  ([0025](0025-o-acesso-ao-google-se-renova-numa-pagina-escondida.md)). Onde o navegador a barra, as
  consultas param quando ele vence, e o badge do menu avisa e oferece renovar com um toque. Esse
  toque volta à mesma tela, e só a telas do app: o destino passa pelo endereço, e qualquer
  site poderia montar um.
- Cada consulta custa 100 unidades, de 325.000 por minuto. Dois aparelhos gastam 0,1% disso.
- Arquivo apagado volta sozinho enquanto algum aparelho tiver aqueles eventos. Por isso,
  apagar no Drive não remove dados: antes é preciso desconectar os aparelhos.
- Um aparelho novo não percebe que falta o último arquivo de outro. As transações ele
  recebe do banco; o que só existe no app espera o arquivo voltar.
- Os arquivos se acumulam, e o app junta os pequenos de tempos em tempos
  ([0036](0036-o-app-junta-os-arquivos-pequenos-do-drive.md)).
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
- **Anotar no aparelho o que já foi enviado**: não perceberia um arquivo apagado.
- **Compactar ou trocar o JSON**: o gzip reduz cerca de 8 vezes, mas o dono deixaria de
  abrir e ler os próprios arquivos. Pode entrar depois, em arquivos novos.
- **WebDAV ou pasta local**: a porta permite, mas não entram na primeira versão.
