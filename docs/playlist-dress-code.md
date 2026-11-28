# Playlist e Dress-code

HANDOFF-019. SDD `0f7350083985ff7b80f03af003cd94de6e154de0`, SPEC-006, RF-033/034, CA-095–098 e DEC-028/029/035.

Em **Conteúdo do site**, escolha um evento e a seção **Playlist da festa** ou **Dress-code**. Salve o rascunho, abra a prévia e confirme **Aprovar e publicar**. Cada coleção tem revisão, publicação e auditoria próprias. **Despublicar seção** retira a versão publicada e conserva o rascunho. **Retirar conteúdo** remove as duas versões. As mudanças dependem da revisão atual e entram em vigor sem novo build. A data do casamento continua sujeita à DEC-010.

Os IDs UUIDv4 são estáveis. A ordem dos arrays define a ordem de exibição. O editor oferece botões para reordenar e um seletor para transferir itens entre seções. São aceitas até oito seções por coleção e oito itens por seção. Títulos, artistas e nomes de cor são obrigatórios e aceitam até 120 caracteres. Orientações e observações opcionais aceitam até 160 caracteres. Títulos iguais são permitidos. O backend rejeita IDs duplicados, atributos desconhecidos, URLs e markup. A confirmação de exclusão de seção com itens afeta o rascunho até nova publicação.

## Contratos

| Rota | Resultado |
|---|---|
| `GET /api/content/invited/playlist` | `{ sections: [{ id, title, tracks: [{ id, title, artist }] }] }` |
| `GET /api/content/invited/dress-code` | `{ sections: [{ id, title, note, colors: [{ id, name, note }] }] }` |
| `GET /api/admin/content/:eventId/:section` | Estado editorial e rascunho, usando `playlist` ou `dress-code` |
| `PATCH /api/admin/content/:eventId/:section` | Salva `{ revision, draft }` |
| `GET …/:section/preview?revision=…` | Prévia da revisão salva, protegida por Access |
| `POST …/:section/publish` / `POST …/:section/unpublish` | Publica com `{ revision, approve: true }` ou despublica com `{ revision }` |
| `DELETE …/:section` / `GET …/:eventId/audit` | Retira a seção com `{ revision }` ou consulta a trilha editorial |

As rotas de convidados aceitam apenas GET sem parâmetros e revalidam no D1 o convite, a seleção do evento ativo e a publicação da unidade. Retornam 404 genérico para falta de acesso e 204 sem publicação. Uma publicação vazia retorna `{ sections: [] }` e tem mensagem própria. Em `/evento`, os dois títulos aparecem recolhidos. A expansão dispara a consulta correspondente, que usa `private, no-store`. Fechar o bloco cancela a consulta e descarta a lista. Blocos abertos revalidam ao recuperar foco ou visibilidade e a cada 15 segundos. Os contratos do conteúdo geral e do contador permanecem os mesmos.

## D1 e homologação

A migration `0010_event_editorial_sections.sql` amplia os valores aceitos em `site_content` e `site_content_audit`, preservando colunas, valores, IDs, chaves e índice de auditoria. A seleção permanece em `site_content_selection`. O smoke valida o upgrade com registros legados. Para voltar ao código anterior, mantenha a migration e os registros editoriais no D1. Se for necessário desfazer o esquema, restaure um backup anterior após exportar as novas seções e auditorias para evitar perda de conteúdo.

Um cenário fictício novo já traz os dois rascunhos. Em bases persistentes existentes, crie os rascunhos pelo editor. O smoke usa um estado descartável e exercita a publicação independente e o acesso por convite.
