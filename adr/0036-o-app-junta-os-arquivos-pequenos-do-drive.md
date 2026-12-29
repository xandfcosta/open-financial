# 0036 — O app junta os arquivos pequenos do Drive

- **Status:** Aceita — provada no Drive de verdade, num aparelho
- **Data:** 2026-12-28

## Contexto

Cada mudança do dono vira um arquivo no Drive ([0006](0006-o-drive-transporta-eventos-em-arquivos-imutaveis.md)), e eles só se
acumulavam. Em seis dias, quatro aparelhos criaram 67 arquivos, com 1,6 MB. Um aparelho novo levou de 3,6 a 5,6 segundos para
baixar todos. O tempo vem mais da quantidade do que do tamanho: os quatro maiores, com dois terços do volume, levaram cerca
de 1 segundo.

## Decisão

No fim de uma troca sem problemas, o aparelho junta os arquivos dele quando 20 ou mais ficaram dispensáveis.

- O histórico do aparelho é cortado sempre do começo, em arquivos de até 5.000 eventos. O arquivo cheio tem sempre o mesmo
  nome e o mesmo conteúdo, então nunca é refeito. Só o último cresce, e ele é trocado por outro, com outro nome.
- O app cria o arquivo junto, relê no Drive e compara o texto inteiro. Só se for igual ele manda os antigos para a lixeira.
- Um aparelho junta também os arquivos de outro, no trecho que ele tem por inteiro, mas só a partir de 40. O aparelho em uso
  junta os seus antes disso, e sobram os do que foi abandonado.
- Com dois arquivos de mesmo nome, fica o de menor ID, para dois aparelhos não descartarem um o do outro.
- Vão cinco por vez para a lixeira. Um por um, 26 arquivos levaram uns 25 segundos, e a leitura do banco esperou.
- Falha ao juntar não vira aviso: a troca já terminou, e a próxima vez aproveita o que foi criado. O acesso recusado e o
  Drive sobrecarregado valem como em qualquer pedido.

O nome continua dizendo o trecho coberto. Por isso, quem já tinha os pequenos não baixa o arquivo junto nem recria os antigos,
inclusive numa versão anterior do app.

## Consequências

- Arquivo de eventos continua sem mudar depois de enviado, mas agora pode ir para a lixeira. O Drive a esvazia em 30 dias.
- Quem estava baixando um pequeno na hora termina: pelo ID, o Drive ainda entrega o que está na lixeira.
- Cada aparelho em uso fica com cerca de 20 arquivos, no máximo, mais um a cada 5.000 eventos.
- Enquanto a junção não termina, o Drive guarda o mesmo trecho duas vezes. Isso não atrapalha: o evento repetido é ignorado.

## Caminhos não tomados

- **Um arquivo só para todos os aparelhos**: dois gravando ao mesmo tempo poderiam se sobrescrever.
- **Apagar de vez**: a lixeira custa o mesmo e ainda deixa voltar atrás.
- **Um botão nos Ajustes**: o dono teria de cuidar de algo que o app sabe fazer.
- **Acrescentar ao arquivo que já existe**: o Drive só troca o conteúdo inteiro, e interromper estragaria o único que há.
