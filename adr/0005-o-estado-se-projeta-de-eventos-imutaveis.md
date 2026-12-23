# 0005 — O estado se projeta de eventos imutáveis

- **Status:** Aceita
- **Data:** 2026-12-22

## Contexto

O mesmo histórico muda em mais de um aparelho, inclusive offline. Guardar só o
estado final obriga a adivinhar, na junção, quem mudou o quê.

## Decisão

A fonte da verdade é um registro de eventos que só cresce. As telas leem
projeções, que podem ser apagadas e refeitas.

- Todo evento tem ID único, aparelho de origem, versão e posição num relógio
  lógico. O ID do aparelho desempata. Ao receber eventos, o relógio avança até o maior
  deles, para o próximo evento vir depois de tudo o que o aparelho já viu.
- Aplicar o mesmo evento de novo não tem efeito.
- Os mesmos eventos produzem o mesmo estado, em qualquer ordem de chegada.
- Duas mudanças no mesmo campo: vale a última na ordem comum. Campos diferentes
  não conflitam.
- Dado do banco vira evento só quando aparece, muda ou some. Saldo tem um
  registro por dia.
- Preferência de aparelho não é evento.
- O dono pode apagar tudo de um aparelho, nunca uma parte. A identidade do aparelho vai
  junto. Se ela ficasse, o relógio recomeçaria do zero e repetiria IDs que já estão no Drive.

## Consequências

- Existe um histórico único, com a origem de cada mudança e como desfazê-la.
- Tela nova pode nascer do passado.
- Formato antigo precisa ser entendido para sempre, daí a versão no evento.
- Apagar de verdade exige reescrever o histórico; excluir só esconde.
- Snapshot é atalho de leitura. Nenhum evento é apagado por existir snapshot.

## Caminhos não tomados

- **Estado final por aparelho, com junção**: mais simples, mas reenvia tudo a
  cada mudança e perde o histórico.
- **Biblioteca de CRDT**: resolve edição concorrente de texto, problema que este
  app não tem.
- **Biblioteca de event sourcing**: um registro e funções puras bastam.
