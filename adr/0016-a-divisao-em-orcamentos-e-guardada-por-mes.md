# 0016 — A divisão em orçamentos é guardada por mês

- **Status:** Aceita
- **Data:** 2026-12-24

## Contexto

O dono divide o mês em seis orçamentos. Mudar a divisão de hoje não pode reescrever os meses que já
passaram, e o mês novo não deve começar vazio.

## Decisão

- Os seis orçamentos têm ID fixo no código, como as tags iniciais. O dono não cria nem apaga nenhum.
- `BudgetPlanSet` traz a divisão inteira de um mês: as seis fatias e a base. A base nula é o que
  entrou no mês; senão, é um valor fixo em centavos.
- Mês sem divisão própria copia a do anterior mais próximo que tenha uma. A cópia é calculada na
  leitura, sem evento: a virada do mês não depende de o app estar aberto.
- Mudar um mês passado grava também, no seguinte, a divisão que ele já usava. Só o mês mudado muda.
- As fatias são centésimos de por cento, inteiros, e somam 10.000. Os centavos que sobram da divisão
  vão para as maiores frações, e a soma dos limites é sempre a base.
- Toda tag cai num orçamento. Trocar o orçamento da tag (`TagBudgetSet`) vale do mês atual em
  diante.
- Uma transação pode ir para outro orçamento sem mudar de tag (`TransactionBudgetSet`).
- Gasto sem tag fica fora dos seis e aparece no Início, no cartão "Por tag".
- Um orçamento de gasto está perto do limite a partir de 80% dele, e passou só acima de 100%.
- Uma fatia digitada em R$ vira a porcentagem mais próxima, em centésimos. A última digitada fica com a
  sobra dos arredondamentos, para a soma poder dar 100%.
- Só entra o que está em real. A tela diz quantas transações ficaram de fora.

## Consequências

- Um app antigo recusa o arquivo do Drive que traz esses eventos, pede para atualizar e o lê depois
  de atualizado.
- Dois aparelhos que mudam o mesmo mês sem conversar ficam com a divisão mais recente inteira, e
  nunca com uma mistura que não some 100%.
- Uma tag criada pelo dono antes desta mudança não tem orçamento até ele escolher um.

## Caminhos não tomados

- **Um evento por fatia**: dois aparelhos poderiam formar uma soma diferente de 100%.
- **Gravar a cópia na virada do mês**: cada aparelho gravaria a sua, e mês sem abrir o app faltaria.
- **Uma divisão só para todos os meses**: mudar hoje alteraria os limites de meses encerrados.
