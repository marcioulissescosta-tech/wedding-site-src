# HANDOFF-007 — Galeria de fotos, álbuns e visibilidade segura (D1 + R2)

**Status:** PRONTO PARA EXECUÇÃO PELO CODEX
**Repositório:** `marcioulissescosta-tech/wedding-site-src`
**Branch obrigatória:** `feature-gallery` (baseada na `main` após HANDOFF-006)
**SDD oficial:** `marcioulissescosta-tech/wedding-site-sdd`, branch `main` (registrar SHA consultado).
**Ambiente:** exclusivo desenvolvimento/testes locais; D1 e R2 emulados; nenhum deploy/provisionamento remoto, PR ou merge.

## Objetivo e escopo

Implementar a galeria `/galeria` com álbuns, fotografias, layouts parametrizados e painel administrativo funcional. **Privacidade por padrão** e permissões combinadas `PRIVATE`, `INVITED`, `PUBLIC` são requisitos obrigatórios do backend. Reutilizar o Worker público e o Worker administrativo protegido pelo Cloudflare Access, D1, sessão de convites e o ciclo de mídia R2 já existentes. **Não redesenhar a identidade visual** do site; foco em funcionalidade.

**Rastreabilidade:** SPEC-001 e SPEC-004; RF-004, RF-012 (parte de galeria), RF-020, RF-021; DEC-006, DEC-007, DEC-008, DEC-009, DEC-011 e DEC-018; CA-043 a CA-054 e partes pertinentes de CA-055, CA-056, CA-062 a CA-066; RNF-002, RNF-003, RNF-004, RNF-005, RNF-006, RNF-007, RNF-010 e RNF-011.

## Fontes obrigatórias

1. Ler `AGENTS.md`, README, `docs/handoffs/003-convites-rsvp.md`, `004-admin-seguranca.md`, `005-presentes-pix.md`, `006-mensagens-votos-ia.md`, `docs/admin-access.md`, `docs/presentes-pix.md`, `migrations/0001_rsvp.sql` até `0004_gift_messages.sql`, `worker/gifts/media.ts`, `worker/gifts/png.ts`, `worker/gifts/storage.ts`, `worker/public/rsvp/*`, `worker/admin/access.ts`, `worker/admin/index.ts`, `worker/public/index.ts`, `admin/src/AdminApp.tsx`, `src/PublicPages.tsx`, `wrangler.jsonc`, `admin/wrangler.jsonc` e testes.
2. Consultar `wedding-site-sdd/main`: `docs/specs/SPEC-001-site-publico.md`, `docs/specs/SPEC-004-painel-admin.md`, `docs/01-requisitos.md`, `docs/02-modelo-dominio.md`, `docs/03-criterios-aceitacao.md`, `docs/04-decisoes-abertas.md`, `docs/security/modelo-ameacas.md`, `docs/architecture/ambientes-e-topologia.md`, `docs/planning/definition-of-done.md`.
3. Registrar SHA exato do SDD consultado; não inventar fotos, textos, datas reais, decisões finais de layout nem políticas pessoais.

## Entrega A — Migração D1 `0005_gallery.sql` e contrato

- Migration incremental `migrations/0005_gallery.sql` que **não altera** `0001`–`0004`. Criar entidades `GalleryAlbum`, `GalleryItem` (ligação fotografia–álbum), `MediaAsset`/armazenamento da galeria, `GallerySettings` e `GalleryAudit`. Usar nomes e relacionamentos coerentes com o domínio existente; não duplicar o subsistema de mídia de presentes desnecessariamente, mas **não acoplar visibilidade pública de fotos ao catálogo de presentes**.
- Persistir evento, ID opaco, metadados (título, descrição, label/legenda, alt text), `sort_order`, tipo/tamanho/dimensões, estado do objeto, `visibility` = `PRIVATE`/`INVITED`/`PUBLIC`, `published` inicialmente **false**, exclusão lógica e `version` para concorrência, timestamps. Índices, FKs e CHECKS que impeçam cruzamento de eventos/álbuns e referências inválidas.
- A visibilidade efetiva é a **interseção** entre álbum e foto; presença no catálogo público requer `album.published = true`, `item.published = true`, ambos não excluídos, evento ativo, objeto disponível, e autorização do solicitante para a categoria efetiva. Ordem de restrição: `PRIVATE` (mais restritivo), `INVITED`, `PUBLIC` (menos restritivo). **Uma foto PUBLIC em álbum INVITED só é INVITED; foto INVITED em álbum PUBLIC só é INVITED; foto PUBLIC em álbum PRIVATE permanece PRIVATE.** Evitar promover visibilidade automaticamente ao editar pai/filho.
- Definir presets mínimos de layout, configuráveis em D1, por exemplo `GRID`, `MOSAIC` e `CAROUSEL`, se tecnicamente apropriados, identificando-os como implementação provisória para revisão visual posterior; todos devem ser responsivos e acessíveis. Configuração, ordem e labels provenientes de D1 **sem rebuild ou redeploy**.
- Auditoria administrativa com ator verificado/pseudonimizado, operação, alvo, instante e resultado, sem conteúdo sensível ou credencial. Versionamento otimista em mutações e ações concorrentes.

## Entrega B — Uploads, R2 privado, preview e limpeza segura

- Usar binding R2 local/emulado exclusivo ou namespace segregado sob o bucket local existente, com prefixos/keys opacos exclusivos para galeria; **nenhuma URL direta pública do R2, `r2.dev` ou credencial R2 no frontend**. As duas instâncias Workers possuem bindings locais compatíveis sem acesso remoto.
- Reaproveitar validador seguro de imagem já implementado para presentes, extraindo função genérica se pertinente. Aceitar PNG/JPEG/WebP pela UX, converter/sanitizar antes do armazenamento quando necessário; no servidor conferir tipo real, assinatura, limite de bytes/dimensões, CRC/estrutura conforme tipo, metadados, proporção, tamanho e payload. Rejeitar SVG/HTML/arquivo malicioso ou muito grande, sem permitir corpo ilimitado. Normalizar EXIF/orientação quando aplicável e minimizar metadados identificáveis.
- Considerar fotos maiores que imagens de presentes: documentar limites separados, variantes/miniaturas ou redução de resolução e impacto em dispositivos móveis; preservar qualidade suficiente para visualização. Não criar dependência de processamento externo pago.
- Fluxo de upload em múltiplas etapas **fail-closed**: `STAGED` até R2 confirmar upload e D1 associar o objeto à fotografia; preview administrativo autorizado pode visualizar itens privados sem publicá-los; gestão de substituição/remoção/arquivamento e limpeza de objetos órfãos com retry seguro, consistente sob falhas parciais e disputas concorrentes.
- Requisição pública de mídia reconsulta D1 a cada acesso para conferir álbum/foto/evento/sessão. Foto não publicada, despublicada, apagada, pertencente a álbum privado ou restrição maior que a do portador: negar inclusive se URL de mídia foi obtida antes. Para PRIVATE, servir **somente pelo Worker administrativo após JWT validado**, nunca pelo endpoint de mídia pública.
- Toda foto INVITED deve usar autenticação por sessão de convite **efetivamente validada no D1**, incluindo expiração, revogação e rotação do token; mesmo depois do prazo RSVP de escrita, leitura da galeria ainda autorizada. **Sem filtragem por família**: qualquer grupo ativo de qualquer convite válido autorizado para o mesmo evento vê a galeria INVITED. Não aceitar ID de grupo enviado no browser como prova de acesso. Isolar RSVP do grupo.
- Cabeçalhos adequados (`Cache-Control: no-store` para dados/imagens privados ou INVITED e para controles sujeitos a revogação); evitar CDN/cache de versões antigas expondo conteúdo após redução de permissão. Cuidado com `ETag`, `304`, ranges, Service Workers e precache de conteúdo restrito. Não enviar dados privados ou URLs de fotos não autorizadas em HTML público, metadados ou erros.
- Revisar estratégia de expurgo/objetos órfãos da DEC-011; fotos reais e de terceiros não devem entrar nas fixtures nem em logs.

## Entrega C — APIs públicas com autorização por nível

- Criar namespace explicitamente roteado como `/api/gallery/*` no Worker público, com contratos versionáveis em `shared/gallery.ts`, paginação, limites, erros genéricos e validação de método/payload. Metadados públicos devem omitir propriedades administrativas, objetos privados e caminhos R2 internos. R2 só via Worker com checagem server-side.
- `PUBLIC`: consulta anônima de álbuns e itens efetivamente públicos; qualquer pessoa pode ver/baixar apenas a mídia pública.
- `INVITED`: ampliar consulta para itens efetivamente INVITED quando sessão válida; verificar em toda consulta, incluindo fetch direto da imagem; acesso RSVP independente do prazo de resposta.
- `PRIVATE`: não aparece em endpoints públicos nem para convidado; somente preview administrativo protegido por Access. Não revelar existência de fotos privadas em erros detalhados, IDs, listas, contagens ou paginação.
- A mesma sessão de convite é usada na página /galeria se disponível; quando ausente/expirada mostrar apenas conteúdo PUBLIC e indicação discreta de acesso adicional via convite, sem exposição de famílias. Se sessão for revogada durante a navegação, todas as requisições seguintes bloqueadas, e UI trata 403/404 com atualização segura.
- Endpoints `GET` não alteram dados; controles HTTP, URLs estáticas e roteamento continuam isolando o Worker admin e API pública.

## Entrega D — Painel administrativo funcional

- Nova seção `Galeria` no painel existente com seleção/criação/edição de álbuns (título, descrição, ordem, visibilidade, publicação); CRUD de fotos dentro de álbum (upload, substituir, excluir/ocultar, título, label, legenda, alt, ordem, visibilidade e publicação); confirmação para operações críticas. Controle de versão em chamadas API.
- Permitir reordenar itens por botões subir/descer e teclado (drag-and-drop opcional, nunca único modo), alterar ordem dos álbuns, e escolher layout provisório em `GallerySettings` pelo painel; mostrar mudanças imediatamente ao recarregar o site, sem build. Explicar visibilidade INVITED = **qualquer convite válido**, não um grupo específico. Preview PRIVATE acessível só após JWT.
- Seletores com publicação **desmarcada** por padrão e tratamento claro para combinação de permissões restritivas; visualização de “qual público poderá ver esta foto” como ajuda UX, nunca como fonte de autorização.
- API administrativa isolada no Worker admin, mantendo o gate de `authorize()` do Access antes de D1/R2, mais controle de origem/CSRF para escrita e limites de payload; não inserir `/api/admin` no Worker público.
- Auditar operações; consultas administrativas paginadas e protegidas, feedback de conflitos e erros, nenhuma configuração de dados reais de identidade em código.

## Entrega E — UI e testes de aceite

- Substituir placeholder `/galeria` por interface móvel com álbuns, itens e visualização ampliada acessível (teclado, `Escape`, focus trap se modal, textos alternativos). Lazy load e otimizações simples para redes móveis; escolher entre os layouts suportados de maneira funcional; não redesenhar marca nem escolher imagens definitivas.
- Criar fixtures **100% fictícias** com álbuns PUBLIC, INVITED, PRIVATE e fotos de todas as visibilidades; álbum e foto publicados e não publicados; dois grupos de convites válidos, um com prazo RSVP encerrado, convites revogados/expirados e um outro evento para teste de isolamento. Imagens geradas sinteticamente no teste.
- Testes automáticos CA-043–054, cobrindo ao menos:
  1. defaults: álbum e foto privados/não publicados, não consultáveis por URL pública;
  2. tabela completa de combinações de PUBLIC/INVITED/PRIVATE entre álbum e foto, incluindo flags published e evento encerrado;
  3. acesso INVITED por dois grupos válidos do evento, sem ACL por família; token expirado/revogado/rotacionado nega mídia antiga; RSVP fechado não impede leitura;
  4. tentativa de acesso por convite de outro evento e tentativa de ler RSVP de outro grupo é negada;
  5. rebaixamento de visibilidade, ocultação, exclusão e troca de imagem interrompem entrega e não persistem em cache;
  6. upload inválido/malicioso, imagem grande, sem autorização, metadados indevidos, URL R2 direta, falhas parciais D1/R2, concorrência e limpeza repetível;
  7. alterações de ordem/layout/títulos/alt/legenda refletem imediatamente no site sem novo build;
  8. controles administrativos sem JWT, JWT inválido e host alternativo negados antes de D1/R2;
  9. regressão integral de convites, RSVP, presentes/Pix, mensagens e IA.
- Playwright nas larguras 320/375/390/768/1280 px, orientação vertical/horizontal, Chromium/Firefox/WebKit, emulações Android/iOS e Edge quando disponível. Validar foco, teclado, toque e ausência de overflow; dispositivos físicos pendentes.
- Executar e reportar resultados **reais** de `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run build:admin`, `npm run test`, `npm run test:admin`, migration incremental local, seed/reset de fixtures, `git diff --check`. Sem números presumidos de testes.
- Documentar endpoints, configuração local de R2, esquema de permissões, presets provisórios, estratégias de cache, limpeza, migração `0005`, rollback e pendências de produção; não alegar pronta uma verificação real que não ocorreu.

## Não objetivos e restrições

- **Não criar recursos Cloudflare remotos, buckets R2 de produção, staging, DNS/rotas, secrets, deploy ou alterações no SDD ou `main`**; não abrir PR ou fazer merge automaticamente.
- Sem fotos dos noivos/convidados reais nas fixtures; fotos de menores e consentimento de imagem serão validados separadamente antes de publicação. Sem escolhas finais de design, paleta, álbuns reais ou presets definitivos.
- Preservar o caráter aprovado da galeria `INVITED` para todos os grupos com convite válido; **nunca** associar autorização a uma família específica nem reabrir DEC-006.
- Fluxos RSVP, Pix, mensagens, IA e autenticação precisam continuar funcionando. Não criar galeria aberta por `r2.dev` nem publicar arquivos por upload.
- Produção continua bloqueada até validação real de Access/Google/MFA, controles de borda, retenção/expurgo e revisão de imagens/autorizações.
- Se isolamento, revogação, consistência entre D1/R2 ou cache não puderem ser garantidos, relatar bloqueio/pendência explicitamente sem afirmar conclusão total.

## Relatório final esperado do Codex

Informar SHA do SDD; arquivos e migration criados; decisões de schema e URLs; tabela de visibilidade efetiva; testes e saídas reais; regressão completa; instruções de reprodução; limites de mídia e layout; pontos de atenção para R2 em produção/Cloudflare Access/privacidade; evidências de que não houve deploy. Entregar somente na branch `feature-gallery` para revisão humana. O futuro merge não será autorização de deploy.
