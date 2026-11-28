# Galeria colaborativa

HANDOFF-020. SDD `0f7350083985ff7b80f03af003cd94de6e154de0`, SPEC-007, RF-035/036, CA-099–105 e DEC-031–034.

## Envio e retirada

Abra **Galeria** com um convite fictício válido. Selecione até dez originais JPEG, PNG ou WebP de até 15.000.000 bytes cada, revise as prévias locais e confirme o consentimento. Cada arquivo tem resultado próprio. O convite compartilha a cota de 50 submissões válidas, inclusive após o prazo de RSVP enquanto o evento estiver ativo. Rejeições de formato e falhas anteriores ao commit D1 não entram na cota. Retiradas, rejeições após revisão e exclusões continuam no histórico da cota.

Guarde cada comprovante fora do site. O Worker deriva o comprovante do segredo aleatório no cookie da sessão e guarda apenas o hash do comprovante no D1. Em **Privacidade → Retirar autorização de uma foto**, ele funciona mesmo sem sessão de convite. O retorno é neutro para comprovantes desconhecidos, usados ou válidos. A retirada bloqueia imediatamente novas leituras, registra auditoria e põe a mídia na fila de limpeza. O aviso de privacidade, o texto de consentimento e o atendimento a terceiros sem comprovante ainda exigem revisão jurídica e operacional.

## Contratos

| Rota | Contrato |
|---|---|
| `GET /api/invitations/gallery/uploads/protection` | Configuração do desafio |
| `POST /api/invitations/gallery/uploads` | Reserva lote com `batchId`, `operations` (1–10 UUIDs distintos), `consent: true`, `consentVersion: "gallery-v1"` e `challenge`. Expira em 30 min |
| `PUT /api/invitations/gallery/uploads/:batchId/:operationId` | Um original binário. Retorna `{ id, receipt }`. Uma repetição autorizada devolve o ID original. O comprovante só é recuperável na sessão original durante a janela do lote |
| `GET /api/gallery/withdraw/protection` e `POST /api/gallery/withdraw` | Desafio e retirada anônima por `{ receipt, challenge }` |
| `GET /api/admin/gallery/submissions?eventId=…&status=…` | Fila, filtrada e paginada com `limit` e `offset` |
| `PATCH /api/admin/gallery/submissions/:id` | `{ version, action }`, com `title`, `alt`, `caption` e `visibility` (PRIVATE ou INVITED) na aprovação. Ações `APPROVE`, `REJECT`, `UNPUBLISH` e `DELETE` |
| `GET /api/admin/gallery/submissions/audit?eventId=…` | Auditoria paginada |
| `GET /api/admin/gallery/media/:id` e `POST /api/admin/gallery/media/cleanup` | Prévia privada e reconciliação de mídia aposentada e estágios interrompidos |

As mutações verificam origem. O Worker deriva evento e grupo da sessão por cookie HTTPOnly e contexto. Uma reautorização D1 precede o commit. O Worker público aplica `private, no-store` também às respostas de erro. O álbum sistêmico admite publicação exclusiva para convidados. A publicação da foto depende de moderação explícita e das permissões do álbum. As rotas de escrita legadas não administram itens enviados.

## Processamento e operação

O Worker aceita um original por requisição, com leitura limitada ao tamanho decimal e 30 segundos. Ele confere a estrutura e as dimensões antes de acionar os decodificadores WASM de PNG, MozJPEG e libwebp. O pipeline aceita até 8 MP, 6.000 pixels no lado maior e proporção de até 8:1. PNG de 16 bits e formatos animados ficam fora do perfil de entrada. O contêiner precisa terminar no marcador esperado. O Worker retira metadados externos ao fluxo de pixels antes de decodificar e reconstrói um PNG a partir dos pixels. O derivado cabe em 4 MiB, com lado máximo de 1.600 pixels. A rotação EXIF é descartada com os demais metadados. O R2 recebe somente o derivado.

O lote não carrega todas as fotos na memória do Worker. Há uma operação de ingestão ativa por isolate e uma reserva com prazo no D1 por convite. Para responder com 413 por meio de proxies ainda recebendo a requisição, um excesso declarado de até 64 KiB pode ser descartado em streaming sob a mesma reserva. Para uso fora de loopback, o código exige configuração explícita, desafio e rate limit de borda por IP. Nenhuma configuração remota foi aplicada. Orçamento de CPU e memória fora do emulador ainda requer medição.

A migration aditiva `0011_guest_gallery_submissions.sql` mantém álbuns, fotos e mídias existentes. Ela cria a identidade única do álbum por evento, tabelas de lote, reserva, submissão e auditoria. O objeto entra no R2 privado em estágio, e a transação D1 anexa a mídia e conta a submissão. Falhas retornam a mídia não anexada à fila de limpeza. Se o processo parar antes do commit, **Repetir limpeza da galeria** recolhe estágios com pelo menos uma hora. Rejeição e exclusão tentam limpar imediatamente. Para retiradas e falhas transitórias, a operação administrativa pode ser repetida. O expurgo integral de eventos e backups ainda depende da rotina operacional da DEC-011. Em rollback do código, mantenha as guardas de leitura e moderação enquanto houver submissões.
