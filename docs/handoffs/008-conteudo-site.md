# HANDOFF-008 — Gestão de conteúdo do site público (CMS leve em D1)

**Status:** PRONTO PARA EXECUÇÃO PELO CODEX
**Repositório:** `marcioulissescosta-tech/wedding-site-src`
**Branch obrigatória:** `feature-site-content`, criada a partir da `main` após merge do HANDOFF-007
**SDD de referência:** `marcioulissescosta-tech/wedding-site-sdd`, `main`; informar SHA exato consultado
**Ambiente:** exclusivamente local, D1 emulado, dados sintéticos; sem PR, merge, deploy, provisionamento Cloudflare ou alteração do SDD.

## Objetivo

Implementar edição e publicação **administradas no D1** do conteúdo das páginas públicas: início, nossa história, evento/cerimônia, hospedagem/transporte, FAQ e textos de apoio selecionados. Preservar o site React/Vite, a identidade visual provisória, os Workers público/admin separados e todos os requisitos de segurança já implantados. Somente conteúdo **expressamente aprovado/publicado pelos noivos** pode substituir placeholders; mudanças entram em vigor no frontend após leitura do D1 **sem rebuild ou redeploy**.

**Rastreabilidade:** SPEC-001, SPEC-004; RF-001, RF-002, RF-003, RF-012 (conteúdo), RF-013 quando aplicável a texto de convite manual; RNF-002/003/004/005/006/007/010/011; DEC-007, DEC-009, DEC-010 pendente, DEC-011; CA pertinentes de site público/links/identidade visual/responsividade e CA-038 a CA-042 para administração. A galeria, Pix, RSVP, mensagens e IA permanecem sob suas próprias decisões; não reabrir as já aprovadas.

## Ler antes de começar

- `AGENTS.md`, README, todos os handoffs 001–007 relevantes, `src/PublicPages.tsx`, `src/SiteLayout.tsx`, `src/styles.css`, `shared/publicRoutes.ts`, `worker/public/index.ts`, `worker/admin/index.ts`, `worker/admin/api.ts`, `worker/admin/repository.ts`, `admin/src/AdminApp.tsx`, os componentes e testes existentes, os arquivos `migrations/0001_rsvp.sql`–`0005_gallery.sql`, scripts de fixtures/migrations, configs Wrangler/Playwright.
- No SDD `main`: `docs/specs/SPEC-001-site-publico.md`, `docs/specs/SPEC-004-painel-admin.md`, `docs/01-requisitos.md`, `docs/02-modelo-dominio.md`, `docs/03-criterios-aceitacao.md`, `docs/04-decisoes-abertas.md`, `docs/security/modelo-ameacas.md`, `docs/architecture/ambientes-e-topologia.md` e critérios de pronto.
- Registrar SHA de SDD utilizado; não mover decisões pendentes para `APROVADA` por conta própria, nem inventar data, horário, local, fotos ou conteúdo pessoal.

## Entrega A — Modelo de conteúdo e migração incremental

- Criar `migrations/0006_site_content.sql` aditiva, sem alterar `0001`–`0005`. Implementar `SiteContent` ou tabelas tipadas equivalentes por evento/seção, campos de identificação estáveis, `draft`, `published`, status de aprovação explícita, `version`, timestamps, ordenação onde pertinente e auditoria por administrador.
- Conteúdo estruturado e validado, **não** CMS de HTML livre: campos com tamanho máximo, listas/FAQ em registros próprios ou JSON estritamente validado, sem markup arbitrário, scripts, CSS, HTML, URLs não verificadas ou execução de conteúdo. Preferir componentes React estáveis.
- Modelar seções: home (chamada/boas-vindas/introdução), nossa história (blocos de texto), evento (data/hora/local/endereço/observações/instruções e URL de mapa aprovada), hospedagem/transporte (itens e links externos) e FAQ (pergunta, resposta e ordem). Contratos em `shared/siteContent.ts` com tipos explícitos.
- Projetar relacionamento com `events`: já existem `event_at`, `time_zone`, `shutdown_at`, `purge_deadline_at`, `rsvp_deadline_at`. **Não** criar segunda fonte de verdade de `Event.event_at`. Se o painel editar data/hora, sincronizar atomicamente com o registro do evento e respeitar os CHECKs de prazo RSVP/encerramento/expurgo, FKs e invariantes de outros módulos. Evitar alterar `event_at` inadvertidamente enquanto DEC-010 estiver pendente.
- Decisão DEC-010 (data/hora/local) **ainda está pendente**: campos iniciais nulos/sem conteúdo publicado; nenhum valor fictício pode aparecer como dado real. Definir transição de rascunho para publicação exigindo aprovação explícita e checklist de campos necessários (local, horário e fuso). Dados incompletos não podem gerar mapa/direções enganosas. Se a infraestrutura atual não puder cumprir vínculos sem alterações arriscadas, manter um bloqueio documentado e não habilitar a edição da data operacional nesta fase.
- Eventos múltiplos e estado de evento encerrado: selecionar evento coerentemente, sem mesclar dados entre eventos; leituras públicas limitadas a conteúdo publicado de evento ativo, sem exposições de rascunhos. Desligamento e expurgo seguem DEC-011.

## Entrega B — APIs públicas e administrativas

- Publicar endpoint de leitura no Worker público, por exemplo `GET /api/content/:section` ou `GET /api/content/site`; retorna apenas dados explicitamente publicados e não removidos, com campos whitelist, status de evento ativo e sem IDs administrativos, dados RSVP/convites, credenciais nem informações internas. Conteúdo não aprovado deve resultar em fallback "A definir" / "Em preparação" **no frontend**, sem alegar veracidade.
- API administrativa separada (`/api/admin/content/*`), com o mesmo `accessConfig()/authorize()` já existente, verificando hostname/origin e JWT antes de acesso ao D1; listagem e edição dos rascunhos, preview autenticado, publicar/despublicar, ordenação e exclusão lógica/retirada quando cabível. Nenhum endpoint público permite alteração de conteúdo.
- Controle de concorrência por versão/If-Match, consultas SQL parametrizadas, validação server-side rigorosa de comprimentos/tipos/enums/URL/horário e escopo do evento, proteção contra CSRF em escritas. Auditoria de ações com ator Access pseudonimizado, alvo, instante e resultado, sem tokens/dados secretos.
- Publicação deve ser uma **ação separada de salvar rascunho**, com confirmação e retorno claro, mesmo quando o admin modificar item publicado: definir e documentar se mudanças em rascunho deixam publicação anterior intacta até nova aprovação; preferir essa semântica para evitar publicação acidental.
- Garantir que site público obtenha alterações do D1 em novas consultas, `Cache-Control` adequado e sem cache obsoleto após despublicação; para dados de evento mutáveis, usar `no-store` por padrão até política de cache controlada.
- Links externos apenas HTTPS (quando aplicável mapas/estadia), com hostname e esquema seguros; `javascript:`, `data:`, credenciais embutidas e redirecionamento aberto rejeitados, `target=_blank` usando `rel=noopener noreferrer`. Não inserir mapas embutidos ou provedores de terceiros que exijam consentimento sem decisão; oferecer link externo de mapa aprovado.
- Não usar links privados de convite nem dados de cadastro nas seções públicas. Acessos públicos não devem contornar Cloudflare Access; preview admin protegido.

## Entrega C — Interfaces: painel e site

- Adicionar área **Conteúdo do site** no painel existente, com seleção de evento e seção, formulários de texto estruturados, FAQ editável/reordenável, estados rascunho/publicado, prévia, confirmação de publicação/despublicação, feedback de conflitos e teclado/toque. Não implementar editor WYSIWYG que aceite HTML arbitrário.
- No site público, substituir placeholders de `src/PublicPages.tsx` por componentes que consultem conteúdo publicado: home, nossa história, evento e hospedagem/FAQ. Quando não houver conteúdo aprovado, manter fallback informativo discreto e correto, sem ocultar a navegação nem aparentar que dados fictícios estão confirmados.
- Datas em formato localizado `pt-BR`, com fuso explícito do evento e tratamento de horário de verão/fuso do navegador; nunca interpretar `datetime-local` como instante UTC por acidente. Não presumir valor final de DEC-010. Validar rótulos do mapa/rota com endereço aprovado e explicar abertura de app externo.
- Controle de títulos, parágrafos, destaques, links e ordem de FAQs respeitando acessibilidade (hierarquia H1-H3, labels e foco, sem overflow). Metadados sociais básicos podem ser preparados, mas conteúdo dinâmico de compartilhamento/crawlers deve ser documentado: React SPA sozinho não garante Open Graph SSR/preview em WhatsApp. Não fingir que OG dinâmico funciona sem teste.
- Evitar regressão de `/galeria`, `/presentes`, `/convite`, `/privacidade` e demais rotas. Política de privacidade **não** deve ser apresentada como texto jurídico final automaticamente aprovado; manter aviso provisório separado até revisão.
- **RF-013:** se couber no escopo sem interferir no RSVP, incluir gerador de texto de convite para cópia/envio **manual** (não WhatsApp/e-mail automático), com formato de exemplo sintético e link válido emitido pelo admin; nunca persistir token bruto nem reconstruir links antigos a partir de hash. Se for extenso, registrar como follow-up em vez de criar fluxo inseguro ou alegar que está entregue.

## Entrega D — Testes e documentação

Cobrir ao menos:
1. Draft não aparece no Worker público; publicar exige chamada administrativa autenticada e ação explícita; despublicar remove imediatamente de novas leituras/cache.
2. Duas identidades Access permitidas vs JWT inválido/ausente/host alternativo; Worker público bloqueia edição de conteúdo, preview privado e campos internos.
3. Dados por evento isolados; um evento encerrado/expurgado não retorna conteúdo; atualização de datas operacionais nunca quebra CHECKs de `events` ou prazo RSVP.
4. Validação de XSS/HTML injetado, payloads inválidos, URLs inseguras, Unicode/acentos, textos longos, perguntas FAQ repetidas e concorrência/versionamento.
5. Preview e publicação retornam exatamente a versão pretendida; editor não publica rascunho modificado por acidente; auditoria de autor e operações consistente.
6. Link de mapa só aparece quando aprovado e seguro; eventos sem data/local exibem placeholders honestos. Conversão de horário no fuso do evento reproduzível.
7. Alterações persistidas em D1 aparecem em reload sem rebuild; layout responsivo (320/375/390/768/1280 px, orientação vertical/horizontal, Chromium/Firefox/WebKit/Edge quando disponível, emulações Android/iOS e controles de teclado/toque).
8. Regressão completa do RSVP, administração, presentes/Pix, mensagens/IA e galeria; não quebrar tests existentes nem ocultar suas falhas.

- Criar testes de integração, unitários e Playwright para novo fluxo. Rodar `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run build:admin`, `npm run test`, `npm run test:admin`, `git diff --check`; migrations locais, seed/reset descartável e teste incremental `0005`→`0006` com dados preexistentes preservados.
- Documentar em `docs/conteudo-site.md`: contratos e schema, como aprovar e publicar, estratégia de preview, local/horário/mapa e DEC-010, D1/cache/rollback, fixtures, segurança e pendências. Reportar **contagem real** de testes e resultados, inclusive instabilidade da suíte se houver.
- Registrar no relatório final SHA SDD, principais arquivos, migração, decisões técnicas, critérios cobertos, pendências e evidências de nenhuma alteração remota.

## Limites e gates

- **Não** alterar SDD, `main`, DNS, Access, R2/D1 de produção; sem `wrangler deploy`, sem recursos remotos, sem PR ou merge sem aprovação explícita.
- Sem dados reais do casamento, endereço real, datas inventadas, fotos pessoais ou chaves Pix no código/fixtures. Não incluir ferramentas externas de CMS.
- Não incluir redesenho final, paleta/fontes aprovadas por suposição nem conteúdo social já publicado.
- **Não** confundir `rsvp_deadline_at` (operacional) com data/hora do evento; publicação de conteúdo não deve impactar elegibilidade de convites e sessões.
- Faltam decisões de conteúdo e a DEC-010; implementar capacidade de edição/publicação com dados fictícios, e deixar ativação real condicionada à aprovação dos noivos.
- Preservar travas de produção de Cloudflare Access Google/MFA, antispam/Turnstile, R2, orçamento IA, privacidade e expurgo da DEC-011. Merge futuro **não** autoriza deploy.
