# Mensagens de votos, consentimento e IA

O mural e as sugestões de IA exigem sessão válida do evento. A listagem fica em **Mural**, e o envio continua no detalhe do presente. A página pública **Privacidade** permite retirar consentimento mediante comprovante e desafio. [Regras de acesso](acesso-convites.md) · [Mural, curtidas e layouts](mural.md)

O HANDOFF-006 implementa RF-018 e RF-019, alinhados às DEC-014 a DEC-017 do SDD `82525faa53451912e3e64caeb6dbb3a21e9e9f3d`. A opção de consentimento inicia desmarcada. Uma contribuição pode ter uma mensagem de até 500 caracteres. A confirmação humana envia o texto final e a opção de consentimento ao D1. A sugestão permanece no navegador até essa confirmação.

## Desenvolvimento local

```powershell
npm.cmd ci
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run dev:messages
```

Abra `/presentes`. Em outro terminal, execute `npm.cmd run dev:admin` para abrir o painel com Access sintético. O seed inclui uma mensagem privada e outra na fila. `npm.cmd run db:reset` apaga apenas eventos fictícios e os registros dependentes. As cotas e métricas agregadas têm janela própria e não contêm conteúdo de eventos. Em desenvolvimento e testes, o adapter determinístico roda em um ponto de entrada Vite separado e aceita somente origin loopback. O build padrão usa o Worker sem o simulador.

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
npm.cmd run build:admin
$env:TEST_EDGE = '1' # Opcional, se o Edge estiver instalado
npm.cmd run test
npm.cmd run test:admin
git diff --check
```

Execute as suítes em sequência. Cada uma provisiona um D1 local descartável. Os testes incluem a migração, corrida de submissões, falha no meio da transação, isolamento, revogação, moderador com JWT sintético e chamadas ao adapter injetado.

## Contratos HTTP

| Rota | Contrato |
|---|---|
| `POST /api/gifts/:id/contributions` e `POST /api/invitations/gifts/:id/contributions` | Mantêm o contrato anterior. Para anexar texto no mesmo envio, recebem também `receipt` e `message` com `body`, `consent` e `mode`. Use `message: null` com comprovante para habilitar anexo posterior. A resposta inclui `messageSaved: true` quando há mensagem persistida. |
| `POST /api/gifts/:id/message` e `POST /api/invitations/gifts/:id/message` | Anexam uma mensagem a uma declaração existente pelo mesmo `operationId`. O fluxo livre exige o comprovante original. O vinculado também revalida sessão e participante; um registro legado vinculado pode receber o primeiro comprovante na transação. |
| `POST /api/gifts/messages/revoke` | Recebe `receipt` e `challenge`. Comprovantes bem formados recebem a mesma resposta genérica, inclusive em revogação repetida. A mutação remove a visibilidade e registra auditoria na mesma transação. |
| `GET /api/gifts/mural` e `GET /api/gifts/mural?cursor=…` | Entrega até 24 itens com ID opaco, texto, inicial e estado das curtidas, além do layout publicado e de `nextCursor`. A consulta filtra por evento ativo, presente publicado, consentimento válido e decisão aprovada. A resposta usa `private, no-store`. |
| `POST /api/ai/gift-message` | Recebe apenas `giftId`, `tone` e `challenge`. O servidor verifica se o presente está publicado e encaminha apenas tom e contexto genérico de casamento. A resposta é texto sugerido, separado do envio. |
| `GET /api/admin/gifts/messages`, `GET /api/admin/gifts/messages/audit` e `POST /api/admin/gifts/messages/:id/moderation` | Usam Worker administrativo, Access e paginação. A fila filtra mensagens elegíveis e decisões usam versão otimista. Auditoria registra alvo, ação, ator, data e resultado. |

Ao repetir o envio, reutilize o UUID da operação, o mesmo comprovante e o conteúdo original. A API grava só o hash do comprovante de 256 bits gerado pelo navegador e o fluxo o mostra após consentimento e gravação confirmada. Guarde-o fora do site. Se perdido, a recuperação depende de atendimento pelos noivos. Declarações livres do HANDOFF-005 foram criadas sem prova de posse. O backend não vincula mensagens a esses registros por nome ou UUID; o tratamento desses casos depende de procedimento aprovado. O painel pode retirar uma publicação de forma auditada e sem restaurar o consentimento.

Presente oculto, arquivado ou pertencente a evento encerrado sai da consulta pública e mantém histórico no painel durante a retenção. Se um presente for republicado, a consulta volta a incluir as mensagens cuja aprovação e consentimento continuam válidos. Uma mensagem rejeitada, despublicada ou revogada permanece fora do mural. A página consulta novamente ao recuperar foco de visibilidade e a cada 15 segundos. Respostas seguintes à revogação já excluem a mensagem, e cópias produzidas antes por terceiros ficam fora do controle do site.

## Segurança da IA e produção

- A IA usa a proteção Turnstile e o rate limiting herdados de presentes. O D1 reserva atomicamente quatro cotas diárias, por navegador, origem de rede, origin HTTPS e total. O navegador recebe cookie opaco `HttpOnly`; a cota total e a de rede também se aplicam caso alguém troque de cookie. Uma tentativa que chega ao modelo consome cota mesmo se falhar. Métricas registram contagens agregadas de sucesso e falha. Os contadores guardam chaves com hash quando aplicável e expiram pela limpeza oportunista; inclua a limpeza total no checklist de encerramento.
- O ambiente local propõe três sugestões por navegador por dia UTC. A produção exige aprovação e configuração explícita de `GIFT_AI_ENABLED`, `GIFT_AI_MODEL`, binding `AI` e cotas `GIFT_AI_BROWSER_DAILY`, `GIFT_AI_SOURCE_DAILY`, `GIFT_AI_ORIGIN_DAILY` e `GIFT_AI_GLOBAL_DAILY`, além dos bindings de proteção do HANDOFF-005. A chamada usa contexto pequeno e fixo e limite de 160 tokens de saída. O teto opera por tentativas diárias; a equivalência financeira, a disponibilidade de plano e o limite de gasto do provedor precisam ser validados antes da ativação. O candidato é `@cf/google/gemma-4-26b-a4b-it`. O formulário manual e o exemplo local continuam disponíveis quando a IA estiver desabilitada ou falhar. [Modelo, parâmetros e preço](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/) · [Limites e cobrança de Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- `GIFT_MURAL_LIVE_ENABLED=true` exige autorização separada. Aprovar antes o uso de inicial no mural, o aviso de privacidade e o procedimento de atendimento e retirada com comprovante perdido. Validar Access com MFA, Turnstile, rate limiting e políticas de cache no domínio aprovado.
- Aplique a migration `0004_gift_messages.sql` antes dos Workers e preserve as tabelas no rollback. Volte ao Worker anterior para retirar as rotas e mantenha a mídia e as declarações existentes. No expurgo autorizado, remover eventos cascateia mensagens e auditoria. Trate contadores e métricas, backups e exportações no checklist da DEC-011, com limite de três meses de calendário após o evento.
