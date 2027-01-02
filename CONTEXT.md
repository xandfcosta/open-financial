# Vocabulário

Os termos do projeto, com um sentido só cada. Use estes no código, na tela e nas issues.

- **Troca** (`exchange`): receber do Google Drive o que falta neste aparelho e enviar o que
  falta lá. Dá certo só quando as duas partes dão certo. Não fala com o banco.
- **Consulta** (`check`): perguntar se há o que trocar, e trocar só se houver. É o app que faz,
  sem o dono pedir.
- **Sincronização** (`sync`): uma troca, a leitura dos bancos pelo Pluggy e outra troca. Sem
  Drive, é só a leitura dos bancos. Começa sozinha 15 minutos depois da anterior, com o app
  na tela, e aí não lê o banco que não mudou.
- **Folha** (`sheet`): o que se abre sobre a tela. No celular sobe de baixo; no computador abre ao lado.
  **Ficha** é a folha que mostra uma coisa só, como uma transação, e deixa mudá-la.
- **Seletor** (`picker`): a folha com as opções de um campo, que se abre até sobre uma ficha. No computador abre junto do
  botão. **Seletor de mês** (`monthPicker`) são as setas e o seletor com todos os meses, igual em toda tela que tem mês.
- **Citação**: uma transação mencionada na descrição de outra. O dono a escolhe com `#`, e ela aparece pelo nome.
- **Ligadas** (`linkedGroups`): as transações que uma citação une, direta ou indiretamente. Juntas são um **grupo**, com a
  conta dele: quanto entrou, saiu e sobrou, sem mudar o mês.
- **Conexão ao vivo** (`live`): o SSE por onde o service worker manda à tela, a cada segundo, o
  que mudou. Dura 30 segundos, e a tela abre a próxima. Ao abrir, faz uma consulta; na hora
  certa, começa a sincronização.
- **Contar no mês** (`MonthCountSet`): toda transação conta, até o dono dizer que não. A que não
  conta continua no histórico, fica fora das somas, e a lista a esconde até o dono pedir.
- **Nunca contar** (`IgnoredNameSet`): a escolha do dono para todas as transações de mesmo nome numa conta, inclusive as
  próximas. O que ele escolhe numa transação vale mais.
- **Só esconder** (`TransactionHidden`, `NameHidden`): a transação sai da lista, das somas e dos orçamentos, mas pesa no
  que sobra. A lista a trata como uma que não conta, até o dono pedir para ver.
- **Mês de referência** (`referenceMonth`): o mês em que a transação conta, quando o dono escolhe outro que não o de
  sempre: o do fechamento da fatura, no cartão, ou o do dia dela. O dia não muda.
- **À mão** (`manual`): a transação que o dono criou, numa conta ou num cartão do banco.
- **Repetida** (`twin`): uma à mão e uma do banco que parecem a mesma compra. **Juntar** deixa só a do banco.
- **Movimento próprio** (`ownMovement`): dinheiro que só mudou de lugar, entre contas do dono ou no
  pagamento da fatura. As duas transações dele são as **pontas**.
- **Orçamento** (`budget`): um dos seis destinos do dinheiro do mês, com ID fixo. Em Metas e
  Liberdade Financeira o dinheiro é **guardado**: não conta como gasto e nunca aparece negativo.
- **Divisão** (`plan`): a fatia de cada orçamento num mês e a **base** que elas dividem, que é o que
  entrou no mês, com a sobra do anterior, ou um valor fixo. As fatias somam sempre 100%.
- **Sobra** (`carry`): o que restou de todos os meses anteriores e entra no mês. Negativa, é a
  **falta**. Passa adiante na virada do mês. Um mês **fecha** no dia 5 do seguinte, e até lá a sobra dele pode mudar.
- **Saldo do começo** (`opening`): o que havia nas contas quando a sobra começou, menos as faturas fechadas e não pagas.
- **Conexão** (`connection`): um banco que o dono ligou no Pluggy, com um Item ID. O nome vem do
  Pluggy, ou do código do banco quando ela passa pelo Meu Pluggy. O dono pode dar outro
  (`BankNamed`), que vale em todos os aparelhos.
- **Nome fantasia** (`chosenName`): o que o dono deu a uma conta ou a um cartão (`AccountNamed`). O que veio do banco
  continua guardado, e volta quando o campo fica em branco. Edita-se em Contas ou na ficha do banco, nos Ajustes.
- **Detalhe da conta** (`detail`): o que o banco informa além do nome e do saldo, como limite, vencimento e
  cheque especial. Muda de banco para banco, e o que não vem não aparece.
- **Fatura** (`bill`): o que se paga de um cartão de uma vez. O mês do **vencimento** a identifica, e o do
  fechamento dá o nome dela na tela. É **aberta** a que ainda recebe compras, **próxima** a que vem depois e **fechada**
  a que o banco já somou ou que passou do dia previsto para fechar.
- **Mês do fechamento** (`closingMonth`): o mês em que a fatura de uma compra fecha, e em que a compra conta.
- **Aplicação** (`investment`): um dinheiro investido, como o banco a informa. O **líquido** é o que se receberia
  hoje e entra no patrimônio; o **bruto**, antes dos impostos, é o que a tela de Investimentos mostra. **Investimentos**
  são todas elas. O que a conta aplica sozinha é saldo da conta, e não uma aplicação.
- **Divisão** (`split`): quanto do valor de uma transação vai para outras tags. O resto fica na tag dela. Cada pedaço é
  uma **parte** (`partsOf`).
- **Marca** (`mark`): o que o app calcula de uma transação a cada leitura e nunca grava, como a transferência entre
  contas do dono, o mês do fechamento e a que parece repetida. `markTransactions` põe todas, na ordem certa.
  Antes dela, a transação é a **gravada** (`StoredTransaction`); depois, a **marcada** (`Transaction`).
- **Escolha** (`OwnerChoices`): o que o dono muda numa transação, como a tag, o nome e o mês em que conta. O banco nunca a
  altera, e ela passa para a transação que ficar no lugar.
- **Recorrente** (`recurring`): um gasto que se repete todo mês. O app só **sugere**, pelo nome; quem
  confirma ou recusa é o dono (`RecurrenceSet`).
- **Histórico** (`ledger`): os eventos guardados neste aparelho, criados aqui ou recebidos.
- **Trecho** (`span`): um intervalo do histórico de um aparelho. O nome de cada arquivo do
  Drive diz o trecho que ele cobre.
- **Acesso** (`access`): a permissão temporária do Google, que dura cerca de uma hora.
  **Renovar** troca o acesso vencido por um novo; **desconectar** o apaga deste aparelho.
