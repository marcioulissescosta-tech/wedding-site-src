# Mural de votos

HANDOFF-017, conforme SPEC-005, RF-029 a RF-031, CA-088 a CA-092 e DEC-025 a DEC-027 do SDD em `0f7350083985ff7b80f03af003cd94de6e154de0`.

O menu geral abre **Mural** em `/mural`. A rota exige convite válido e usa o retorno já validado de **Meu convite**. A criação de recados continua no detalhe de cada presente. A retirada de consentimento usa o comprovante privado em **Privacidade**, inclusive sem convite.

## Contratos

| Método e caminho | Acesso e resultado |
|---|---|
| `GET /api/gifts/mural` e `GET /api/gifts/mural?cursor=…` | Sessão de convite. Até 24 itens ordenados por `published_at DESC, id ASC`, o layout publicado e `nextCursor` (`null` ao fim). Cada item contém `id`, `body`, `author` (inicial), `likes` e `likedByInvitation` |
| `POST /api/gifts/mural/:id/like` | Curtir com sessão válida do mesmo evento, origem igual e corpo vazio. Retorna `likes` e `likedByInvitation` |
| `DELETE /api/gifts/mural/:id/like` | Desfazer a curtida compartilhada, com as mesmas guardas e resposta |
| `GET /api/admin/gifts/messages/presentation/:eventId` | Access. Consulta rascunho, layout publicado, versão e data de publicação |
| `GET /api/admin/gifts/messages/presentation/:eventId/preview` | Access. Consulta rascunho e até seis recados elegíveis para prévia |
| `PATCH /api/admin/gifts/messages/presentation/:eventId` | Access e origem igual. Salva rascunho com `layout` e `version` |
| `POST /api/admin/gifts/messages/presentation/:eventId/publish` | Access e origem igual. Publica o rascunho da `version` informada |

O Worker combina publicação do presente, consentimento explícito vigente, moderação aprovada, publicação do recado, corpo com texto, ciclo de vida do evento e autorização da sessão. Respostas de convidados, erros e mutações usam `private, no-store` e variação por cookie e contexto. A inicial é a única identificação do remetente na projeção. O texto é renderizado como texto e a contagem representa grupos distintos. Os IDs de grupos ficam no servidor. O Like é idempotente, e a transação revalida o convite e a elegibilidade após a limitação de tentativas.

O cursor usa como limite exclusivo a data e o ID do último recado entregue. O limite continua válido se esse recado sair do Mural. Ao avançar, recados que continuam elegíveis mantêm sua posição em relação ao limite, inclusive quando empatam no horário. Cada consulta refaz os filtros de consentimento e publicação. Recados publicados depois do limite na ordem de navegação podem aparecer nas páginas seguintes. Para ver os mais novos, volte ao início.

O cursor é criptografado e autenticado pelo Worker com chave derivada da sessão atual. O cliente deve reutilizá-lo como recebido. Cursor inválido, repetido na query ou emitido para outra sessão recebe HTTP 400 com credencial de sessão apresentada. O cursor permanece na URL no recarregamento e no histórico. Após trocar de sessão, abra **Início do mural** para recomeçar. A paginação não exigiu mudança no esquema D1.

## Armazenamento e operação

A migration aditiva `0009_mural_reactions_presentation.sql` cria reações, limites por convite, apresentação por evento e auditoria de layout. A chave composta impede duplicatas concorrentes. FKs com exclusão em cascata e guardas SQL mantêm o vínculo com o evento e a retenção. A revogação e a despublicação removem recado e curtidas da API, preservando registros dentro do prazo de retenção. O limite persistente admite até 60 tentativas de reação por convite por minuto. O caminho HTTPS também usa o limitador de borda existente se autorizado e configurado no futuro.

No painel, escolha o evento em **Configuração do mural**, salve o rascunho, abra a prévia e publique explicitamente. Cards é o padrão. Balões e Quotes mudam a apresentação dos mesmos recados e reações. Salvar e publicar registram ator validado, layout e versão na mesma transação. Conflitos de versão pedem nova consulta. As transições e a auditoria de moderação existentes continuam no mesmo painel.

O gate `GIFT_MURAL_LIVE_ENABLED` permanece desabilitado por padrão e a demonstração usa loopback. Nenhuma alteração de configuração remota é necessária para homologação local. Numa reversão de código, preserve as tabelas e a auditoria. Uma versão anterior pode voltar a apresentar a listagem em Presentes e ficará sem o suporte às reações e aos layouts; mantenha o Worker privado e o gate desabilitado ao avaliar a reversão.
