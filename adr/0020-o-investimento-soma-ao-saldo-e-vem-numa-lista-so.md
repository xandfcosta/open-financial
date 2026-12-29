# 0020 — O investimento se soma ao saldo da conta e chega numa lista só

- **Status:** Aceita
- **Data:** 2026-12-25

## Contexto

O Pluggy lê os investimentos à parte das contas. Alguns bancos também aplicam sozinhos o dinheiro parado na conta
e o informam no saldo dela. Somar os dois poderia contar o mesmo dinheiro duas vezes.

Em conexões reais, pelo Meu Pluggy, o saldo da conta é igual ao que está aplicado sozinho, e esse valor não
aparece na lista de investimentos. As compras de CDB do período lido caem, uma para uma, nos mesmos dias das
aplicações que saíram da conta: o CDB é dinheiro que já saiu do saldo. O resto da lista são tipos de investimento
que nenhuma conta aplica sozinha.

O valor de cada aplicação muda todo dia, e um CDB comprado aos poucos chega como dezenas de aplicações de mesmo nome.

## Decisão

- O patrimônio é contas mais investimentos menos cartões. "Livre hoje", em Contas, continua sem os investimentos.
- O valor é o líquido (`balance`), o que se receberia hoje. Nas aplicações reais em aberto, ele é o bruto menos os impostos.
- Cada leitura que mudou algo grava **um** evento por conexão, com a lista inteira (`InvestmentsRecorded`). Ela substitui
  a anterior.
- O já resgatado, que o banco continua mandando zerado, não entra.
- Se o banco não terminou de atualizar ou não dá acesso, nada muda. Só uma leitura completa esvazia a lista.
- O valor aplicado que o banco não informou fica fora do rendimento, e a tela diz isso.
- A tela junta as aplicações de mesmo nome do mesmo banco. O evento guarda cada uma.

## Consequências

- A tela de Investimentos mostrava só o líquido. Isso mudou no [ADR 0040](0040-investimentos-mostra-o-valor-antes-dos-impostos.md).
- São poucos eventos por dia, porém maiores: cerca de 200 bytes por aplicação.
- Um banco que mandasse na lista o que a conta aplica sozinha contaria em dobro. Dos conferidos, nenhum faz isso.
- Remover o banco mantém os investimentos dele, como já acontece com as contas.

## Caminhos não tomados

- **Um evento por aplicação**: com dezenas delas mudando todo dia, o histórico cresceria milhares de eventos por ano, e
  seria preciso outro evento para a que some.
- **Descontar do saldo o que está aplicado sozinho**: esse dinheiro não está na lista, e sumiria do patrimônio.
- **Mostrar o valor bruto**: seria um dinheiro que o dono não receberia.
