# Conteúdo do site público

O HANDOFF-008 implementa RF-001, RF-002, RF-003, RF-012 para conteúdo e RF-013 para envio manual. A referência é a SPEC-001 e a SPEC-004 da baseline `82525faa53451912e3e64caeb6dbb3a21e9e9f3d` do SDD. A DEC-010 continua pendente.

## Operação local

```powershell
npm.cmd ci
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run dev:messages
```

Em outro terminal rode `npm.cmd run dev:admin`. Em **Conteúdo do site**, escolha o evento e a seção, edite os campos, salve o rascunho e abra a prévia privada. Confira a versão e confirme **Aprovar e publicar**. **Selecionar evento para o site** é uma confirmação independente que aponta a leitura pública para as versões já aprovadas daquele evento. O seed local cria um rascunho narrativo sintético de demonstração. As datas e os endereços reais continuam pendentes.

Editar um rascunho preserva o snapshot público anterior até nova aprovação. Despublicar retira o snapshot e preserva o rascunho. Retirar conteúdo esvazia a seção e conserva apenas versão, tombstone e auditoria. A ordem dos blocos, orientações e perguntas é a ordem validada da lista salva. A prévia lê a revisão exata no Worker administrativo. Se outro editor alterar a revisão, o backend responde com conflito.

O diálogo que exibe um link recém-emitido ou rotacionado oferece um texto pronto para copiar e enviar manualmente. O texto é formado no navegador a partir do link em memória e é descartado com o diálogo.

## Contratos

| Rota | Uso |
|---|---|
| `GET /api/content/site` | Projeção pública da Home aprovada para o evento selecionado e ativo. Resposta `no-store`. |
| `GET /api/content/invited` | História, evento, hospedagem e FAQ aprovados. Exige sessão válida do evento selecionado. Playlist e Dress-code têm endpoints próprios carregados ao abrir o respectivo cartão. [Regras de acesso](acesso-convites.md) |
| `GET/POST /api/admin/content/selection` | Consultar e selecionar o evento público. O POST exige `eventId`, `revision` e `approve: true`. |
| `GET/PATCH/DELETE /api/admin/content/:eventId/:section` | Ler estado, salvar `{ revision, draft }` e retirar com `{ revision }`. Uma seção inédita tem revisão zero. |
| `GET /api/admin/content/:eventId/:section/preview?revision=N` | Prévia autenticada da revisão salva. |
| `POST /api/admin/content/:eventId/:section/publish` e `/unpublish` | Publicar com `{ revision, approve: true }` e despublicar com `{ revision }`. A seção `event` aceita `editorialOnly: true` para publicar exclusivamente avisos e instruções daquela revisão. |
| `GET /api/admin/content/:eventId/audit` | Histórico paginado com ator pseudonimizado, seção, operação, horário e resultado. |

As seções são `home`, `story`, `event`, `lodging` e `faq`. O Worker valida formas e limites dos campos, normaliza Unicode, rejeita markup e convites em texto, e recusa perguntas equivalentes no FAQ. Cada orientação aceita um link opcional para um domínio externo HTTPS, inclusive com caminho, sem credenciais, porta, parâmetros ou fragmento. Ao salvar, o painel indica a orientação, o campo e o motivo de cada erro, inclusive para orientações recolhidas. Quem publica confere o destino antes de aprovar. O navegador abre links externos com `noopener noreferrer`.

Se a revisão publicada não aparecer, compare o evento do editor com o evento selecionado para o site. A publicação fica vinculada ao evento em que foi salva. Para História, Evento, Hospedagem, FAQ, Playlist e Dress-code, o convite também precisa pertencer ao evento selecionado. Quando ainda não há versão aprovada, o site usa a mensagem de conteúdo indisponível. Playlist e Dress-code consultam suas publicações ao abrir cada cartão. O binding de detalhes oficiais se aplica aos dados operacionais do casamento, enquanto as demais seções seguem suas próprias publicações.

## DEC-010, mapa e horário

O CMS lê `events.event_at` e `events.time_zone` e apresenta o horário localizado em português do Brasil com fuso explícito. A edição da data operacional fica bloqueada no CMS. Para publicar local e mapa, os Workers precisam do binding `SITE_EVENT_DETAILS_APPROVED` com o ID do evento aprovado, horário e fuso válidos, nome do local e endereço completos. O backend guarda uma impressão do horário e do fuso aprovados. Se esses dados mudarem no D1, o site retira os detalhes até nova aprovação. Enquanto a prévia não tiver os detalhes, **Publicar avisos e instruções** cria um snapshot editorial e guarda os detalhes somente no rascunho. [Formato dos links do Google Maps](https://developers.google.com/maps/documentation/urls/get-started)

## Segurança e publicação futura

A seleção e as mutações usam a versão esperada, origem validada e o gate Access do Worker administrativo. Cada alteração aceita e sua auditoria entram na mesma transação D1. O Worker público lê um único evento selecionado por consulta, filtra encerramento e expurgo e retorna somente campos de apresentação. O HTML compartilhável continua com os metadados estáticos do site. Open Graph dinâmico e preview em WhatsApp dependem de um fluxo futuro com verificação em crawlers.

Em uma atualização autorizada, aplique `0006_site_content.sql` antes de publicar os Workers. Para rollback, retorne aos Workers anteriores e mantenha o D1. A remoção do evento cascateia conteúdo e auditoria e limpa a seleção. Use `npm.cmd run db:reset` apenas com os servidores parados para limpar as fixtures. A retenção e o expurgo reais seguem DEC-011.

Para produção, revisar os textos, os destinos de links e a DEC-010, validar Access com Google/MFA e retestar em celulares físicos. A ativação dos bindings, a migração remota, o domínio e o deploy exigem autorização.
