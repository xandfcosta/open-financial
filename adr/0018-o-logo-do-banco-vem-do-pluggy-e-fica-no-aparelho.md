# 0018 — O logo do banco vem do Pluggy e fica no aparelho

- **Status:** Aceita
- **Data:** 2026-12-24

## Contexto

O logo ajuda a achar uma conta num relance. O app funciona offline, não tem servidor e a CSP só aceita
arquivos dele mesmo. Pelo Meu Pluggy, o logo que chega é o do Meu Pluggy, e não o do banco.

## Decisão

- O service worker baixa o SVG do endereço público de ícones do Pluggy, uma vez por banco, e o guarda no
  IndexedDB. A tela o pede ao próprio app, em `/bank-logos/`.
- Pelo Meu Pluggy, o código do banco no número da conta diz qual ícone usar
  (`src/data/bank-codes.ts`). Na conexão direta, ele vem do conector.
- O evento guarda só o número do conector, nunca a imagem.
- Sem logo, ou sem internet na primeira vez, a tela mostra as iniciais.
- O cartão é desenhado em CSS, com os dados dentro. A cor de cada banco fica em `src/app/styles.css`: a CSP não
  aceita estilo escrito no HTML. Banco sem cor ali usa a do app.
- A resposta leva uma CSP que não deixa nada rodar: um SVG aberto direto no endereço pode trazer script.

## Consequências

- Offline, o logo aparece se já tiver sido visto uma vez naquele aparelho.
- O pedido do ícone mostra ao Pluggy um banco que ele já conhece, sem credencial e sem dizer de quem é.
- O número do ícone não é um contrato do Pluggy. Se um deles mudar, o aparelho novo mostra as iniciais ou
  outro desenho até a tabela ser corrigida.
- Banco fora da tabela fica com as iniciais.

## Caminhos não tomados

- **Apontar a imagem direto para o Pluggy**: exigiria abrir a CSP e não funcionaria offline.
- **Copiar os logos para o repositório**: são marcas de terceiros, e a cópia envelhece.
- **Usar a arte oficial dos cartões**: as bandeiras só a liberam a emissores e fabricantes, e nenhum serviço
  aberto a oferece.
- **Usar o logo que vem na conexão**: pelo Meu Pluggy, todos os bancos ficariam iguais.
