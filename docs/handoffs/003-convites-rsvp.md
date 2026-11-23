# HANDOFF-003 — Convites por grupo, RSVP híbrido e D1 local

**Status:** PRONTO PARA EXECUÇÃO PELO CODEX  
**Repositório:** `marcioulissescosta-tech/wedding-site-src`  
**Branch obrigatória:** `feature-rsvp` (criada a partir da `main` após merge do HANDOFF-002)  
**Especificação oficial:** `marcioulissescosta-tech/wedding-site-sdd`, branch `main`  
**Escopo:** implementação da funcionalidade de convites e RSVP com **persistência D1 local/emulada**, API pública segura e UI responsiva; **sem deploy e sem recursos remotos**.

## Objetivo e rastreabilidade

Implementar o núcleo funcional de RSVP de famílias/grupos com participantes nominais `REGISTERED` e acompanhantes autorizados `ADDITIONAL`, conforme decisões já aprovadas.

Referenciar obrigatoriamente RF-005, RF-006, RF-007, RF-008, RF-010 (somente modelo/serviços internos, sem painel), RNF-002, RNF-003, RNF-004, RNF-006, RNF-010, RNF-011; DEC-001, DEC-002, DEC-003, DEC-009, DEC-011 e DEC-012. Cobrir CA-001 a CA-005, CA-010 a CA-021, CA-062 e CA-063 conforme aplicável. Manter CA-006 (acesso administrativo) como dependente do handoff do Worker admin.

## Antes de implementar

1. Ler `AGENTS.md` e o código existente da `main`, incluindo o roteamento de `worker/public/index.ts`, `shared/publicRoutes.ts`, `src/App.tsx`, `src/PublicPages.tsx` e os testes Playwright.
2. Consultar **diretamente** `wedding-site-sdd/main`: `docs/01-requisitos.md`, `docs/02-modelo-dominio.md`, `docs/specs/SPEC-002-convites-rsvp.md`, `docs/03-criterios-aceitacao.md`, `docs/04-decisoes-abertas.md`, `docs/architecture/ambientes-e-topologia.md`, `docs/security/modelo-ameacas.md` e `docs/planning/definition-of-done.md`.
3. Registrar o commit exato do SDD consultado e manter rastreabilidade de requisitos/cenários. Se acesso ao SDD falhar, relatar bloqueio em vez de inventar regras.

## Entrega 1 — Modelo D1 e migrations versionadas

- Adicionar binding **D1 local/emulado** no projeto Vite/Wrangler, sem criar banco de dados remoto e sem executar comandos `--remote`. Não vincular ID real de D1 nem adicionar IDs inventados de produção como se existentes.
- Criar migrations SQL versionadas para `Event` (prazo RSVP com fuso/instante explícitos; campos de encerramento/retenção relevantes), `Invitation` (grupo, hash do token, estado, expiração, `max_attendees`, `max_additional_guests`), `Guest` (`REGISTERED`/`ADDITIONAL`, RSVP PENDING/CONFIRMED/DECLINED), `RSVPHistory` e campos mínimos de auditoria necessários.
- Usar FKs e restrições `CHECK`/índices/uniqueness aplicáveis; excluir registros removidos logicamente da contagem de vagas adicionais, preservando auditoria limitada. Definir política de timestamps UTC e conversão do fuso do evento. Esquema e migrations devem funcionar repetidamente em banco local limpo.
- Fornecer fixtures **100% fictícias** que criem ao menos: convite com dois registrados e uma vaga adicional, convite com prazo expirado mas token válido, convite revogado, convite expirado e grupos independentes. Evitar nomes, links ou dados reais de convidados.
- Fixture deve gerar token de teste de forma segura, mostrada apenas em terminal local quando explicitamente executada; nunca persistir token bruto no banco ou versioná-lo no repositório. Documentar como resetar o banco local e carregar a massa fictícia.

## Entrega 2 — Domínio e backend seguro

- Gerar tokens via CSPRNG com alta entropia, persistir **somente hash**; validar token, status do convite, expiração e vínculo ao evento em toda leitura/escrita. Autorização deve vir do token verificado, **nunca** de `invitation_id` arbitrário recebido do navegador.
- Projetar rotas públicas coerentes sob `/api/invitations/...` (nomes exatos podem ser propostos e documentados), mantendo `GET /api/health` e 404/405 existentes. Validar métodos, payloads, formatos, tamanho de nomes, status e erros de forma estrita.
- A leitura de convite válido deve devolver **somente** os integrantes do seu grupo, respostas e cotas, sem hash/token, logs de auditoria, outros grupos ou dados administrativos. Para token inválido, revogado, expirado ou inexistente, resposta genérica que não revela a causa.
- RSVP individual: usuário do convite pode responder PENDING/CONFIRMED/DECLINED aos seus participantes; não renomear, excluir, criar ou transferir `REGISTERED`. Um `REGISTERED` recusado **não** libera vaga adicional.
- Para `ADDITIONAL`: permitir criar, corrigir nome, responder, remover e substituir **até o prazo**, respeitando quota de registros adicionais ativos (inclusive pendentes/recusados) e limite global de confirmados; nome obrigatório para confirmar. Reutilização de vaga adicional liberada por remoção deve produzir histórico auditável.
- Impedir cross-group access alterando IDs. Exigir validações de capacidade e alterações **atômicas e seguras sob concorrência real**, usando mecanismos compatíveis com Cloudflare D1; não confiar em contadores do frontend nem implementar `SELECT` + `UPDATE` vulneráveis a corrida. Se não for possível garantir atomicidade no D1 com a abordagem escolhida, **não declarar a entrega pronta**: documentar o risco e propor solução robusta para aprovação.
- O prazo RSVP usa o instante UTC correspondente à configuração de data/hora/fuso do evento. Antes do prazo, escritas autorizadas; no instante exato ou depois, **somente leitura** para convidados, com token ainda ativo/válido. Vencimento/revogação do token bloqueiam também leitura. Verificação sempre no backend, não no relógio do cliente.
- Alteração de RSVP, acompanhante e auditoria com dados minimizados; histórico nunca aparece na API pública. Na futura interface administrativa, apenas os dois admins autenticados poderão alterar RSVP após prazo, emitir/revogar convites ou modificar participantes nominais/cotas — **não expor agora endpoints admin sem Access/JWT/allowlist funcionando**.
- Minimizar riscos de enumeração, brute force, CSRF, XSS, replay e vazamento de tokens. Respostas sensíveis com `Cache-Control: no-store`, política restritiva de `Referrer-Policy`, não incluir tokens em logs, analytics, telemetria ou recursos externos. Projetar manejo cuidadoso de token na URL, inclusive ausência de vazamentos para navegação externa, histórico/fragmentos e relatórios de erro.
- Rate limiting/abuse protection deve ser arquitetado para a produção (sem fingir que limites locais em memória protegem Workers distribuídos). Documentar dependência de controles de borda/Turnstile aplicáveis antes do go-live.
- Preparar abstrações de domínio/repositório que permitam operações administrativas **futuras**, sem expor permissão ou backdoor em API pública.

## Entrega 3 — Experiência de RSVP mobile-first

- Substituir a página `/convite` de “Em preparação” por entrada/explicação segura; implementar página de convite com token em rota dinâmica `/convite/:token`, adaptando de forma explícita o allowlist de rotas SPA e a regra do Worker **sem transformar toda URL arbitrária em fallback HTML**.
- Consultar dados usando a API de convites, exibir nome do grupo, registrados com estados individuais, vagas adicionais autorizadas e capacidade restante.
- Controles por toque/teclado, foco visível, feedback após gravação, estados carregando/erro/somente leitura e validação acessível; sem overflow horizontal desde 320 px, inclusive 375/390, tablet e desktop.
- Interface deve bloquear visualmente edição de `REGISTERED`, permitir edição apenas de `ADDITIONAL` antes do prazo, e distinguir prazo RSVP de expiração/revogação. Todo bloqueio de segurança real reside no backend.
- Não persistir token em localStorage, cookies acessíveis amplamente, analytics ou logs; preferir manter contexto de sessão temporário sem envio de token para terceiros. Documentar qualquer comprometimento de UX/segurança.
- Preservar design visual provisório já aprovado como base; **não gastar esforço redesenhando paleta/tipografia/ilustrações** neste handoff.

## Entrega 4 — Testes automatizados

Cobrir com testes de backend + integração D1 local + Playwright:
1. Token válido vê somente seu grupo; tokens inválidos, expirados, revogados e sem token não leem dados privados.
2. Respostas individuais persistem e recarregam; estados PENDING/CONFIRMED/DECLINED.
3. Capacidade de confirmados e quota adicional, inclusive pendentes e recusados; nomes obrigatórios.
4. Vagas REGISTERED não transferíveis; substituição/correção/remoção de ADDITIONAL antes do prazo com histórico minimizado.
5. Concorrência real (duas requisições simultâneas) não ultrapassa limites nem produz inconsistência; testes devem falhar de forma útil quando não houver garantia.
6. Fronteira exata do prazo RSVP e conversão de fuso; somente leitura pós-prazo com token válido; token revogado/expirado nega leitura.
7. Tentativa de acessar/converter guest_id ou invitation_id de outro grupo é negada; endpoints administrativos inexistentes/inacessíveis no Worker público.
8. Rotas SPA dinâmicas válidas e `/api/*` desconhecidas continuam corretamente isoladas; health e páginas já aprovadas não regridem.
9. UI móvel por toque/teclado, estados de erro e leitura, sem overflow em 320–1280 px.
10. Cenários negativos, payload inválido, headers sensíveis, não exposição de token em responses/logs e recuperação de erro.

Executar `npm ci`, `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build` e migrations/fixtures locais. Identificar claramente testes que dependam de simulação/emulação e o que não pôde ser testado.

## Limites e gates

- **NÃO realizar deploy**, não criar D1 remoto, R2, Worker administrativo, Access, regras de DNS ou mudanças em `luziaemarcio.com.br`; não executar `wrangler deploy`, `wrangler d1 create` nem comandos com `--remote`.
- Não usar dados reais de convidados, tokens verdadeiros, Pix nem credenciais. Não mudar `wedding-site-sdd`.
- Sem endpoints administrativos desprotegidos, mesmo sob nomes `/internal` ou `/dev`. Ferramentas de seed/provisionamento ficam somente em scripts de desenvolvimento executados localmente, nunca na build de produção.
- Nenhuma alteração diretamente em `main`; não abrir PR, merge ou publicar sem autorização expressa.
- Tentar preferencialmente concluir as quatro entregas acima no mesmo branch. Se a garantia de concorrência ou outro requisito crítico não puder ser implementado com segurança, entregar progresso parcial, testes e um bloqueio detalhado, **sem declarar a feature pronta**.
- O aviso de privacidade completo e configuração real de data/local (DEC-010) são pendências; fixtures podem usar datas fictícias claramente marcadas.

## Definição de pronto para revisão

- Migrations e fixtures D1 local reproduzíveis; sem risco de gravar em produção.
- Backend de convite/RSVP isolado e seguro, com limites e concorrência testados.
- Interface responsiva integrada aos dados locais, sem fluxos falsamente completos.
- Regressão zero no site público existente e em `/api/health`.
- Testes e build reportados com resultados reais; documentação dos comandos e dos contratos da API.
- Relatório final do Codex com SHA SDD `main` consultado, decisões técnicas, arquivos modificados, critérios de aceite cobertos, riscos e limitações.
- **Nenhum deploy ou merge**. Revisão humana obrigatória antes de promover a `main`.

## Observação de dependências futuras

CRUD administrativo para criação/revogação de convites, alteração de participantes nominais e revisão pós-prazo requer **Cloudflare Access com Worker administrativo separado e JWT/allowlist**, que pertencem a outro handoff. Não confundir essa pendência com permissão para criar operações administrativas públicas.
