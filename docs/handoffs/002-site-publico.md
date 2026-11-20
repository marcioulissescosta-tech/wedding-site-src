# HANDOFF-002 — Estrutura visual do site público (SPEC-001)

**Status:** pronto para execução pelo Codex  
**Repositório:** `marcioulissescosta-tech/wedding-site-src`  
**Branch obrigatória:** `feature-site-publico` (nome existente no GitHub)  
**Fonte de verdade:** `marcioulissescosta-tech/wedding-site-sdd`, branch `main`  
**Dependência:** HANDOFF-001 aprovado e integrado ao `wedding-site-src/main`  
**Escopo:** experiência visual e navegação pública, **sem persistência, API de negócio ou deploy**.

## Leitura obrigatória
1. `AGENTS.md` e `docs/handoffs/001-bootstrap.md` deste repositório.
2. SDD oficial (`wedding-site-sdd/main`): `docs/00-visao-produto.md`, `docs/01-requisitos.md`, `docs/specs/SPEC-001-site-publico.md`, `docs/ux/mapa-do-site.md`, `docs/03-criterios-aceitacao.md`, `docs/04-decisoes-abertas.md`, `docs/architecture/ambientes-e-topologia.md` e `docs/security/modelo-ameacas.md`.
3. Informar o SHA do SDD `main` utilizado. Se não conseguir ler o SDD privado, interromper qualquer decisão dependente dele e informar o bloqueio.

## Objetivo
Substituir a página técnica de bootstrap por uma experiência pública de casamento elegante, acolhedora, responsiva, acessível e pronta para receber conteúdos e integrações futuras. A identidade visual deste handoff é **provisória para revisão dos noivos**, não uma decisão definitiva. Não inventar dados do evento.

**Rastreabilidade:** RF-001 a RF-004 (estrutura/apresentação), RF-003 (seção informativa), RF-012 (apenas preparação da apresentação, sem CRUD), RF-020/RF-021 (apenas preparação da UX, sem publicar galeria real), RNF-004, RNF-005, RNF-011, CA-062 e CA-065. Não declarar CA de galeria, RSVP, Pix ou administração concluído.

## Implementação solicitada

### 1. Estrutura de navegação e páginas
- Criar layout público reutilizável com cabeçalho, marca textual dos noivos, navegação, conteúdo principal e rodapé.
- Garantir navegação interna consistente para: `/` (apresentação), `/nossa-historia`, `/evento`, `/hospedagem`, `/galeria`, `/presentes` e `/privacidade`, conforme sitemap aprovado. É permitido utilizar seções de uma página para histórias/evento/hospedagem se a implementação preservar URLs navegáveis coerentes; documentar a escolha.
- O link `/convite/:token` faz parte de outro handoff: **não capturar, armazenar, mostrar, validar nem simular tokens reais**. Caso a navegação inclua “Meu convite”, apresentar estado explicativo de funcionalidade ainda indisponível, sem formulário de RSVP fictício.
- Rotas ainda não implementadas devem exibir conteúdo honesto “Em preparação”, sem simular ações concluídas. Nenhuma tela deve prometer envio de RSVP, recebimento de Pix ou publicação de fotos sem backend.
- Preservar `GET /api/health` e respostas HTTP 404/405 existentes. Evitar que fallback de SPA converta rotas `/api/*` desconhecidas em HTML ou retorne dados privados.

### 2. Experiência visual
- Propor uma identidade inicial sóbria e romântica, mobile-first: tipografia de leitura confortável, espaços generosos, contraste adequado e cores acessíveis; deixar paleta, fontes, fotografias e textos finais fáceis de substituir.
- Criar componentes reutilizáveis, por exemplo `SiteHeader`, `SiteFooter`, `PageContainer`, `SectionHeading`, `PlaceholderContent` e `Navigation`, adaptando à organização mais simples que fizer sentido.
- Home com apresentação dos noivos, mensagem de boas-vindas provisória claramente identificada, visão geral das seções e chamada para informações do evento. Evitar contagem regressiva ou horários fictícios.
- Evento: campos “Data e horário: a definir”, “Local: a definir”; **não criar coordenadas ou mapa com destino inventado**. Link de mapa só ficará ativo quando endereço real for aprovado (DEC-010).
- Nossa história, hospedagem e FAQ: textos neutros de exemplo marcados como placeholders editoriais, não fatos pessoais.
- Galeria: somente apresentação/estado vazio explicativo; **não colocar imagens pessoais ou tornar mídias públicas**. Upload, R2, visibilidade `PRIVATE`/`INVITED`/`PUBLIC` e controle de publicação serão implementados nos handoffs respectivos. Não criar URLs permanentes para objetos privados.
- Presentes: apenas página de apresentação explicativa e estado “Em preparação”; não exibir chave Pix fictícia, QR Code operacional nem formulários de declaração.
- Privacidade: página informativa provisória que não se apresenta como política jurídica final; indicar que aviso de privacidade será publicado antes da coleta, respeitando DEC-011 (desativação após casamento, dados sob controle do projeto com teto de três meses após evento).
- Definir `<title>`, descrição e metadados de compartilhamento mínimos, sem URL definitiva de imagens inexistentes nem informações inventadas. Não incluir assets externos que exponham tokens de convite.

### 3. Mobile-first e acessibilidade
- Suportar viewport de **320, 375, 390, 768 e 1280 px** e mudanças de orientação, sem rolagem horizontal indevida, cortes, sobreposição ou texto truncado essencial.
- Menu móvel com botão acessível, rótulo, `aria-expanded`, foco e fechamento operacional por teclado e toque; links visíveis ou descobríveis; não depender de hover.
- Hierarquia semântica de headings, landmarks, skip link para conteúdo, foco visível, contraste e alvos de toque adequados; respeitar `prefers-reduced-motion` para eventuais animações.
- Evitar imagens pesadas e fontes que bloqueiem renderização. Se usar ilustrações decorativas, empregá-las com parcimônia e sem presumir que sejam fotos reais do casal.
- Testar em Chromium, Firefox e WebKit via Playwright e perfis Android/iOS emulados; mencionar explicitamente que testes em dispositivo físico continuam pendentes.

### 4. Código e testes
- Reaproveitar a base já aprovada em `main`: React/Vite/Tailwind, Worker e Playwright. Adicionar dependências somente quando justificadas.
- Componentes tipados, divisão clara de responsabilidades e preparação para dados dinâmicos futuros, **sem** introduzir D1/R2 em produção, mocks que pretendam representar informações reais ou autenticação.
- Expandir os testes existentes para navegação, links internos, menus móveis por clique/toque/teclado, ausência de overflow, placeholders “A definir”, semântica/foco e proteção de rotas `/api/*`.
- Assegurar que `npm run typecheck`, `npm run lint`, `npm run test` e `npm run build` passem. Se aplicável, executar `npm run cf-typegen`.
- Atualizar README com rotas, proposta visual preliminar, comando para teste local e pendências de conteúdo.

## Fora do escopo / proibições
- Não realizar **deploy** (Wrangler, Cloudflare ou GitHub Actions), não alterar `workers.dev`, domínio `luziaemarcio.com.br`, DNS ou qualquer serviço remoto.
- Não criar D1, R2, Access, Workers AI, Turnstile, Worker administrativo, formulários reais, fluxos de RSVP, pagamentos/Pix, upload, moderação ou gerenciamento de conteúdo.
- Não introduzir dados pessoais, chaves, tokens reais, e-mails administrativos, nomes de convidados, fotos pessoais ou informações exatas de evento não aprovadas.
- Não mexer em `wedding-site-sdd` nem realizar commits na `main` do código. Não abrir PR/merge automaticamente sem aprovação.

## Critérios de aceite
1. Página inicial e seções/rotas públicas funcionam em desktop e celular, com navegação consistente e indicação honesta de funcionalidades futuras.
2. Nenhuma informação ainda pendente em DEC-010 é inventada; ações para mapa, Pix e RSVP não fingem funcionar.
3. Menu de celular é acessível e funcional por toque e teclado; não há overflow horizontal nos viewports testados.
4. Testes Playwright para rotas, responsividade e API passam; scripts de lint, typecheck e build passam.
5. Sem vazamento de dados, acesso público indevido a galeria nem exposição de credenciais.
6. Código permanece exclusivamente na branch `feature-site-publico`, sem deploy ou alteração de recursos Cloudflare.
7. Relatório do Codex inclui commit SDD consultado, arquivos alterados, resultados exatos dos testes, screenshots locais **se disponíveis**, decisões provisórias de design e pendências para aprovação dos noivos.

## Finalização
Entregar as alterações para **revisão visual e funcional pelo usuário**. Não tratar escolha provisória de design como identidade aprovada; ajustes de paleta, fontes, imagens e textos devem ser possíveis antes do merge.
