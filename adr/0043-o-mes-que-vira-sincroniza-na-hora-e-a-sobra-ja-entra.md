# 0043 — O mês que vira sincroniza na hora, e a sobra já entra

- **Status:** Aceita
- **Data:** 2027-01-02

## Contexto

O mês anterior fechava no dia 5, e até lá o novo não recebia sobra nenhuma ([0026](0026-a-sobra-do-mes-e-calculada-e-passa-adiante.md)).
Nesses dias, o resultado e os limites dos orçamentos ignoravam o dinheiro que o dono já tinha. Ele prefere ver a sobra
logo, sabendo que ela pode mudar.

## Decisão

- A sobra entra no mês novo desde o primeiro minuto dele, em Brasília. O mês anterior continua fechando no dia 5, e até lá
  a tela avisa que ela pode mudar (`isOpen`).
- A primeira sincronização de cada mês, em cada aparelho, não espera o intervalo e lê todos os bancos, mesmo os que não
  mudaram. Com o app aberto, ela começa na virada. Com ele fechado, na próxima abertura.
- O app descobre que o mês virou comparando a hora da última tentativa com a de agora. Nada novo é guardado.
- Ela lê o que o Pluggy já tem, como o botão "Sincronizar agora". Não pede ao Pluggy que busque nos bancos.
- O banco que não responde não segura a sobra. O aviso diz quantos faltam ler desde a virada, mesmo depois do dia 5.
- No mês ainda sem transações, o Início mostra o resultado se houver sobra ou falta.

## Consequências

- A sobra e os limites dos orçamentos podem mudar nos primeiros dias do mês.
- O que o banco lançou depois da última busca do Pluggy só chega na busca seguinte. Por isso o aviso fica até o dia 5.
- A sobra continua calculada a cada leitura, sem evento de fechamento: dois aparelhos com os mesmos eventos mostram a mesma.
- O aviso do banco que falta é de cada aparelho, porque cada um lê os bancos por conta própria.

## Caminhos não tomados

- **Pedir ao Pluggy que busque nos bancos na virada**: traria o último dia mais cedo. O dono preferiu ler o que já está lá.
- **Segurar a sobra até todos os bancos responderem**: um banco fora do ar esconderia o dinheiro dos outros.
- **Guardar o mês da última leitura completa**: a tentativa anterior já diz isso. A que falha ou para no meio é refeita pelas
  regras que já existiam ([0035](0035-o-app-so-le-o-banco-que-mudou.md)).
