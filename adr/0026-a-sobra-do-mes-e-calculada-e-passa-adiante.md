# 0026 — A sobra do mês é calculada na leitura e passa para o seguinte

- **Status:** Aceita
- **Data:** 2026-12-27

## Contexto

O dono quer que o que sobra num mês entre no seguinte. A primeira ideia foi gravar um retrato do relatório no fim de
cada mês. Só que os bancos atrasam, e uma tag pode mudar depois: ele decidiu que, nesses casos, a sobra se corrige.

## Decisão

- A sobra que um mês recebe é tudo o que restou nos meses antes dele (`carryInto`).
  Conta do mês que o dono escolhe nos Ajustes ou, sem escolha, do primeiro com transações. Antes dele, nada soma.
  Ela começava em zero, e isso mudou no [ADR 0030](0030-a-sobra-comeca-com-o-saldo-real-das-contas.md).
  Restar é entrar menos gastar e guardar, em real, sem o que não conta no mês.
- O mês que termina no vermelho passa a falta adiante.
- Um mês fecha no dia 5 do seguinte. Até lá, o mês novo não recebia sobra nenhuma, e isso mudou no
  [ADR 0043](0043-o-mes-que-vira-sincroniza-na-hora-e-a-sobra-ja-entra.md): ela entra na virada, com um aviso.
- A sobra é calculada a cada leitura. Não há evento de fechamento.
- A sobra soma em "Entrou", e a falta, em "Gastou". Embaixo do valor cheio, a tela diz quanto dele veio do mês
  anterior. As duas entram no resultado do mês.
- Quando a base dos orçamentos é o que entrou no mês, ela inclui a sobra. A falta não a diminui: já conta como gasto.
- No gráfico mês a mês, cada mês mostra só o próprio resultado, e a sobra vem numa linha separada: a mesma sobra passa
  por todos os meses seguintes.

## Consequências

- Aparelhos com os mesmos eventos mostram a mesma sobra, e ela nunca soma duas vezes.
- Meses sem abrir o app não deixam nada por fechar.
- Mudar uma transação antiga muda a sobra de todos os meses depois dela.
- Uma transferência ou um resgate antigo que o app não reconheceu fica na sobra até o dono o tirar do mês.
- Não dá para ver como o relatório estava no dia em que o mês fechou.
- A sobra não é o saldo das contas: a compra no cartão sai no dia dela, e não no do pagamento da fatura.

## Caminhos não tomados

- **Deixar a sobra fora dos limites**: foi a primeira escolha. Na prática, quem gastava o que tinha sobrado aparecia
  passando do limite, e o app discordava do que o dono já usava.
- **Gravar um retrato do mês como evento**: cada tag trocada num mês antigo pediria outra gravação, e dois aparelhos
  poderiam gravar valores diferentes.
- **Contar sempre desde o primeiro mês do histórico**: foi a primeira escolha. Com dados reais, a sobra veio errada: as
  primeiras faturas pagam compras que o banco já não mostra, e os meses antigos não foram revisados.
- **Fechar na virada do mês**: a sobra mudaria nos primeiros dias, com o que os bancos ainda estão mandando.
