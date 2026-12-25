# 0015 — O visual tem cores com sentido e uma fonte própria

- **Status:** Aceita
- **Data:** 2026-12-23

## Contexto

O app cresceu tela por tela, e a mesma cor passou a dizer coisas diferentes: o verde era botão,
link, dinheiro que entrou e sincronização em dia. O dono aprovou um redesenho completo, feito
num protótipo com dados inventados: [docs/design/prototipo.html](../docs/design/prototipo.html).

## Decisão

O protótipo é a referência das telas que ainda serão refeitas. O Tailwind continua
([0013](0013-o-visual-usa-tailwind.md)), e cada cor do tema tem um sentido só:

| Cor | Diz |
|---|---|
| Azul-escuro (`ink`) | texto, botão principal e item escolhido |
| Verde (`good`) | o que está bom: dinheiro que entrou, sobra, meta batida |
| Vermelho (`bad`) | o que está ruim: dinheiro que saiu, dívida, limite passado, ação sem volta |
| Amarelo (`attention`) | só a sincronização pedindo atenção |
| Violeta | dinheiro guardado, que nunca aparece negativo. Entra no tema com os orçamentos |

- As tags têm dez cores próprias, que só dizem qual é a tag. A bolinha sempre vem com o nome ao lado.
- As fatias dos gráficos de Investimentos têm seis cores próprias (`share`), que só dizem qual é a fatia. A cor é do tipo
  ou do banco, e não do tamanho, e vem sempre com o nome ao lado. A sequência foi conferida, nos dois temas, para que
  cores vizinhas se distingam também por quem não vê todas elas.
- Nenhum estado depende só da cor: há sempre um texto, um sinal ou um ícone.
- O tema segue o sistema.
- A fonte é a Archivo, larga nos títulos. O arquivo mora em `src/assets/fonts` e fica no cache do
  app, para abrir offline e não contar ao Google quando o dono usa o app.
- No computador, o menu fica ao lado, com a sincronização no pé. No celular, o menu fica embaixo,
  e a sincronização, no topo.
- O menu só mostra tela que existe.

## Consequências

- A fonte pesa 88 KB. Ela foi reduzida aos caracteres do português: um símbolo novo pode faltar e
  aparecer em outra fonte.
- O protótipo tem código próprio, que não é o do app. Serve para ver e comparar, não para copiar.

## Caminhos não tomados

- **Fonte pelo Google Fonts**: pediria um arquivo a terceiros a cada visita.
- **Fonte do sistema**: muda de aparelho para aparelho, e a Archivo faz parte da identidade
  escolhida.
