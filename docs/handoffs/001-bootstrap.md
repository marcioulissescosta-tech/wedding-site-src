# HANDOFF-001 — Bootstrap do projeto definitivo

**Status:** PRONTO PARA EXECUÇÃO PELO CODEX  
**Repositório alvo:** `marcioulissescosta-tech/wedding-site-src`  
**Branch de trabalho:** `config-inicial`  
**Fonte oficial de especificação:** `marcioulissescosta-tech/wedding-site-sdd`, branch `main`  
**Escopo:** somente fundação técnica do projeto real; **sem deploy**.

## Objetivo
Inicializar do zero a aplicação real do casamento de Luzia e Marcio, com frontend React + Vite + TypeScript + Tailwind CSS e backend Cloudflare Workers com Static Assets, pronta para desenvolvimento incremental conforme o SDD. O repositório atual contém `README.md`, `AGENTS.md` e este handoff; **não importar o projeto `wedding-site-poc` nem seu histórico**.

## Antes de codificar
1. Ler integralmente `AGENTS.md` neste repositório.
2. Consultar o SDD aprovado em `wedding-site-sdd/main`, especialmente:
   - `docs/00-visao-produto.md`
   - `docs/01-requisitos.md` (RNF-001, RNF-003, RNF-004, RNF-005, RNF-006, RNF-010 e RNF-011)
   - `docs/03-criterios-aceitacao.md` (principalmente CA-009, CA-062 e CA-065)
   - `docs/adr/0001-plataforma-cloudflare-workers.md`
   - `docs/architecture/ambientes-e-topologia.md`
   - `docs/security/modelo-ameacas.md`
   - `docs/planning/definition-of-done.md`
3. Registrar no relatório o commit do SDD `main` consultado. Se o acesso ao repositório privado SDD não estiver disponível, parar antes de inventar requisitos e explicar a limitação.

## Escopo desta entrega (incluir)
- Configurar aplicação React + Vite + TypeScript usando Cloudflare Vite Plugin e Workers with Static Assets, com estrutura de código organizada para evolução.
- Configurar Tailwind CSS e um layout-base **mobile-first**, acessível e responsivo, com placeholders neutros claramente identificados (sem inventar data/local do casamento).
- Criar página inicial de desenvolvimento minimamente funcional; não implementar as funcionalidades completas de RSVP, presentes, galeria, administração ou IA neste handoff.
- Criar uma API pública simples `GET /api/health`, retornando JSON `status: ok` e `service: wedding-site`, com erro 404 para endpoints inexistentes. Não codificar identificador fixo de ambiente como `local` que apareceria incorretamente em produção.
- Organizar separação clara entre frontend, código de Worker e módulos compartilhados, sem acoplar antecipadamente a infraestrutura administrativa.
- Preparar scripts documentados de `dev`, `build`, `typecheck`, `lint` e `test` (e, quando fizer sentido, `cf-typegen`); adicionar testes automatizados mínimos para API health e comportamento básico de frontend.
- Incluir `.gitignore` seguro para `node_modules`, arquivos de build, `.env*` locais, estado temporário do Wrangler, arquivos com credenciais e outros artefatos gerados, preservando apenas exemplos sem segredos se necessário.
- Documentar no `README.md` pré-requisitos, execução local no Windows, testes, build, estrutura de pastas, configuração sem segredos e os limites deste handoff.
- Evitar dependências desnecessárias, utilizar versões compatíveis entre si e registrar lockfile do gerenciador de pacotes escolhido (preferencialmente npm).
- Manter preparação compatível com dois Workers futuros (público e administrativo), **sem criar agora a autenticação/admin ou recursos remotos**.

## Fora do escopo (não executar)
- **Não fazer deploy**, não executar `wrangler deploy`, não configurar domínio, rotas Cloudflare, `workers.dev`, segredos ou GitHub Actions de publicação automática.
- Não criar D1, R2, Workers AI, Access, Turnstile ou qualquer recurso na conta Cloudflare; isso terá handoffs específicos após aprovação.
- Não copiar arquivos ou commits da PoC, não usar dados reais de convidados ou chave Pix real.
- Não criar staging/homologação remoto: DEC-009 estabelece somente produção remota, com testes locais/emulados.
- Não implementar páginas comerciais/finais, RSVP, galeria de mídias, Pix, geração de IA nem painel administrativo nesta fase.
- Não alterar o SDD e não fazer commits/merges em `main`.

## Critérios de aceite
1. `npm install` (ou `npm ci` após lockfile) funciona em checkout limpo.
2. `npm run dev` serve a página React e `GET /api/health` responde HTTP 200 com JSON válido em ambiente local.
3. `npm run typecheck`, `npm run lint`, `npm run test` e `npm run build` terminam sem erros.
4. Frontend se adapta de 320 px até desktop, sem overflow horizontal na página ou ações essenciais dependentes apenas de hover; testes do layout-base compatíveis com RNF-011 e CA-062.
5. API não expõe chaves, dados pessoais ou detalhes internos sensíveis.
6. `git status` não mostra segredos, artefatos gerados ou dependências que deveriam ser ignorados.
7. Não há recursos novos ou modificados na Cloudflare e a branch `main` permanece sem alteração.
8. Entrega inclui lista de arquivos alterados, comandos/testes executados, compromissos técnicos e questões ainda abertas.

## Critério de conclusão da tarefa Codex
Implementar apenas no branch `config-inicial`; apresentar diff e resultado dos testes para revisão humana. **Não abrir PR ou fazer merge automaticamente sem pedido explícito.** Se o Codex não puder executar testes por limitações do ambiente, declarar exatamente o impedimento, sem afirmar que os testes passaram.

## Próximas etapas (fora deste handoff)
Após revisão deste bootstrap: esqueleto visual do site público, arquitetura de dados D1/R2, RSVP, catálogo/Pix, mensagens e IA, galeria, painel e segurança Cloudflare Access, cada um com aceite próprio e rastreabilidade ao SDD.
