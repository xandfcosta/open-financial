# 0042 — As transações ligadas se veem juntas, num grupo com a conta dele

- **Status:** Aceita
- **Data:** 2027-01-01

## Contexto

O dono liga transações citando uma na descrição da outra ([0032](0032-a-descricao-cita-outra-transacao-e-mostra-o-nome-dela.md)).
A ligação só aparecia dentro da ficha, sem o dia nem o valor da outra. Para saber quanto sobrou de um resgate que pagou
três compras, era preciso abrir uma ficha de cada vez.

## Decisão

- As ligadas formam um grupo (`linkedGroups`), que segue a cadeia inteira: duas compras que citam o mesmo resgate estão
  no mesmo grupo, mesmo sem uma citar a outra.
- Uma folha mostra o grupo por ordem de dia, com as de qualquer mês, e no alto quanto entrou, quanto saiu e quanto sobrou
  ou faltou.
- Chega-se a ela pelo sinal na lista, que diz quantas são, ou pela linha "Ver as ligadas" na ficha. O resto da linha da
  lista continua abrindo a ficha.
- A conta usa o valor cheio do banco, mesmo da que conta em parte ou está fora do mês. Ela só existe na folha: nenhuma
  soma do mês muda.
- A que saiu da conta ainda junta quem a cita e aparece pelo nome, mas não entra na conta nem no número.
- "Citada em" continua na ficha: é a frase que diz o motivo.

## Consequências

- Nenhum evento novo. O grupo é calculado das descrições a cada leitura, uma vez para a lista inteira.
- Compras sem relação que citam a mesma transação, como o salário, caem no mesmo grupo.

## Caminhos não tomados

- **Só as ligações diretas**: partindo de uma das compras, faltariam as outras, e a conta sairia errada.
- **Um quadro com as ligadas na própria ficha**: só serviria para as diretas e deixaria a ficha mais longa.
- **Abrir as ligadas embaixo da linha, na lista**: as de outro mês apareceriam no meio de uma lista que não as soma.
- **Contar só a parte que conta no mês**: a pergunta é de onde veio o dinheiro, e ele saiu inteiro.
