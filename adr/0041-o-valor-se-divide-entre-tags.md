# 0041 — O valor de uma transação se divide entre tags

- **Status:** Aceita
- **Data:** 2026-12-30

## Contexto

O [ADR 0014](0014-cada-transacao-tem-no-maximo-uma-tag.md) deu a cada transação no máximo uma tag, porque com várias o
mesmo gasto contaria duas vezes. Mas uma compra só pode misturar gastos diferentes, como mercado e presente na mesma
nota. Dividindo o valor, e não só marcando, nada conta duas vezes.

## Decisão

- A transação continua com a tag dela (`TagSet`). O dono pode dizer quanto vai para outras (`TransactionSplit`), e o
  resto fica na dela. O app guarda só as outras partes: a soma é sempre o que conta no mês, ao centavo.
- Quem não tem tag não se divide, e nenhuma parte fica sem tag. Tirar a tag desfaz a divisão.
- Se o valor que conta muda, pelo dono ou pelo banco, a tag da transação absorve a diferença. Se não sobra nada para
  ela, a divisão deixa de valer, tudo conta na tag dela e a ficha avisa. A divisão continua guardada.
- Cada parte segue o orçamento da tag dela. O escolhido só para a transação fica suspenso enquanto ela está dividida.
- Uma parte pode guardar e outra gastar. A transação só aparece como guardada se todas guardam.
- O filtro por tag, orçamento ou tipo acha a transação por qualquer parte, e as somas da lista contam só as que ele
  pediu.
- A que o banco recria com outro ID recebe a divisão junto com a tag.

## Consequências

- Toda soma por tag ou por orçamento passa por `partsOf`, que devolve a transação como uma por tag.
- A fatura, o saldo, o nome e o reconhecimento continuam olhando a transação inteira.
- Um app antigo recusa o arquivo do Drive com o evento novo e pede para atualizar.

## Caminhos não tomados

- **Guardar todas as partes**: a cada mudança de valor, alguma ficaria errada até o dono corrigir.
- **Parte sem tag**: ela apareceria em "Sem tag" para sempre, ou exigiria um aviso só dela.
- **Escolher um orçamento para cada parte**: deixaria a ficha mais pesada para um caso raro.
- **Virar várias transações**: não existiriam no banco, e a fatura e o reconhecimento teriam de juntá-las de novo.
