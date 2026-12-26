# 0021 — O componente que se redesenha na tela usa o Rocket

- **Status:** Aceita
- **Data:** 2026-12-25

## Contexto

O gráfico de rosca aparece em Investimentos e em Ajustar orçamento. Cada tela tinha o próprio desenho, e o segundo
ainda guardava um defeito já corrigido no primeiro. No orçamento, o anel muda enquanto o dono arrasta um controle:
a conta precisa rodar na página, e escrita em expressões do Datastar ela era difícil de ler e de testar.

O Rocket é a parte do Datastar que cria componentes. Vem num arquivo à parte, com o Datastar dentro, sob a mesma
licença MIT. Está em beta.

## Decisão

- O app usa o `datastar-rocket.js` v1.0.5 (Rocket beta.3) no lugar do `datastar.js`, copiado do repositório oficial
  para `src/assets`. É uma cópia só para a página inteira.
- Componente só existe quando algo se redesenha na página por conta própria. O resto continua sendo HTML do service worker.
- O componente mora em `src/app/components`, usa o modo `light`, para valerem as classes do Tailwind, e só desenha.
  A conta fica numa função pura com teste (`donut-arcs.ts`), e o HTML em volta, numa função de `views`.
- Todo componente usa `ignoredByMorph: 'children'`. O HTML do service worker traz o componente vazio: sem isso, a
  conexão ao vivo apaga o desenho quando os valores não mudaram.
- Atributo de SVG que só aceita número vai escrito no modelo, e não numa variável: o Rocket põe antes um texto
  provisório no lugar dela, e o navegador registra um erro.

## Consequências

- A página carrega 71 KB em vez de 36 KB, uma vez por versão, do cache do app.
- A API do Rocket pode mudar. Atualizar o arquivo exige refazer os testes de navegador.
- O gráfico só aparece depois que o script roda. O lugar dele já fica reservado, e a legenda traz os mesmos valores.
- Provado no Chromium, com a CSP sem `unsafe-eval`. Falta o Firefox e o Android.

## Caminhos não tomados

- **Desenho só no service worker**: não acompanha o controle que o dono arrasta.
- **Componente nativo, sem o Rocket**: teria de repetir a leitura de atributos e a convivência com o Datastar.
- **Uma biblioteca de gráficos**: seria mais uma dependência ao lado de dados bancários, para um anel.
