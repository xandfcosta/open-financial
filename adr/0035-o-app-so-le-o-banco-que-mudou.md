# 0035 — O app só lê o banco que mudou

- **Status:** Aceita
- **Data:** 2026-12-28

## Contexto

O Pluggy busca os dados de cada banco uma vez por dia ([medições](../docs/medicoes.md)). O app sincroniza a cada 15 minutos,
e em cada vez baixava todas as contas, transações, faturas e investimentos, quase sempre iguais.

## Decisão

A conexão diz quando o Pluggy buscou os dados pela última vez (`lastUpdatedAt`). O app guarda essa hora depois de cada
leitura completa. Se ela não mudou, ele não lê o resto, e o banco conta como em dia.

O app lê tudo, mesmo sem mudança, quando:

- o dono toca em "Sincronizar agora";
- a versão do app é outra, porque ela pode buscar o que a anterior não buscava;
- é a primeira sincronização do mês ([0043](0043-o-mes-que-vira-sincroniza-na-hora-e-a-sobra-ja-entra.md));
- a última leitura falhou, parou no meio ou pegou o banco sem terminar de atualizar;
- o Pluggy não informa a hora.

O intervalo continua em 15 minutos, e a troca com o Drive não muda.

## Consequências

- Na maior parte das vezes, a sincronização faz um ou dois pedidos ao Pluggy.
- A novidade do dia chega até 15 minutos depois de o Pluggy a buscar, como antes.
- O que o Pluggy corrigir sem mudar a hora só aparece no dia seguinte ou com um toque no botão.

## Caminhos não tomados

- **Esperar a próxima atualização anunciada (`nextAutoSyncAt`)**: pouparia mais um pedido, mas o banco também pode ser
  atualizado fora de hora.
- **Aumentar o intervalo**: atrasaria a novidade sem deixar de ler à toa.
- **Pedir só o que foi criado desde a última leitura (`createdAtFrom`)**: não mostraria o que mudou ou sumiu.
