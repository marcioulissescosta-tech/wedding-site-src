# HANDOFF-005 — Catálogo de presentes simbólicos, Pix e declarações identificadas

**Status:** pronto para execução pelo Codex  
**Repositório:** `marcioulissescosta-tech/wedding-site-src`  
**Branch obrigatória:** `feature-gifts-pix` (a partir da `main` após HANDOFF-004)  
**SDD oficial:** `marcioulissescosta-tech/wedding-site-sdd`, `main`  
**Ambiente:** somente desenvolvimento local, D1/R2 emulados e fixtures fictícias. **Sem deploy, provisionamento remoto ou PR/merge automático.**

## Objetivo e limites do escopo

Substituir o placeholder `/presentes` por catálogo real de presentes **simbólicos e não exclusivos**, com administração completa de catálogo/imagens, Pix por configuração administrativa protegida e registro de contribuições **identificadas** — com ou sem convite. Reutilizar a separação entre Workers público e administrativo, validação Access do HANDOFF-004, modelo D1 e sessão de RSVP do HANDOFF-003.

**Não implementar agora:** mensagem de votos, mural/moderação, sugestão IA, integração bancária/conciliação ou galeria geral do casamento. Reservar pontos de extensão no domínio, sem criar endpoints falsamente funcionais. Essas funcionalidades aprovadas na SPEC-003 serão desenvolvidas em handoffs posteriores; **não retirá-las do MVP**.

**Rastreabilidade:** SPEC-003; RF-011, RF-016, RF-017; DEC-004, DEC-005, DEC-007, DEC-008, DEC-009, DEC-011, DEC-013 e DEC-015; CA-007, CA-022 a CA-026, CA-029, CA-055/056 (parte local), CA-062, CA-064 (somente presentes/Pix) e CA-065; RNF-002, 003, 004, 005, 006, 007, 008, 010 e 011. RF-018/019 e CA-027/028/030–037 ficam pendentes de seus próprios handoffs.

## Fontes a consultar antes do código

1. `AGENTS.md`, `docs/handoffs/003-convites-rsvp.md`, `docs/handoffs/004-admin-seguranca.md`, `docs/admin-access.md`, `migrations/0001_rsvp.sql`, `migrations/0002_admin.sql`, `worker/public/rsvp/*`, `worker/admin/*`, `shared/rsvp.ts`, `src/PublicPages.tsx`, `admin/src/AdminApp.tsx`, configurações Vite/Wrangler, testes e README.
2. No `wedding-site-sdd/main`: `docs/specs/SPEC-003-presentes-pix.md`, `docs/specs/SPEC-004-painel-admin.md`, `docs/01-requisitos.md`, `docs/02-modelo-dominio.md`, `docs/03-criterios-aceitacao.md`, `docs/04-decisoes-abertas.md`, `docs/security/modelo-ameacas.md`, `docs/architecture/ambientes-e-topologia.md`, `docs/planning/definition-of-done.md`.
3. Informar SHA exato do SDD consultado. Não alterar SDD nem preencher informações reais não definidas.

## Entrega A — Persistência, contratos e migração incremental

- Criar `migrations/0003_gifts.sql`, **sem reescrever** `0001` ou `0002`: tabelas adequadas a `Gift`, `GiftContribution`, configuração Pix do evento, `MediaAsset` para imagens de presentes e auditoria administrativa. Índices/FKs/CHECK, versionamento otimista, timestamps UTC, `published`, `sort_order`, `deleted_at` e rastreabilidade. O modelo de contribuição deve reservar extensão para `GiftMessage` futura sem atribuir mensagens inexistentes.
- Presente publicado e não excluído aparece no catálogo; despublicado/excluído não pode ser declarado. Presente nunca possui estoque, saldo disponível nem bloqueio por seleção. Contribuições anteriores ficam preservadas quando o presente é despublicado ou excluído logicamente.
- O valor sugerido deve ter representação monetária precisa em centavos (inteiro, BRL), sem floats armazenados. Não interpretar esse valor como valor transferido ou necessariamente recebido. Definir e documentar comportamento do valor sugerido versus valor da transferência; **não inventar regra de valor livre ainda não aprovada**.
- O evento e a configuração Pix têm ciclo de vida compatível com `shutdown_at` e `purge_deadline_at`, sem presumir evento/data real (DEC-010). Fixtures exclusivamente fictícias e idempotência de migrations locais. Scripts `seed`/`reset` exclusivos da massa fictícia, não apagar dados reais.
- A chave Pix real **jamais** pode entrar no repositório, fixture, log ou relatório de testes. Separar configuração de dados públicos aprovados dos segredos administrativos; documentar o caráter de dado financeiro de configuração. Dados de recebedor devem ter fonte exclusivamente administrativa.

## Entrega B — Catálogo público e declarações

- APIs públicas sob namespace claro (`/api/gifts/*`) com SQL parametrizado, validação estrita, status HTTP corretos, `Cache-Control` apropriado, limites de payload, anti-enumeração e proteção contra abuso. Manter API RSVP e `/api/health` intactas; nenhuma escrita administrativa no Worker público.
- `GET` lista/detalha somente presentes publicados, não excluídos e disponíveis no evento em operação, ordenados conforme configuração; não expor configuração interna, dados de remetentes, mensagens ou histórico. Imagens públicas de presentes só são entregues se associadas a presente efetivamente publicado.
- `POST` declara uma contribuição para um presente publicado **sem reservá-lo** e sem exigir conta de usuário. Exigir remetente identificado:
  - **Com sessão de convite válida:** permitir escolher somente `Guest` ativo do próprio convite (REGISTERED ou ADDITIONAL), revalidando **servidor** a sessão e o vínculo `invitation_id/guest_id`; não aceitar IDs arbitrários ou nomes manipulados como identidade vinculada. A sessão de RSVP não necessita prazo RSVP aberto para leitura/identificação; revogação ou expiração invalidam o vínculo.
  - **Sem convite:** permitir nome livre validado e persistir `invitation_id`/`guest_id` como `NULL`, sem devolver dados privados de RSVP; não permitir alegar identidade validada de outro grupo.
  - Se o usuário fornecer indicação de convite inválido/expirado, **não converter silenciosamente** o envio em contribuição associada ao grupo; oferecer recuperação explícita ou identificação por nome livre, sem exposição dos participantes.
- A declaração representa intenção/afirmação feita pelo remetente, **nunca prova bancária**. Não criar campo público `PAID`, não exibir confirmação automática de recebimento Pix, não prometer conciliação. Evitar tratar um clique em copiar Pix como declaração de pagamento. Documentar prevenção de duplicidade/idempotência de retries (por exemplo, chave de idempotência por operação) sem impedir múltiplas contribuições legítimas ao mesmo presente.
- APIs de contribuição e leitura de participantes exigem defesa antiabuso robusta, rate limiting e, quando aplicável, Turnstile **validado no backend**. Como não haverá serviço de borda real no teste local, prover testes e contrato injetável de proteção; configuração de produção deve falhar de forma fechada se o controle exigido estiver ausente. **Não alegar que limite em memória no Worker distribuído é proteção de produção**. Se houver dependência técnica que impeça garantir isso localmente, documentar como bloqueio de ativação da escrita pública.
- Dados identificáveis, tokens e nomes de remetentes não vão a logs/analytics; erros genéricos, não permitir XSS/injection. Evitar dados pessoais em respostas públicas e cache. Observabilidade minimizada.

## Entrega C — Administração de presentes e mídia R2 local

- Acrescentar seção funcional ao painel `admin` existente e API autenticada pelo **mesmo** fluxo `authorize()` do Cloudflare Access; não introduzir endpoints administrativos no Worker público nem bypass local.
- CRUD: criar, editar título/descrição/valor sugerido/ordem, publicar/despublicar e exclusão lógica com confirmação. Publicação deve ser **explícita**, inclusive após upload. Respeitar versão/concorrência, autorizações e auditoria de ator/ação/alvo/instante/resultado.
- Imagens dos presentes: usar R2 **local/emulado** e metadados no D1 com objeto inicialmente privado; administração permite upload, substituição e remoção, impondo autorização server-side, tipo real/assinatura do arquivo, tamanho e dimensões limites adequados, normalização ou conversão segura quando pertinente, alt text obrigatório para mídia informativa e limpeza de objetos órfãos. Definir e testar estratégia segura de consistência D1/R2 em caso de falha parcial.
- Publicar imagem por endpoint do **Worker público com verificação de publicação e estado do presente**, sem domínio R2 público ou `r2.dev`. Em despublicação/exclusão/substituição, bloquear acesso posterior mesmo por URL antiga; evitar cache que ultrapasse autorização. Não vazar imagens prévias privadas.
- Aplicar bindings de R2 em configurações localmente reproduzíveis dos dois Workers, **sem criar bucket remoto nem apontar para produção**. Manter Vite/Wrangler/scripts e builds independentes.
- Admin lista contribuições e filtros/paginação, com remetente, tipo de identificação, data, presente e status de declaração **não bancário**; informações identificáveis não devem estar em endpoints públicos. Auditoria abrangendo CRUD, imagens e configurações Pix.

## Entrega D — Configuração e apresentação de Pix

- Armazenar chave Pix aleatória e identificação do recebedor **apenas por configuração administrativa protegida**; **nunca** fixar chave verdadeira no frontend, fonte ou fixtures. Validar formato da chave aleatória (UUID) e os dados mínimos de recebedor/identificação exigidos pelo padrão Pix; separar apresentação pública somente de informações aprovadas. Não afirmar que uma chave fictícia é pagável.
- Alterar dados Pix deve exigir **confirmação reforçada** na interface e no backend, autenticação Access válida, auditoria detalhada sem registrar a chave inteira em logs/histórico, versionamento e prevenção de CSRF. Definir claramente o que é reforço da confirmação no contexto de Access; não substituir MFA do Google por uma simples confirmação visual nem alegar reautenticação inexistente. Se reautenticação real adicional for necessária e não puder ser provada localmente, manter a ativação em produção condicionada a isso.
- **Quando não configurado e publicado**, a UI exibe “Instruções de Pix em preparação”, sem chave, recebedor ou QR fictícios no site público.
- Quando configuração de teste local aprovada estiver disponível, apresentar chave/recebedor, texto Pix Copia e Cola e QR Code coerentes entre si, com biblioteca/geração BR Code/EMV Pix correta e testes de CRC/formato; orientar conferir o recebedor no app bancário. Não iniciar pagamentos, consultar banco, provar depósito ou emitir comprovante.
- Ação copiar oferece feedback de sucesso/falha e alternativa de seleção manual, funcionando no smartphone sem precisar escanear QR na mesma tela. Não envolver serviços QR externos que recebam a chave ou token.
- Distinguir **declaração de presente** de **orientação de pagamento**: declarar presente não altera status de transferência. O campo de mensagem de votos permanece “Em preparação” até seu handoff.

## Entrega E — UX funcional e regressão

- Substituir placeholder `/presentes` por catálogo com cards, detalhes, valor sugerido, estado vazio e escolha repetida do mesmo presente. Formulário de remetente com ou sem sessão de convite, sem obrigar RSVP, mensagens de validação e erros claros.
- O fluxo com convite ativo não deve expor dados de outros grupos. Reaproveitar `src/rsvp/client.ts` com cuidado: sessão context/cookie é vinculada à aba e exige revalidação; não vazar credenciais para analytics, terceiros ou bundles admin.
- Painel admin com formulários operáveis por toque/teclado, visualização de imagens, gestão dos presentes e consulta de declarações; preservação da identidade visual provisória e sem redesenho completo.
- Acessibilidade e responsividade em 320/375/390/768/1280 px e orientação horizontal/vertical; Chromium, Firefox e WebKit, Android/iOS emulados; Edge quando disponível. Registrar testes físicos como pendência se não realizados.
- Testar CA-007, CA-022/023/024/025/026/029, fração pertinente de CA-062/064/065 e controles de privacidade; testes negativos incluindo:
  1. edição anônima de catálogo/Pix/imagens recusada;
  2. presente oculto/removido não listado nem selecionável, inclusive acesso à imagem antiga;
  3. duas contribuições independentes para mesmo presente sem exclusividade;
  4. consentimento/vínculo de convidado não inferido sem sessão; guest ID de outro convite rejeitado;
  5. double submit/retry idempotente, erros de D1/R2 seguros e nenhum estado `PAID`;
  6. CSV/consulta admin sem vazar credenciais ou dados para o frontend público;
  7. Pix inválido não publicado; BR Code/QR coerente; cópia com fallback;
  8. regression: 72 testes relatados do HANDOFF-004 + scripts build/typecheck/lint e migrations.
- Executar `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run build:admin`, `npm run test` e suíte admin, scripts de migração/seed/reset e `git diff --check`. Relatar resultados reais; não inventar contagens.

## Limites de entrega e critérios para aceite

- Não fazer `wrangler deploy`, `wrangler d1 create`, criação de R2 remoto, mutação de DNS, Access real ou outras alterações Cloudflare. Não vincular IDs de produção, não usar `--remote`.
- Não adicionar credenciais de convidados, e-mails reais dos noivos, imagens pessoais ou chave Pix real. Utilizar fixtures totalmente sintéticas e, para Pix, dados reconhecidamente de teste não operacional.
- Não editar `wedding-site-sdd`, `main`, criar PR ou fazer merge sem aprovação explícita.
- Não implementar RF-018/RF-019, o mural e a IA neste handoff. No relatório, mostrar claramente quais critérios estão completos e quais dependem de mensagens/IA e hardening de produção.
- Preservar os Workers separados e os gates de autenticação já aprovados. Se controles de abuso, isolamento D1/R2 ou correção de QR/CRC não puderem ser garantidos, entregar com bloqueio explícito **sem declarar produção pronta**.
- Entregar ao final: SHA do SDD; decisões técnicas; arquivos; migrations; comandos para testes locais; critérios cobertos; evidência dos testes; pendências de privacidade/retirada de consentimento, antispam/Turnstile/rate limiting, segurança Pix e etapas de publicação. O merge da feature em `main` futuramente **não autoriza deploy**.
