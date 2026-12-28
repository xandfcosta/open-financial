# 0034 — A sincronização e os avisos dela moram no badge

- **Status:** Aceita
- **Data:** 2026-12-28

## Contexto

O botão de sincronizar ficava só no Início, e o estado, no badge do menu. Os avisos se dividiam entre os dois. O badge
contava quantos havia, sem dizer qual importava, e sumia quando nada estava conectado.

## Decisão

- O botão de sincronizar fica nos detalhes do badge, em todas as telas. O de Ajustes, que troca só com o Drive, continua.
- Abrir o app na hora certa continua sincronizando sozinho.
- O badge aparece sempre. A primeira linha é o aviso mais importante, e os detalhes trazem todos, em ordem
  (`syncWarnings`):
  1. o Google recusa o app;
  2. o Pluggy recusa a chave;
  3. o acesso ao Google venceu;
  4. o que falhou na última leitura de um banco ou na última troca;
  5. o Drive não está configurado;
  6. o Pluggy não está configurado.
- Cada aviso traz a ação que o resolve. O que falhou numa leitura se resolve sincronizando de novo.
- "Recusa o app" é diferente de "acesso vencido": renovar não resolve. O app a reconhece quando o Drive responde que ele
  está desligado, sem a permissão ou barrado pela organização da conta. Ela avisa mesmo numa consulta feita sozinha.
- A chave recusada é um aviso só, e não um por banco.
- A volta do Google leva o dono na hora à tela em que ele estava. O app termina de conectar sozinho, e o badge mostra
  "Conectando ao Drive…". Se o Google não der o acesso, o motivo aparece no badge e em Ajustes.
- Só a resposta que o app não pediu para numa página própria: dela não se sabe para onde voltar.

## Consequências

- Quem não usa o Drive vê sempre o aviso de que ele não está configurado.
- O Google mostra algumas recusas na própria tela de login, e delas o app não fica sabendo.
- O botão do badge não vai ao Google. Com o acesso vencido, ele lê os bancos, e o aviso ao lado renova o acesso.
