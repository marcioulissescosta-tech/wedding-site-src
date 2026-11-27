# HANDOFF-014 — Administração em páginas individualizadas

**Status:** pronto para execução pelo Codex, após aprovação da primeira homologação.
**SRC:** `marcioulissescosta-tech/wedding-site-src`, branch exclusiva `feature-admin-pages`, derivada da `main` após merge do PR #14 (HANDOFF-013).
**SDD oficial:** `marcioulissescosta-tech/wedding-site-sdd`, `main`, merge de homologação PR #6 (commit `116ac68aecbcc4cc63f36c711954418afeb39036`). Ler RF-010, SPEC-004, CA-084, DEC-007 e DEC-022.
**Limite:** implementação e testes locais, sem deploy, PR, merge, alteração da `main` nem Cloudflare remota. Usar somente dados sintéticos.

## Objetivo aprovado

A área administrativa deixa de ser uma tela longa com todas as seções e passa a apresentar **uma página por seção**, sem mudar conteúdo, comportamento interno, endpoints, banco, permissões, modais, ações ou validações. Menu com exatamente esta ordem e nomenclatura:

1. **Resumo** — indicadores RSVP.
2. **Conteúdo do site** — CMS e publicação de textos/estruturas.
3. **Convidados** — antigo Convites: lista de grupos, participantes, emissão de códigos e links, prazo RSVP, exportação e auditoria sob demanda.
4. **Presentes** — antigo Presentes e Pix: catálogo, imagens, Pix individual, declarações e auditoria de presentes.
5. **Mural** — antigo Mensagens: moderação e consentimentos das mensagens.
6. **Galeria** — álbuns, fotos, publicação e visibilidades.
7. **Sair** — antigo Sair pelo Access; deve manter exatamente o logout de Cloudflare Access, com segurança e limpeza de estado sensível.

Rotas propostas no **hostname administrativo**: `/resumo`, `/conteudo`, `/convidados`, `/presentes`, `/mural`, `/galeria`; `/` administrativa redireciona ou encaminha com segurança a `/resumo`. Rotas homônimas do site de convidados são independentes (origens distintas). Não confundir a nova tela administrativa inicial com a home pública.

## Estado existente e arquivos de referência

- `admin/src/AdminApp.tsx`: hoje renderiza o menu de âncoras `#resumo`, `#convites`, `#auditoria`, `#presentes-admin`, `#mensagens-admin`, `#galeria-admin` e `#conteudo-admin`; em seguida monta **todas** as seções, `GiftsAdmin`, `MessagesAdmin`, `GalleryAdmin` e `SiteContentAdmin`. Manter `Audit` dentro de **Convidados**, fechada inicialmente.
- `admin/src/components.tsx`, `admin/src/forms.tsx`, `admin/src/GiftsAdmin.tsx`, `admin/src/MessagesAdmin.tsx`, `admin/src/GalleryAdmin.tsx`, arquivos do CMS admin, `admin/src/styles.css`, bootstrap do admin e Worker admin; buscar os nomes reais no repositório, sem inventar caminhos.
- `shared/admin.ts`, `worker/admin/api.ts`, `worker/admin/repository.ts`, APIs Pix individuais e mensagens, documentação e Playwright admin.

## Implementação necessária

1. Criar shell/layout administrativo persistente e navegação com links reais e estado `aria-current="page"`; desktop e mobile. Suportar URL direta, refresh, voltar/avançar e origem admin sob Cloudflare Access; preferir navegação client-side que não destrua estado útil sem necessidade. No carregamento inicial, mostrar exclusivamente a página solicitada.
2. Extrair/aproveitar seções e estado de `AdminApp.tsx` em componentes de página isolados (sem mudar formulários, regras de negócios ou conteúdo). Não duplicar chamadas de `/summary` ou `/events` quando não necessárias; ao navegar carregar só o necessário para a página. Preservar UX lazy de auditoria e participantes e manter exatamente as validações de Pix de duas identidades.
3. **Resumo:** métricas atuais sem alterações de semântica. **Conteúdo do site:** conteúdo CMS completo. **Convidados:** lista + emissão, prazo, CSV, auditoria com paginação por cursor. **Presentes:** catálogo, Pix individual, imagem, `Comprados` e relatórios atuais. **Mural:** fila de moderação, sem mover seções de outras categorias. **Galeria:** funcionalidades atuais. **Sair:** link seguro `/cdn-cgi/access/logout`, sem criar página artificial de dados ou implementar login local.
4. Confirmar que modal de confirmação e de emissão de convite não se mantém aberto indevidamente quando se muda de página ou se faz logout. **Não persistir token longo, código curto ou Pix sensível no histórico, sessão de browser, query string, logs ou DOM depois de sair.** Emissão de convite somente exibe segredo na janela atual conforme regra existente.
5. Preservar filtros e paginação durante ações dentro de uma seção; não misturar estados de seções. Evitar alterações de CSS globais que afetem o site público. Header, skip-link, `h1`, foco, ESC, botões e modais acessíveis; `aria-current`, área de navegação responsiva, sem overflow 320–1280 px.
6. Segurança: Worker admin continua exigindo JWT Access, duas identidades allowlisted, same-origin/CSRF, sem URL `workers.dev` alternativa em produção. Não modificar a política de login, claims ou tokens. O fato de a rota ser do painel não a torna endpoint público.
7. **Nenhum conteúdo editorial do CMS deve ser alterado.** Não modificar migrations nem dados administrativos para reorganizar as telas.

## Testes e demonstração

- Testar 7 itens e ordem do menu; tela de resumo não contém seções de outras páginas nem faz consultas administrativas daquelas seções; cada URL funciona por acesso direto e refresh.
- Testar criação e edição de convidados, prazo, exportação, auditoria lazy, edição Pix por presente com duas identidades fake, publicações, Mural, Galeria e CMS. Garantir regressão dos HANDOFFs 010–013.
- Testar menu móvel, teclado, leitores de tela/roles, Escape em modais, foco após trocar de página, logout e navegador voltar/avançar.
- Atualizar scripts de demo, guias e smoke para URLs administrativas novas, preservando dados sintéticos e persistência local após restart.
- Executar e reportar resultados reais: `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run build:admin`, `npm run test`, `npm run test:admin`, `npm run demo:smoke`, `git diff --check`. Não reutilizar resultados anteriores.

**Entrega:** implementação na branch `feature-admin-pages`; relatório de arquivos, testes, screenshots/URLs observadas e pendências. Sem PR, merge ou deploy.