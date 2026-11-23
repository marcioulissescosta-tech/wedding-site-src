# HANDOFF-006 — Mensagens de votos, consentimento, moderação e Workers AI

**Status:** PRONTO PARA EXECUÇÃO PELO CODEX
**Repo:** `marcioulissescosta-tech/wedding-site-src`
**Branch:** `feature-messages-ai` (criada a partir de `main` após merge do HANDOFF-005)
**SDD:** `marcioulissescosta-tech/wedding-site-sdd`, branch `main` (registrar SHA consultado)
**Ambiente:** D1 local e Workers AI simulado; sem recursos remotos, deploy, PR ou merge.

## Objetivo, regras e limites

Implementar a parte restante da SPEC-003: votos opcionais associados à contribuição identificada do presente; sugestão editável com Cloudflare Workers AI e adapter desacoplado; consentimento explícito e revogável; visualização privada no painel; moderação; mural público filtrado exclusivamente por consentimento válido e aprovação.

Reutilizar os Workers separados, validação JWT Cloudflare Access, sessões de convite, D1, catálogo, idempotência de contribuições e proteção Turnstile/rate limit existentes, **sem regressões**. Priorizar funções/segurança e manter layout provisório.

**Rastreabilidade:** RF-018, RF-019; DEC-007, DEC-009, DEC-011, DEC-014, DEC-015, DEC-016, DEC-017; CA-027, CA-028, CA-030 a CA-037; CA-062 a CA-066 aplicáveis; RNF-002/003/004/006/008/010/011. CA-029 e RF-011/016/017 seguem protegidos contra regressões. Não incluir specs novas ou redesenho visual.

## Leitura obrigatória

1. `AGENTS.md`, `docs/handoffs/005-presentes-pix.md`, `docs/presentes-pix.md`, `migrations/0003_gifts.sql`, `shared/gifts.ts`, `worker/gifts/public.ts`, `worker/gifts/admin.ts`, `worker/gifts/abuse.ts`, `worker/gifts/storage.ts`, `worker/public/rsvp/api.ts`, `worker/admin/access.ts`, `worker/admin/index.ts`, `src/gifts/GiftsPanel.tsx`, `admin/src/GiftsAdmin.tsx`, configs Wrangler/Vite e suites existentes.
2. Ler no `wedding-site-sdd/main`: `docs/specs/SPEC-003-presentes-pix.md`, `docs/specs/SPEC-004-painel-admin.md`, `docs/01-requisitos.md`, `docs/02-modelo-dominio.md`, `docs/03-criterios-aceitacao.md`, `docs/04-decisoes-abertas.md`, `docs/security/modelo-ameacas.md`, `docs/architecture/ambientes-e-topologia.md` e `docs/planning/definition-of-done.md`.
3. Registrar SHA exato da versão do SDD. Não inventar política final para questões ainda abertas; implementar defaults privados e marcar o que depender de aprovação.

## Entrega 1 — D1: mensagens, consentimento e auditoria

- Adicionar migration incremental `0004_gift_messages.sql`, preservando `0001`, `0002` e `0003`.
- Criar `gift_messages` com ID próprio, FK para `gift_contributions`, corpo do texto limitado a 500 caracteres, `creation_mode` `MANUAL`/`AI_ASSISTED`, `publication_consent_at` opcional, `consent_revoked_at` opcional, `moderation_status` `PRIVATE`/`PENDING_REVIEW`/`APPROVED`/`REJECTED`/`UNPUBLISHED`, `moderated_by`, `moderated_at`, `published_at`, `created_at`, `updated_at`, `version` e timestamps UTC. Índices e CHECKs protegem invariantes e suportam filtro seguro de publicação.
- Uma contribuição identificada pode ter uma mensagem opcional. Definir comportamento idempotente para retries e evitar duas mensagens por replay da mesma contribuição; justificar se permitir mais de uma. Gravar a declaração e o texto/consentimento **na mesma transação** quando enviados juntos, sem criar contribuição duplicada nem mensagem órfã. Para envio de declaração já gravada no HANDOFF-005, oferecer caminho seguro compatível, preservando a semântica do UUID `operationId`.
- Consentimento inicial = **não concedido**; apenas escolha explícita positiva registra instante. Solicitar publicação não substitui aprovação dos noivos; nenhuma mensagem é automaticamente pública. Despublicação e revogação prevalecem sobre aprovação anterior.
- Moderar por meio de Worker admin: `APPROVED` só quando houver consentimento válido; `PENDING_REVIEW` somente quando remetente consentir. Ausência de consentimento = `PRIVATE`. Um `REJECTED` não reaparece por erro de concorrência/cache.
- Adicionar auditoria de ações críticas de moderação (aprovar, rejeitar, despublicar) e de revogação de consentimento, com ator verificado no admin, alvo, instante, resultado, sem token nem corpo da mensagem em logs. Retenção limitada por DEC-011.
- Evitar armazenar desnecessariamente prompts e respostas brutas da IA. Não expor mensagens privadas por JOINs administrativos, CSVs ou endpoints públicos legados.

## Entrega 2 — Envio público, consentimento e revogação

- Evoluir o formulário em `/presentes` para escrever mensagem opcional e selecionar o consentimento de publicação com checkbox **desmarcado**. A mensagem é associada exclusivamente à contribuição do mesmo remetente.
- Fluxo com convite usa sessão válida e participante pertencente ao mesmo grupo/evento; fluxo sem convite usa nome livre. Não aceitar `invitation_id`, `guest_id`, `message_id`, `moderation_status`, `published_at` ou identidade de remetente forjada como autoridade do browser.
- Preservar idempotência do registro da contribuição, inclusive corrida entre requisições com mesmo `operationId`; mensagem/consentimento pertencem à intenção original, sem permitir replays que silenciosamente sobrescrevam conteúdo. O frontend só diz “declaração e mensagem registradas” após persistência confirmada.
- Não publicar texto/autor em respostas públicas privadas; orientar sobre consentimento: a autorização é opcional, inclui texto e identificação exibível, e publicação exige moderação. Mensagens devem funcionar sem IA, sem convite e sem Pix configurado, conforme estados já previstos.
- **Revogação de consentimento pelo remetente é requisito de privacidade.** Como a SPEC-003 mantém o procedimento operacional em aberto, implementar mecanismo técnico seguro candidato para revisão: por exemplo, comprovante/capability secreto de alta entropia emitido uma única vez, hash no D1 e entrega ao remetente para guardá-lo, ou outro mecanismo equivalente, sem conceder consulta a outras mensagens. Não usar ID de contribuição, nome livre ou token de convite como única autorização para revogar. Persistir revogação idempotente e imediatamente retirar publicação no backend. Documentar UX de perda do comprovante e atendimento administrativo; **não declarar política definitiva aprovada** sem decisão dos noivos.
- Consentimento revogado = mensagem permanentemente excluída do mural até novo consentimento inequívoco, se futuramente permitido; não fazer reconsentimento silencioso. Nunca anexar tokens/capabilities em URLs abertas, logs, analytics ou payloads do mural; criar proteção contra CSRF e brute force quando aplicável.
- Tratar dados de nome, texto e autorização como pessoais. Informar que mensagens são privadas por padrão e que a exibição pública é opcional; não presumir licença para fotos ou outros fins.

## Entrega 3 — Mural público e administração

- Implementar endpoint público de mural e apresentação (página/seção coerente com navegação existente) que retorna **somente** mensagens com `moderation_status='APPROVED'`, consentimento não nulo e não revogado, `published_at` válido, evento dentro do ciclo de vida. Sem dados privados ou hashes/IDs desnecessários. Definir regra clara quando o presente for despublicado/arquivado: preservar histórico privado, mas não expor mensagens sem política aprovada; preferir fail-closed e documentar.
- Toda checagem de autorização/publicação no **SQL do backend**, não só frontend. `Cache-Control: no-store` no mural enquanto revogação/despublicação exigir efeito imediato; garantir que Worker/CDN/browser não continuem expondo dados depois da mudança. Testar publicação, despublicação, rejeição e revogação imediatamente.
- No painel administrativo já protegido por Access: listas paginadas/filtráveis de mensagens privadas e da fila com consentimento; visualização de texto/nome/presente em área autorizada; ações de aprovar/rejeitar/despublicar com confirmação e feedback. Não permitir aprovar mensagem sem consentimento; impedir que fila de moderação inclua mensagens privadas sem autorização.
- Reutilizar `authorize()` e o Worker administrativo separado: nunca criar endpoint administrativo no Worker público, nem bypass local. Auditar decisões com identidade pseudonimizada do JWT já verificado, sem copiar tokens.
- Preservar acessibilidade 320–1280 px, teclado/toque, leitores de tela, limites de texto e estados vazios. Não alterar estilo do site além das interfaces necessárias.

## Entrega 4 — Workers AI, adapter e controles de abuso/custo

- Expor no **Worker público** exatamente o contrato dedicado `POST /api/ai/gift-message`; validar entrada estrita: tom dentre `romantico`, `divertido`, `emocionante`, `elegante` (rótulos UI em português), contexto genérico do presente publicado, sem aceitar prompt arbitrário que traga segredos/dados pessoais. Não requer conta de convidado.
- Criar interface `MessageGenerationService` que não depende do fornecedor; adapter inicial Cloudflare Workers AI via binding `env.AI`. Configurar modelo por binding/constante documentada após verificar modelo suportado e disponível no plano na futura PoC. **Não chamar serviço AI remoto no desenvolvimento/testes**. Criar fake determinístico no harness isolado, garantindo que nunca se infiltre na build de produção.
- Gerar sugestão curta, respeitosa, até **500 caracteres**, em PT-BR e sem informações pessoais; validar e sanitizar saída. Usuário escolhe tom, pode editar/descartar; **nenhuma GiftMessage é criada pela chamada de IA** — persistir apenas após confirmação humana explícita do fluxo normal de envio.
- Reaproveitar controle de Turnstile server-side e rate limit (estender ações incluindo `gift_ai`, sem quebrar `gift_sender` ou `gift_submit`), verificar hostname/action/resposta da API Turnstile, impedir uso se bindings não existirem em produção. Adicionar limite por sessão/identificador de navegador e por origem e teto global/custo controlado **no backend**; o número “3 sugestões por sessão” é inicialmente proposto no SDD, não parâmetro final aprovado: preferir configuração alterável, com default local conservador e rejeição fail-closed em produção na ausência de quota confiável/limites globais. Evitar confiar somente em contador do frontend, memória volátil ou IP.
- Evitar model calls antes de autenticar desafio e verificar cotas; contabilizar tentativas/uso de forma consistente, especialmente sob concorrência. Planejar e testar limites reais por binding sustentável no runtime Cloudflare; se não for possível, documentar bloqueio de ativação em produção. Telemetria agregada/minimizada: contagem, erros e consumo estimado sem gravar prompts, tokens de convite, chave Pix, nomes, mensagens privadas nem dados de participantes.
- **Fallback obrigatório:** se provider não disponível, orçamento atingido ou cota esgotada, manter formulário manual funcional e oferecer textos genéricos locais opcionais que usuário pode editar. Não fingir sucesso de IA ou persistir sugestão automaticamente.
- Testes devem inspecionar as entradas enviadas ao fake para provar ausência de token de convite, chave Pix, cadastro de convidados e mensagem privada. Mitigar prompt injection por contexto livre; montar contexto a partir de catálogo publicado e campos controlados.

## Entrega 5 — Testes, documentação e segurança

Cobertura obrigatória com integração em D1 emulado, testes unitários e Playwright (público/admin):
1. Mensagem e contribuição persistidas com atomicidade/idempotência; replay mesmo `operationId` não sobrescreve texto/consentimento; corrida não duplica.
2. Consentimento desmarcado gera mensagem privada; seleção positiva não a publica sem moderação; rejeição/despublicação/revogação removem do mural imediatamente e impedem cache.
3. Tentativa de publicar sem consentimento é negada **no backend**; inspeção de endpoints públicos não revela mensagem ou identidade de mensagens privadas, inclusive para convites diferentes e usuários anônimos.
4. Consulta/moderação/exportação privadas exigem Access válido; registros de auditoria minimizados; Worker público não inclui rotas administrativas.
5. Revogação autorizada por comprovante/capability, rejeição de ID-only e outro usuário; token bruto não armazenado nem exposto nos logs; perda do comprovante documentada como questão operacional.
6. IA exige desafio e limites; não chama o modelo antes de validar; resposta até 500 caracteres; erro/quota/custo retorna fallback manual; provedores fake locais; nenhuma persistência sem clique de envio.
7. Filtros de proteção não permitem dados privados no prompt; nenhuma solicitação real à Cloudflare/AI durante testes.
8. Regresso total do HANDOFF-005 (109 testes **relatados** anteriormente), Pix/QR/R2/RSVP/admin; sem quebrar build nem rotas existentes.
9. UI em Chromium/Firefox/WebKit + emulações Android/iOS, tamanhos 320, 375, 390, 768, 1280 px, toque/teclado e orientação horizontal; testes físicos pendentes.

Executar e relatar **resultados reais** de `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run build:admin`, `npm run test`, `npm run test:admin`, migrations locais e `git diff --check`. Documentar seed/reset, contratos HTTP, configurações, testes do adapter fake, gating de produção, expurgo e rollback da migration `0004`. Não inventar contagem de testes.

## Gates e não objetivos

- **Sem deploy, criação de D1/R2/Workers AI remotos, DNS, Access real, secrets de produção, PR ou merge.** Nada em `main` ou no repositório SDD. Desenvolvimento apenas com dados e identidades sintéticos.
- **Não incluir prompt de terceiros nem credencial externa** em repo; nenhuma requisição real ao modelo durante os testes. Model/cotas concretas e conta Cloudflare devem ser validados antes de ativar produção.
- Sem modificar chave Pix real, conciliação bancária, galerias ou novo recurso visual fora da SPEC-003.
- A revisão do mecanismo de revogação de consentimento e a política de nome exibido no mural ainda precisam de aprovação dos noivos; opções conservadoras e privacy-first podem ser codificadas para avaliação, mas não publicar sem fechar a decisão.
- O workflow de produção exige aprovar explicitamente provisionamento, Turnstile/rate limiting, custos/quotas Workers AI, MFA real e política de retenção/expurgo até três meses após a data efetiva do evento.
- Se não for possível garantir autorização, revogação imediata, controles financeiros de IA ou idempotência consistente, **relatar bloqueio e entregar parcialmente**, sem declarar pronto para produção.

## Relatório de conclusão esperado

Descrever SHA SDD, arquivos, migrations, fluxos de telas e API, testes e saídas reais, cenários CA cobertos, gaps de produção, propostas técnicas dependentes de aprovação (revogação/identificação pública e cotas IA) e como reproduzir no ambiente local. Entregar código na `feature-messages-ai`; **aguardar revisão humana antes de PR/merge**. Merge da feature não significa autorização de deploy.
