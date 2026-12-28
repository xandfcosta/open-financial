# 0031 — O dono pode só esconder uma transação

- **Status:** Aceita
- **Data:** 2026-12-27

## Contexto

"Não contar no mês" ([0028](0028-o-dono-manda-nunca-contar-as-de-mesmo-nome.md)) tira a transação de tudo. Serve para o
dinheiro que só mudou de lugar, mas não para tarifas pequenas, para a conta remunerada nem para o gasto que outra pessoa
cobriu. Nesses, o dinheiro andou de verdade. Desde o [ADR 0030](0030-a-sobra-comeca-com-o-saldo-real-das-contas.md), o que
sobra tem que bater com o que há nas contas, e cada uma dessas virava uma diferença.

## Decisão

- São três respostas, para uma transação ou para todas as de mesmo nome numa conta:

| | Na lista | No que sobra | Em "Entrou", "Gastou" e nos orçamentos |
|---|---|---|---|
| Contar | sim | sim | sim |
| Só esconder | não | sim | não |
| Não contar | não | não | não |

- O saldo das escondidas aparece numa linha abaixo do resultado do mês, com o caminho para vê-las.
- A escondida pesa inteira, mesmo que o dono tenha dito que só uma parte contava, e no mês em que pesaria se contasse.
- As escolhas são eventos novos, `TransactionHidden` e `NameHidden`. Vale a última, entre eles e os de antes.
- A pergunta sobre aplicação automática passa a oferecer "Só esconder".
- Transferência e pagamento de fatura reconhecidos continuam fora de tudo: as duas pontas se anulam.

## Consequências

- Uma entrada e um gasto que se compensam podem ser escondidos juntos: não aumentam a base nem os gastos.
- Os nomes que o dono já mandou nunca contar continuam assim até ele trocar.
- O aparelho com uma versão antiga recusa o arquivo do Drive com esses eventos e pede para atualizar.

## Caminhos não tomados

- **Somar as escondidas em "Entrou" e "Gastou"**: o total deixaria de ser a soma dos orçamentos e das tags.
- **Um campo a mais no evento que já existia**: a versão antiga o aceitaria sem entender e mostraria outra sobra.
- **Trocar o sentido de "Não contar"**: mudaria a sobra de quem o usou para dinheiro que só mudou de lugar.
