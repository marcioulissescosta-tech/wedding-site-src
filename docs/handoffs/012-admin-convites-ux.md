# HANDOFF-012 — Administração de convites: lista expansível, modal, date-picker e auditoria sob demanda

**Status:** PRONTO PARA EXECUÇÃO PELO CODEX.
**SRC:** `marcioulissescosta-tech/wedding-site-src`
**Branch obrigatória:** `feature-admin-invitations-ux`, criada da `main` após merge do PR #12 (HANDOFF-011).
**SDD:** `marcioulissescosta-tech/wedding-site-sdd`, `main`, registrar SHA consultado.
**Rastreabilidade:** DEC-007, DEC-020, **DEC-022**, DEC-024; RF-009, RF-010, **RF-026**; CA-038–042, **CA-077–079**, CA-062–066, CA-083; SPEC-004.
**Limites absolutos:** **somente desenvolvimento e homologação local**, D1/R2 emulados e identidades Access sintéticas. Não executar `wrangler deploy`, acessar/provisionar Cloudflare remota, modificar `main`, abrir PR ou fazer merge sem aprovação. Não cadastrar dados reais.

## Objetivo

Reformar a experiência de **Administração > Convites** mantendo intactos o resumo existente e os fluxos já implementados:

1. Substituir cards individuais de grupos por **lista de grupos expansível e paginada**. Cabeçalho de cada grupo exibe nome e resumo (confirmados, pendentes, recusados, `max_attendees`, acompanhantes, estado e expiração). Expandir consulta e mostra **apenas participantes daquele grupo** e respectivos estados, em linhas compactas. O botão **Editar grupo** fica **somente no final da lista expandida**.
2. A edição do grupo ocorre em **modal acessível**: nome, limites de presença, vagas adicionais, data/hora de expiração; salvar, cancelar, feedback e controle de versão. Ações de adicionar/editar/remover participante e rotacionar/revogar convite continuam funcionais e protegidas.
3. Substituir a entrada textual de data ISO na criação/edição de convites por **date-picker** com seletor de **hora, minuto e fuso** explícitos; backend continua recebendo instante ISO com offset ou UTC e validando o instante. Usar o fuso cadastrado em `events.time_zone` sempre que aplicável; tratar horário inexistente/ambíguo por DST.
4. Manter **Auditoria fechada por padrão**, abrindo e carregando seus dados **somente quando o administrador selecionar a opção**. Paginar e filtrar no servidor; não montar milhares de cards nem buscar histórico no dashboard inicial.
5. Atualizar roteiro local e smoke para que você e Luzia possam avaliar estas telas sem Cloudflare, sem perder a demo.

## Contexto existente — leitura obrigatória

- `AGENTS.md`, `README.md`, handoffs 004, 009, 010 e 011, `docs/homologacao-local.md`, `docs/homologacao-checklist.md`.
- `admin/src/AdminApp.tsx`, `admin/src/forms.tsx`, `admin/src/components.tsx`, `admin/src/api.ts`, estilos admin, `shared/admin.ts`, `shared/rsvp.ts`.
- `worker/admin/index.ts`, `worker/admin/api.ts`, `worker/admin/repository.ts`, `worker/admin/inputs.ts`, `worker/public/rsvp/time.ts`, `migrations/0001_rsvp.sql`–`0007_invitation_short_codes.sql`, suites `tests/admin/api.spec.ts`, `tests/admin/browser.spec.ts`, fixtures, `scripts/demo/fixtures.ts`, `scripts/demo/smoke.ts`, `scripts/admin-local.ts`.
- SDD `main`: `docs/decisions/ADENDO-2026-11-homologacao.md`, `docs/specs/SPEC-004-painel-admin.md`, `docs/03-criterios-aceitacao.md`, `docs/02-modelo-dominio.md`, `docs/security/modelo-ameacas.md` e `docs/planning/ajustes-pos-homologacao-2026-11.md`.
- A API existente já pagina `GET /api/admin/invitations` e `/invitations/:id/guests`, com filtros e `/audit`. **Reaproveitar antes de criar contratos novos**.

## Entrega A — lista expansível e carregamento seletivo

1. Alterar a seção `Invitations` em `admin/src/AdminApp.tsx`: lista vertical sem cards por grupo, com cabeçalho acionável acessível (`button`, `aria-expanded`, `aria-controls`) que contém nome, estado, expiração, confirmados/pendentes/recusados, capacidade total e quantidade de acompanhantes. Usar classes e espaçamento responsivos.
2. Ao iniciar o dashboard carregar apenas resumo e lista paginada (além das consultas estritamente necessárias das demais seções), **sem buscar participantes de todos os grupos**. Só requisitar `GET /invitations/:id/guests` para o grupo expandido; colapsar deve dispensar novas consultas, limpar estado e não mostrar informações de grupo anterior. Preferir no máximo uma expansão por vez, com alternância sem vazamento.
3. Exibir na área expandida todos os participantes daquele grupo por páginas, status nominal e adicional, filtros e contagem legível. O botão **Editar grupo** só aparece **após os participantes**, no final do agrupamento expandido; abrir modal. Não eliminar a edição administrativa individual nem criação de participante: podem ficar num subpainel da expansão, sem sacrificar a visão geral.
4. Paginação/filtros preservados ao expandir, voltar, atualizar ou fechar modal; quando grupo deixar de constar no filtro após mutação, remover expansão e avisar. Em respostas HTTP tardias não permitir que dados de grupo A apareçam em B. Não abrir modal sobre dados obsoletos.
5. Preservar exportação CSV por filtros/grupo, confirmação de revogação e rotação (código + link longos só visíveis no momento de emissão), com a mesma segurança de `Access` e proteção contra exposição de tokens em DOM/logs/URL.
6. Para escala, não realizar consulta N+1 de participantes; limitar payloads no servidor, usar filtros paginados e buscar grupo sob demanda. As contagens do cabeçalho devem ser consistentes com D1, inclusive registros ADDITIONAL legados. Paginação já limitada a 50; não ampliar sem justificativa.

## Entrega B — modal para editar grupo

1. Reutilizar `Dialog` nativo de `admin/src/components.tsx`, adaptando se necessário para foco inicial, trap de foco nativo, Escape, fechar, cancelar, retorno de foco ao botão **Editar grupo**, scroll interno em telas pequenas e nomes acessíveis. Não usar edição inline do grupo como fluxo principal.
2. O modal permite editar `groupName`, `expiresAt`, `maxAttendees`, `maxAdditionalGuests`, respeitando `admin_version` e os triggers que impedem reduzir limites abaixo da ocupação; mostrar claramente erros `mutation_conflict`, `additional_limit` e `attendee_limit`, com recarregamento sem perder alterações não confirmadas indevidamente.
3. Botões de confirmação/cancelamento explícitos; bloquear duplo envio, preservar os dados exibidos até salvar, não concluir modal nem declarar sucesso antes de resposta positiva. Ao salvar, atualizar apenas estado necessário e cabeçalho sem recarregar a página inteira.
4. Manter a edição administrativa de participantes (nominais e adicionais) separada do modo de convidados: admin pode corrigir nome/status de ADDITIONAL conforme as permissões já aprovadas, sempre auditado. O bloqueio de `PATCH` de nomes para convidados no HANDOFF-011 **não** se aplica ao Worker administrativo.
5. Se grupo revogado/expirado, exibir estado e operações compatíveis: manter a regra de que rotação/reativação envolve geração de novo link e código e confirmação explícita. Não tentar recuperar hashes de convites antigos.

## Entrega C — date-picker, hora e fuso corretamente convertidos

1. Em `InvitationForm` para novo convite e edição, usar controles acessíveis `type='date'` (ou date-picker local sem serviço externo), `type='time'` e campo/seleção de **fuso IANA explícito**. O evento selecionado define a opção inicial `timeZone`; para edição, obter o fuso a partir de `eventId` do convite ou informação segura de evento, sem inferir pelo relógio da máquina. Não deixar o timezone do navegador mudar a expiração silenciosamente.
2. Renderizar os valores atuais em horário civil do evento (`pt-BR`, por `Intl.DateTimeFormat` com `timeZone`) e permitir roundtrip para instante UTC/ISO com offset **verificado no backend**. **JavaScript `Date('YYYY-MM-DDTHH:mm')` interpreta fuso local do navegador — não usar esse atalho**. Escolher estratégia determinística e testada (biblioteca de timezone existente/adequada ou conversão explícita verificada para IANA); evitar dependências externas desnecessárias.
3. Tratar horário inexistente/duplicado em mudança DST do fuso de forma inequívoca: rejeitar horas inexistentes; para horas ambíguas exigir escolha do offset/ocorrência ou política clara que não antecipe automaticamente a expiração. Guardar instante como ISO com `Z` ou offset explícito; `worker/admin/inputs.ts`/`toUtcMilliseconds` continuam validando tipos, limites e intervalo.
4. Validação server-side garante expiração futura na emissão; edição observa regras atuais do convite e evento. **Não** converter expiração de convite em `rsvp_deadline_at`. `expires_at` é distinto de prazo RSVP; convite válido após encerramento RSVP segue com leitura de evento/hospedagem/presentes.
5. No fluxo **Rotacionar link e código**, hoje existe campo textual `Nova expiração para rotacionar (ISO)` para convite expirado. Integrá-lo ao novo seletor data/hora/fuso ou fornecer diálogo consistente com o date-picker, sem deixar exceção técnica confusa. Sem expiração explícita, nunca reativar convite já expirado acidentalmente.
6. Testes de ida/volta e limites: `America/Sao_Paulo`, `UTC`, fusos com DST (`America/New_York`, `Europe/Lisbon`), eventos distintos, navegador em timezone diferente do evento, datas inválidas, 29/02 e horário 23:59. Conferir instante exato persistido no D1 e exibido no formulário, inclusive após salvar/reload.
7. O painel **não** altera a data/hora/local reais do casamento neste handoff; DEC-010 permanece pendente.

## Entrega D — auditoria lazy e escalável

1. O painel deve inicialmente renderizar opção **Auditoria** fechada (aba, disclosure ou seção ativável de navegação). `Audit` e seu `useQuery('/audit...')` **só podem montar/rodar após ação explícita**. A navegação por link/fragmento `#auditoria` deve ser acessível e, se abrir a seção, contar como a ação de usuário; não buscar dados por default durante a montagem da página.
2. Paginar `/audit?limit=...&offset=...`, filtrar por grupo e campos úteis permitidos pelo backend, apresentar linhas/tabela compacta com data, ação, status e alvo. Não expor tokens, códigos curtos, hashes, dados íntimos ou conteúdo das mensagens nos logs.
3. Ao fechar auditoria, interromper/ignorar consultas obsoletas; ao reabrir pode recarregar a página atual (limitada). Alteração relevante pode atualizar auditoria apenas se a aba estiver aberta.
4. Se a paginação atual por OFFSET atingir >10 mil registros, projetar cursor-based pagination para grandes volumes como otimização futura; implementar agora quando necessário para cumprir CA-079 sem limitar silenciosamente visibilidade do histórico, mas sem violar retenção e controles de acesso existentes.
5. Preservar a auditoria de mutações (incluindo ações administrativas de convidados e convites) e os filtros existentes; garantir que a auditoria de grupo aberto não vaze RSVP de outros eventos sem autorização.

## Entrega E — testes de integração, demo e documentação

1. Atualizar `scripts/demo/fixtures.ts` para vários grupos com estados variados, inclusive convites ativos/revogados/expirados, 0/1/2 vagas, registros adicionais legados, duas identidades admin fictícias e eventos com fusos de teste (sem dados reais). Idempotência do `demo:setup` deve **preservar ajustes manuais**, e `demo:reset -- --confirm` permanece destrutivo apenas para fixtures locais, com confirmação.
2. Atualizar `scripts/demo/smoke.ts` para navegar lista expansível, conferir participantes carregados sob demanda, abrir modal, editar grupo/limite e cancelar, testar date-picker, verificar auditoria fechada e sem tráfego `/audit` até abertura, reabrir, persistir alterações no reinício. Preservar testes de Pix fictício, IA fake, galeria, CMS e RSVP progressivo.
3. Testes Playwright API/UI para CA-077, CA-078 e CA-079: centenas de grupos sintéticos (fixture isolada), paginação/filtros, expansão e colapso, edição modal foco/Escape, estados de erro e concorrência, expiração UTC precisa, horário DST ambíguo/inexistente, ausência de fetch audit inicial, consultas paginadas sob demanda, segurança Access e ausência de segredos em listagens.
4. Regressão integral HANDOFFs 001–011; responsabilidades existentes do admin de presentes, galeria, moderação e CMS não podem ser afetadas. Cobrir Chrome/Chromium, Firefox, WebKit, Edge (quando disponível), Android/iOS emulado, widths 320/375/390/768/1280 e orientação portrait/landscape. Testar teclado, toque, foco retornando ao expansor e modal, anúncio de erro e sem overflow.
5. Atualizar `docs/homologacao-local.md`, `docs/homologacao-checklist.md`, README se necessário; criar `docs/admin-convites-ux.md` com fluxo, estratégias de lazy loading e paginação, fusos/DST, acessibilidade, segurança, rollback e limitações de modo local.
6. Comandos de validação (resultados **reais**): `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run build:admin`, `npm run test`, `npm run test:admin`, `npm run demo:smoke`, `git diff --check`. Testar D1 emulado, persistência após reinício, setup/reset e aplicação incremental de migrations caso novas existam. **Não** confundir 103 públicos + 40 admin + 11 smoke do HANDOFF-011 com resultados desta nova implementação.
7. Manter execução em loopback. Não testar MFA Google ou Cloudflare Access real; as identidades administrativas em demo são fake. Isso não autoriza concluir que a configuração de produção está segura.

## Fora de escopo

- **HANDOFF-013** tratará Pix fixo **por presente**: não alterar agora modelo Pix global legado ou fluxo bancário; ele continua restrito por convite.
- Não redesenhar public pages, Meu Convite, galeria ou mensagens; preservar o novo triestado, cadastro progressivo e autenticação curta do HANDOFF-010/011.
- Não alterar cadastro de evento, local ou data do casamento pendente da DEC-010.
- Não implementar infraestrutura de produção, Access/Turnstile real, DNS, workers.dev remoto, CI/CD de deploy nem serviços externos.

## Relatório obrigatório do Codex

Registrar SHA SDD, arquivos alterados, decisões de UI e acessibilidade, endpoints utilizados e migrations (ou justificativa de inexistência), algoritmo de conversão de data/fuso e tratamento DST, provas de ausência de leitura prematura de auditoria e participantes, testes exatos e resultados, comandos/URLs locais realmente observados, regressões e pendências. **Entregar somente em `feature-admin-invitations-ux`**, sem PR, merge, deploy ou Cloudflare remota.
