# HANDOFF-015 — Conteúdo privado por padrão, exceções de convite e privacidade

**Status:** pronto para execução pelo Codex, após aprovação da primeira homologação.
**SRC:** `marcioulissescosta-tech/wedding-site-src`, branch exclusiva `feature-private-default`.
**SDD:** `marcioulissescosta-tech/wedding-site-sdd`, `main`, PR #6 merge `116ac68aecbcc4cc63f36c711954418afeb39036`. Ler RF-001/004/023, DEC-006 revisada, DEC-019, DEC-020, SPEC-001, modelo de domínio, CA-048/067/070 e **CA-085/086**.
**Limite:** desenvolvimento e homologação **somente local**. Não realizar deploy, provisionamento Cloudflare remoto, PR ou merge, não usar dados reais.

## Regra aprovada

- A rota **`/` é a única página pública que apresenta conteúdo do casamento** a visitantes anônimos.
- Exceção **`/convite`**: página de ingresso acessível **sem sessão**, somente para digitar código curto `XXXX-XXXX` ou abrir link longo e estabelecer sessão; **nenhum nome, grupo, RSVP ou dados do casamento antes da autenticação**.
- Exceção **`/privacidade`**: aviso e mecanismo necessário de direitos/retirada de consentimento, acessível sem convite válido, inclusive após expiração/revogação, com comprovação apropriada e proteção contra enumeração, abuso e vazamento de dados.
- **Todas as demais páginas atuais e futuras são privadas por padrão**, inclusive `/nossa-historia`, `/evento`, `/hospedagem`, `/presentes`, `/galeria` e conteúdo de mural. Novas páginas só podem ser públicas se houver autorização explícita e entrada correspondente em uma allowlist mínima no Worker.
- Fotos e álbuns conservam metadados `PRIVATE`, `INVITED`, `PUBLIC`, sem migration apenas por este ajuste. **PUBLIC não permite entrega anônima.** PRIVATE continua somente administrativo; PUBLIC e INVITED, quando publicados e com permissões efetivas de álbum/foto, podem ser acessados por convite válido do mesmo evento.
- RSVP encerrado mantém leitura com convite válido; expiração, revogação, rotação de credenciais e encerramento de evento bloqueiam leituras restritas. Isolamento de dados e sessão por evento/grupo permanece.

## Arquivos e riscos reais

- `shared/publicRoutes.ts`: roteamento inclui home, história, evento, hospedagem, galeria, presentes, privacidade e convite. Não usar esta lista como autorização implícita de páginas; manter uma allowlist **curta** de exceções anônimas.
- `src/PublicPages.tsx`, `src/App.tsx`, `src/SiteLayout.tsx`, `src/SiteContentViews.tsx`, `src/Gallery.tsx`, `src/gifts/*`: hoje história usa projeção CMS pública, a galeria é acessível por categoria PUBLIC, evento/presentes já consultam sessões. Centralizar o gate evitando vazamentos por flash de conteúdo e pré-carregamento.
- `worker/public/index.ts`: atualmente serve o shell de SPA para diversas rotas sem verificação; **mudar a política no Worker**, não apenas no React. Para conteúdo restrito sem sessão, responder com conteúdo de acesso restrito/redirecionamento seguro para entrada sem expor CMS; projeto usa token via fragment no link longo, não enviar token a Referer.
- `worker/gallery/public.ts`: `/api/gallery/*` atualmente pode servir PUBLIC sem sessão; proteger **ambas** as rotas antigas `GALLERY_API` e `INVITED_GALLERY_API` com sessão autorizada, inclusive listagem, detalhe, mídia e URLs conhecidas. Conferir se as queries de autorização aplicam evento e níveis de álbum/foto corretamente sem entregar `PRIVATE`.
- `worker/content/public.ts`, `worker/gifts/public.ts`, `worker/gifts/messages.ts`, endpoints de mural/IA e imagem, recursos R2, Open Graph e blobs do CMS: auditar acesso anônimo por cada caminho. A projeção CMS pública que contém **Nossa história** deve ser dividida/filtrada para permitir à home apenas conteúdo explicitamente autorizado.
- `worker/public/rsvp/api.ts`, leitura da sessão e `/convite`: preservar a autenticação por código e link, limites de tentativas, proteção anti-bot, cookies de sessão e revogação. `/privacidade` e endpoints de direitos permanecem mínimos e funcionais sem cookie válido.
- Recursos estáticos necessários para renderizar home, /convite e /privacidade (JS/CSS/fonts, imagens puramente decorativas, health) não devem ser bloqueados indiscriminadamente; **não constituem exceção de conteúdo**. Não armazenar conteúdo privado em bundles/HTML de shell ou caminhos estáticos publicados.

## Implementação e critérios

1. Classificar todas as rotas de páginas e API existentes quanto ao acesso, criando allowlist de conteúdo anônimo estritamente `/` e de exceções técnicas `/convite`, `/privacidade` e seus recursos necessários. **Negar por padrão** para nova página, endpoint de dados ou arquivo de mídia; rotear dados protegidos por sessão válida verificável no D1 no servidor.
2. Implementar gate central de navegação sem vazar conteúdo em HTML estático, SEO/OG, cabeçalhos, erros, service workers, redirecionamentos, respostas cacheáveis ou pré-carregamento. Uso de `Cache-Control: private, no-store`, `Vary` e `noindex` onde necessário. A página de login não deve exigir login prévio.
3. Ajustar galeria: PUBLIC e INVITED publicados somente para convidados válidos do próprio evento; PRIVATE permanece admin. Combinar visibilidades de álbum e foto sem ampliar escopo, com leitura protegida de R2/media/thumbnail e sem antigas URLs abertas.
4. Proteger história e demais conteúdo editorial fora da home; manter home renderizando corretamente somente os blocos permitidos. Revisar links de navegação: clicar em página privada sem sessão encaminha à tela de entrada; após login a navegação retorna com segurança ao destino previsto, **sem open redirect**.
5. Verificar logout/revogação/expiração/rotação do convite, sessão de outro evento, solicitações anônimas e downloads antigos. Não conceder acesso por classe PUBLIC ou porque um arquivo já foi publicado.
6. Preservar as restrições de Pix, RSVP triestado, acompanhantes, mensagens privadas, IA, anti-enumeração e direitos de revogação de consentimento. O mecanismo de retirada de consentimento de /privacidade deve permanecer acessível sem convite, com autenticação específica por comprovante/identificador já aprovado e sem exposição de mensagens.
7. Se a proteção do HTML de rotas SPA revelar problema de arquitetura, documentar e resolver no Worker e assets com mínimo de mudança, sem quebrar entrada por link com token no fragment.

## Testes obrigatórios

- Matriz visitante anônimo, convidado A válido, convidado B de outro evento, convite vencido/revogado, RSVP encerrado, administrador; testar `/`, `/convite`, `/privacidade` e **cada outra página**.
- URLs diretas, reload, media anônima `/api/gallery`, mídia por ID previamente conhecido, PUBLIC/INVITED/PRIVATE, CMS story, imagens de presentes, links Pix, mural, prompt IA, APIs legadas; garantir 404/403 apropriado e ausência de dados por cache.
- Home pública, entrada curta e longa funcionam sem sessão; após entrada apenas conteúdo do próprio evento; consentimento/revogação sem convite continua possível conforme fluxo vigente.
- Criar teste de nova rota fictícia para comprovar que é privada por padrão.
- Cobertura desktop/mobile Chromium/Firefox/WebKit/Edge quando disponíveis, demo D1/R2 emulados, persistência após restart.
- Executar e registrar **resultados reais** de `npm ci`, typecheck, lint, build público/admin, testes público/admin, smoke, `git diff --check`; atualizar checklist, documentos e roteiro. Nunca alegar sucesso sem reexecutar.

**Dependência:** se HANDOFF-014 for integrado antes, iniciar esta branch atualizando de `main` revisada (sem sobrescrever alterações). **Entrega apenas em `feature-private-default`**, sem PR, merge ou deploy.