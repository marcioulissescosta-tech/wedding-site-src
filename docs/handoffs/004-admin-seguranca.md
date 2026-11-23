# HANDOFF-004 — Worker administrativo, autenticação Access e gestão de convites/RSVP

**Status:** PRONTO PARA EXECUÇÃO PELO CODEX  
**Repositório:** `marcioulissescosta-tech/wedding-site-src`  
**Branch exclusiva:** `feature-admin` (criada a partir de `main` após HANDOFF-003)  
**SDD oficial:** `marcioulissescosta-tech/wedding-site-sdd` — branch `main`  
**Ambiente:** desenvolvimento/testes locais, D1 emulado, dados fictícios. **Sem deploy.**

## Contexto e objetivo

O HANDOFF-003 entregou D1 local, convites/RSVP do convidado, sessões e histórico. Implementar agora uma **aplicação administrativa separada**, protegida por validação real de JWT Cloudflare Access do lado do servidor, e os fluxos administrativos de **convites, participantes, cotas, respostas e exportação**, prontos para validação local. O design é provisório; focar em funcionalidade, segurança e usabilidade.

Escopo rastreável: SPEC-004 e SPEC-002; RF-009, RF-010, RNF-002, RNF-003, RNF-004, RNF-006, RNF-010, RNF-011; DEC-001, DEC-002, DEC-003, DEC-007, DEC-009, DEC-011, DEC-012; CA-006, CA-018, CA-019, CA-020, CA-038 a CA-042 (partes locais), CA-055/056, CA-062, CA-065, CA-066. Não declarar CA-041 de MFA real/Access em produção concluído por testes simulados.

## Pré-requisitos obrigatórios

1. Ler `AGENTS.md`, README e a implementação da `main`, incluindo `worker/public/rsvp/*`, migration `0001_rsvp.sql`, contratos `shared/rsvp.ts`, fixtures e testes existentes.
2. Consultar `wedding-site-sdd/main`, lendo integralmente `docs/specs/SPEC-004-painel-admin.md`, `docs/specs/SPEC-002-convites-rsvp.md`, `docs/01-requisitos.md`, `docs/02-modelo-dominio.md`, `docs/03-criterios-aceitacao.md`, `docs/04-decisoes-abertas.md`, `docs/security/modelo-ameacas.md`, `docs/architecture/ambientes-e-topologia.md` e `docs/planning/definition-of-done.md`.
3. Registrar SHA de `wedding-site-sdd/main` usado, mapear IDs dos requisitos/cenários nos testes e relatar eventuais divergências. Se SDD inacessível, não inventar regras e relatar bloqueio.

## Entrega A — Arquitetura do Worker administrativo (isolado)

- Criar aplicação React administrativa e um **Worker administrativo separado** do Worker público, com entrypoint, configuração Wrangler, Static Assets e scripts próprios (`dev:admin`, `build:admin`, `test:admin`, conforme arquitetura escolhida). Preservar funcionamento dos scripts atuais do site público e seus testes.
- Separar efetivamente bundles, assets, rotas, bindings e APIs. Não adicionar endpoints `/admin`, `/api/admin` ou operações privilegiadas ao Worker público. Não permitir que uma SPA fallback sirva rotas de API desconhecidas.
- Preparar implantação futura no hostname `admin.luziaemarcio.com.br` **sem configurar DNS, domínio ou qualquer recurso remoto** agora.
- Em produção futura, aplicar Access em **todo hostname**, não só na página React. Worker administrativo deve negar acesso mesmo se for invocado por `workers.dev`, previews ou hostname alternativo: validar JWT em toda resposta sensível (HTML e API); adicionalmente planejar desabilitar rotas públicas alternativas e checagem do host esperado em produção.
- Configuração local/admin e produção distinta, com fail-closed: se JWKS/issuer/audience/allowlist/configuração exigida faltarem, o Worker **não libera acesso**. Não criar bypass de `NODE_ENV=development`, `localhost` ou `X-Admin-User` no código de produção.

## Entrega B — Autenticação e autorização server-side

- Verificar JWT Cloudflare Access enviado no cabeçalho esperado, validando assinatura por JWKS publicado do tenant Access, algoritmo permitido, issuer exato, audience exata, validade temporal (`exp`, `nbf` quando presente), e identidade/e-mail verificados; não aceitar `alg=none`, JWT adulterado, issuer/audience trocados nem cabeçalhos de identidade não verificados.
- Usar biblioteca de JOSE bem mantida e compatível com runtime Workers; configurar issuer/JWKS/audience/allowlist por bindings/vars protegidas **sem e-mails reais, segredo ou token no Git**. Allowlist de **duas identidades administrativas**; comparação normalizada com critérios seguros, sem conceder acesso a qualquer conta do domínio.
- Autenticação e autorização **em toda requisição** ao Worker administrativo antes de servir HTML/JS/assets, endpoints, exportações e prévias. O cliente React não decide autorização; não confiar somente no Access de borda. Aplicar cache privado/no-store e não registrar JWT, e-mail completo se desnecessário, credenciais ou dados de convidados em logs.
- Para desenvolvimento/testes locais, prover **emissor de JWT assinado com chave de teste efêmera e JWKS local**, apenas em harness de teste/processo auxiliar não incluído no bundle de produção; os testes devem efetivamente atravessar a verificação criptográfica do Worker. Sem senha local e sem mock "autorizado" universal. Não embutir chaves de teste ou credenciais permanentes no código.
- Documentar claramente o que é validável localmente e o que **depende da configuração real no Cloudflare Access/Google/MFA**. A verificação de MFA real e revogação de sessão Access só poderá ser marcada como concluída após teste autorizado em produção.

## Entrega C — Gestão de convites e RSVPs sobre D1 local

- Implementar serviços/repositórios administrativos próprios (ou camada de domínio compartilhada segura) e API de administração protegida **após** a verificação da identidade. Utilizar D1 local já migrado, adicionando migration incremental versionada se necessário; não modificar `0001_rsvp.sql` já integrada, salvo correção excepcional e devidamente justificada.
- Listar convites e grupos, suas cotas, estado, expiração e contagens; visualizar respostas individuais e estatísticas. Implementar filtros, paginação e limites de tamanho para consultas/exportação.
- Criar convite e participantes `REGISTERED` com validação estrita de nome/cotas, identificadores seguros e tokens gerados por CSPRNG. Persistir **apenas hash do token**. Mostrar o link completo ao administrador **uma única vez**, logo após emitir ou rotacionar; não permitir recuperar o token bruto de banco, auditoria ou exportação posterior. Preferir URL `/convite#<token>`; não usar o caminho legado com token na URL. O domínio base dos links será configuração segura/validada e não inventada.
- Editar nome de grupo, cotas dentro das invariantes, participantes nominais e prazos/expiração conforme decisões aprovadas; rejeitar operações que excedam `max_attendees` ou `max_additional_guests`. Expirar/revogar/rotacionar token deve interromper leitura e escrita de sessões antigas **imediatamente**. Garantir que eventuais operações de mudança de convite preservem integridade e histórico.
- Administração pode corrigir RSVPs e acompanhantes **mesmo após prazo RSVP**, respeitando os limites e registrando ator/ação/alvo/instante/resultado; não introduzir atalho de convidado para editar participantes nominais. Reutilizar a proteção de cotas no D1, e validar operações concorrentes como no HANDOFF-003.
- Permitir gerenciamento dos prazos RSVP e expiração com formato ISO/offset ou fuso explícito; não inventar data real do casamento (DEC-010). Se não houver definição de evento real, usar somente fixtures locais e interface com estado de configuração pendente.
- Trilha de auditoria administrativa persistida (migration nova), com identidade autorizada minimizada, ação, alvo, horário, resultado. Nunca armazenar token bruto. Auditoria das mudanças pós-prazo deve ser inspecionável por administrador e indisponível no Worker público. Separar dados sensíveis e aplicar limites de retenção.
- Exportar CSV de RSVPs autenticado, em UTF-8 com acentos preservados, proteção contra **injeção de fórmulas no Excel/planilhas**, escaping de delimitadores e de linhas; cabeçalhos de download e `no-store`. Exportação gera evento de auditoria e nunca contém tokens ou hashes de credenciais.

## Entrega D — Interface do painel (funcionalidade primeiro)

- Criar shell administrativo com navegação clara, indicação da sessão administrativa e logout via mecanismo Cloudflare Access (documentado, sem simular invalidação do IdP).
- Telas mínimas: resumo/indicadores, convites/grupos, criar/editar/rotacionar/revogar, participantes e RSVP, exportar respostas, auditoria. Páginas futuras para presentes, galeria, conteúdo e mensagens podem aparecer como **Em preparação**, sem operações fictícias.
- Formulários e tabelas responsivos (320 px até desktop), teclado/toque/leitor de tela, feedback e confirmação de ações críticas (revogar/rotacionar/exportar). Sem depender de drag-and-drop ou hover.
- Não exibir token bruto novamente após sair do diálogo de criação/rotação, não armazená-lo em localStorage/sessionStorage, URLs, analytics ou logs.
- O estilo pode reutilizar classes visuais genéricas existentes, mas não redesenhar a identidade visual do site público.

## Testes e critérios de aceite

1. `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test` e novos scripts admin passam. Documentar comandos e resultados exatos.
2. Tests negativos JWT: sem token, assinatura inválida, chave ausente, `alg` inesperado, issuer/audience divergentes, expirado, não-válido-ainda, e-mail fora da allowlist, cabeçalho falso; rejeição **antes** de qualquer leitura de dados sensíveis.
3. Proteção de HTML, assets, API e CSV no Worker admin; acesso direto por host alternativo/preview sem credencial rejeitado. Garantir que Worker público não expõe API/arquivos de administração.
4. Testes integrados D1 local para criação/revogação/rotação de convites, participantes `REGISTERED`, limites, administração pós-prazo, auditoria e CSV. Tokens brutos nunca persistidos nem exportados; sessão anterior deixa de funcionar ao revogar/rotacionar.
5. Testes Playwright do painel para teclado/toque, navegação, formulários, erros e responsividade em 320/375/390/768/1280, Chromium/Firefox/WebKit e perfis móveis emulados. Testes com aparelhos físicos seguem pendentes.
6. Reexecutar toda suíte de regressão de HANDOFF-001 a HANDOFF-003, inclusive concorrência RSVP e `/api/health`.
7. Não executar nem simular como realizado o setup real Google/Access/MFA. Deixar um runbook para provisionamento e verificação futura, inclusive bloqueio de rotas `workers.dev`, configuração de MFA/allowlist e testes seguros.
8. Nenhum commit em `main`, PR/merge sem aprovação, deploy, alteração de Cloudflare ou acesso de escrita ao D1 de produção.

## Segurança e limites adicionais

- **Sem backend "admin" público** e sem modo de depuração que permita furar a validação JWT; testes locais usam identidades sintéticas e chaves efêmeras.
- Validação estrita server-side de todos os payloads; SQL parametrizado e autorização em cada endpoint. Defesa CSRF para mutações administrativas quando aplicável, sem depender apenas de SameSite. `Cache-Control: no-store` em rotas/admin sensíveis.
- Não usar dados reais, e-mails dos noivos, contas Google reais, tokens de produção ou identificadores Cloudflare de produção em commits/fixtures.
- Acesso admin em produção **não pode ser considerado seguro só por termos testes locais**: configuração real de Access e validação MFA devem ser testadas antes de publicar.
- Requisitos de presentes/Pix, moderação, galeria R2 e conteúdo dinâmico **não são implementados agora**; seus CRUDs protegidos entram em futuros handoffs sobre esta fundação.
- Não criar ambiente staging remoto; produção é o único ambiente remoto previsto (DEC-009). Sem deploy nem alteração de domínio neste handoff.
- No relatório final: SHA do SDD, arquivos alterados, escolhas arquiteturais, resultados verificáveis dos testes, IDs de CA/RF cobertos, pendências de segurança/provisionamento real e instruções reproduzíveis de ambiente local.

## Gate de revisão

Entregar **código e relatório para revisão humana** na branch `feature-admin`, sem PR/merge automáticos. Caso a validação JWT, isolamento do Worker, atomicidade das cotas ou auditoria não sejam garantidos, declarar o bloqueio e não anunciar conclusão total. O merge futuro em `main` representa base de código aprovada, **não autorização para deploy**.
