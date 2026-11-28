# HANDOFF-019 — Playlist e dress-code: CMS editorial independente e /evento expansível

**Status:** preparado para implementação local pelo Codex. **Branch obrigatória:** `feature-event-playlist-dresscode`, criada da **main SRC** `592868e8472fb4e86b92bc961587931635026ce6` (HANDOFF-018 integrado). **SDD oficial:** `marcioulissescosta-tech/wedding-site-sdd`, `main`, commit `0f7350083985ff7b80f03af003cd94de6e154de0`; ler SPEC-006 (seções **2–4**), RF-033/034, CA-095–098, DEC-028/029/035, DEC-019 e revisão de acesso de 25/11, SPEC-001/004. A SPEC-006 conserva `-PROPOSTA` no nome e cabeçalho antigo, mas foi **aprovada e integrada no SDD por PR #7**. `AGENTS.md` e convenções SRC prevalecem para fluxo de trabalho. **DEC-010 continua PENDENTE:** não alterar data/hora/local do casamento nem o gate de publicação de informações do evento.

**Objetivo da entrega:** permitir que os administradores cadastrem e publiquem **independentemente** duas coleções por evento — Playlist da festa (seções e faixas) e Dress-code (seções e cores) — pela página existente **Conteúdo do site**. Na página de convidados **/evento**, mostrar dois blocos **fechados por padrão**, que consultam listas publicadas **sob demanda ao expandir**. Dados privativos de evento nunca podem aparecer em APIs anônimas ou assets estáticos. Não implementar streaming, swatches de cores, redesign global, uploads de fotos (HANDOFF-020) ou mudanças no contador (HANDOFF-018).

## 1. Mecanismo existente: o que reutilizar

- `shared/siteContent.ts`: `contentSections`, `ContentBySection`, tipos `ContentDraft`, `ContentState`, `defaultContent`, limites de dados e nomes de seção.
- `worker/content/validation.ts`: `validatedContent`, `readStored`, validação server-side de JSON e texto com rejeição de markup/URLs inesperadas. Prolongar regras para novos formatos com limites de tamanho/quantidade **razoáveis e documentados**, sem impor categorias predefinidas.
- `worker/content/repository.ts` e `worker/content/admin.ts`: dados em `site_content` identificados por `(event_id, section)`, com draft, revision otimista, preview, publish, unpublish, remove e `site_content_audit`. **Preferência forte:** duas novas seções editoriais `playlist` e `dressCode` (ou identificadores coerentes com a arquitetura existente) no mesmo CMS, aproveitando o modelo D1 atual. **Não criar segunda fonte de verdade** nem fluxo paralelo de aprovação. Revisar constraint do banco de seções existentes; se exigir migration, fazer **aditiva e segura** para dados legados. Se a constraint existente admitir textos novos, justificar a ausência de migration.
- `admin/src/SiteContentAdmin.tsx`: seleção de evento, seletor de seção, rascunho, botões explícitos salvar/preview/publicar/despublicar, estados de erro, revisão e auditoria lazy. Acrescentar interface dentro desta página, sem criar rota administrativa nova ou modificar a navegação aprovada.
- `worker/content/public.ts`: `/api/content/site` somente home anônima; `/api/content/invited` é protegida por sessão, evento selecionado e publicação; `worker/public/index.ts` aplica `privateResponse`. **Não colocar novas listas no payload anônimo.** O endpoint privado para listas deve validar as mesmas premissas de sessão, evento selecionado e evento ativo. O backend **não pode liberar draft** por uma URL de leitura convidada.
- `src/PublicPages.tsx` define `EventPage`, hoje com `EventInformation` e link hospedagem. Incluir duas subseções abaixo das informações do evento, mantendo o fluxo existente. Não anexar controles de edição na área de convidados.

## 2. Playlist da festa — RF-033, DEC-028/035, CA-095/096

### Modelo editorial

- Coleção **por evento**, unidade de publicação `playlist`, independente do rascunho/aprovação da seção `event` e do `dressCode`.
- `PlaylistContent = { sections: PlaylistSection[] }`. Cada seção tem **ID interno estável e opaco**, título obrigatório, ordem explícita derivada da lista, e `tracks: PlaylistTrack[]`. O ID identifica a seção no editor, evita troca de estado ao reordenar e não é identidade pública secreta; pode ser gerado no browser por `crypto.randomUUID()` e validado no backend.
- Cada faixa tem **ID interno estável**, **título obrigatório**, **artista/intérprete textual** e ordem explícita dentro da seção. Não adicionar URL, áudio, vídeo, duração obrigatória, player, integração Spotify/YouTube ou arquivo MP3; o escopo aprovado é **somente título, artista e ordem**. Recomenda-se exigir artista não vazio ou permitir vazio de forma consistente; documentar qual opção foi aplicada e testar. Não inferir valores reais dos exemplos.
- Editor permite **adicionar, renomear, remover e reordenar** seções; dentro de cada seção, **adicionar, editar, remover e reordenar** faixas. Reordenação deve funcionar com teclado e botões, não só drag-and-drop; preservar IDs e dados ao mover. A remoção de seção elimina suas faixas **do rascunho** com confirmação apropriada de conteúdo aninhado, mas **não** altera a versão já publicada antes de um novo publish. Cada ação que altera draft mantém aviso de mudanças não salvas e protege contra perda acidental.
- Permitir catálogo vazio sem publicar informações fictícias; definir e testar comportamento: publicação de conteúdo vazio pode manter bloco fechado com “Ainda não há músicas publicadas” ou ser oculta, sem confundir ausência de publicação com lista publicada vazia. Preferir **mostrar bloco somente se a seção editorial estiver publicada**, e exibir mensagem vazia apenas quando publicada vazia, sempre apenas a convidados válidos.
- Admin: `Salvar rascunho` → `Pré-visualizar` → `Aprovar e publicar` (confirmação explícita), `Despublicar` e `Retirar conteúdo` conforme CMS atual. `version` otimista e trilha de auditoria com actor autenticado. Alterar `playlist` não altera `dressCode`, `event`, `home`, `story`, `lodging` ou `faq`.

### Exibição em /evento

- Subseção **“Playlist da festa”** em elemento `details/summary` ou comportamento equivalente acessível, **inicialmente recolhida**, abaixo das informações do evento.
- Ao **primeiro abrir**, buscar **apenas dados publicados** da Playlist para **o evento da sessão** e a seleção do site; não trazer faixas por antecipação na primeira carga de `/evento` ou na resposta genérica `/api/content/invited`. Escolher endpoint privado separado (`/api/content/invited/playlist` ou equivalente) com `GET` estrito, sem parâmetros de evento arbitrários, e cache `private, no-store`.
- Exibir seções na ordem definida, com faixas ordenadas, título/artista (quando preenchido). Sem controle de reprodução nem links externos. Estados de loading/erro com retry e publicação ausente; uma publicação retirada durante a sessão não pode continuar sendo entregue por novas requisições nem se manter em cache público. Se o usuário fecha e reabre, revalidar ou invalidar os dados conforme proteção em vigor; `pageshow`, `visibilitychange` e revogação devem limpar informações.
- A subseção é dependente apenas de sessão válida e publicação `playlist`. **Não exigir aprovação de data/local (DEC-010)** como pré-requisito para publicar Playlist. A própria página /evento exige convite, mas outros dados do evento podem permanecer “A definir”.

## 3. Dress-code — RF-034, DEC-029/035, CA-097/098

### Modelo editorial

- Coleção `DressCodeContent = { sections: DressSection[] }`, seção editorial independente de Playlist e Evento, por evento.
- Cada seção cadastrável livremente: **ID interno estável**, título obrigatório e **observação/orientação opcional**. Exemplos são informativos, **NÃO enum de código**: “Cores reservadas aos noivos”, “Cores reservadas aos padrinhos”, “Cores reservadas à mãe da noiva”, “Cores não permitidas” etc.; o sistema não deve criar categorias automaticamente nem decidir cores.
- Cada seção possui **cores/itens ordenáveis**, com **ID estável**, **nome de cor obrigatório** (ex.: “Azul-marinho”), **observações opcionais** por item e ordem explícita. O editor deve permitir adicionar/editar/remover/reordenar itens e seções com botões/teclado, preservando o conteúdo ao reorganizar. Textos validados no backend, comprimento razoável, sem HTML arbitrário.
- **Sem HEX obrigatório, seletor de cores, amostra gráfica, criação de paleta ou proibição automática de roupas.** A interface mostra apenas informações que os noivos registrarem no CMS. Regras sociais ou de vestimenta não podem ser inferidas pelo Codex.
- Rascunho, preview restrito, aprovação/publicação, unpublish, remove e auditoria independentes da Playlist. Mudanças não publicadas não afetam convidados. Verificar conflitos de versão, outro admin salvando, evento diferente e restauração após refresh.
- Sem informação publicada, não revelar seções/itens do draft a convidados, mesmo se conhecerem APIs/IDs.

### Exibição em /evento

- Bloco **“Dress-code”**, posicionado abaixo de Playlist, inicialmente **recolhido**. Ao expandir, buscar dados publicados por endpoint protegido separado (`/api/content/invited/dress-code` ou equivalente) e exibir seções/cores ordenadas, com observações legíveis e nomes textuais (não depender de cores visuais).
- Estados vazio/erro/retry, responsividade 320 px+, texto acessível, foco e toque. Revalidar autorização e evitar conteúdo despublicado preservado em UI/caches após eventos de navegação/visibilidade.

## 4. Contrato e segurança no Worker

1. Ler `worker/public/index.ts` e `worker/content/public.ts`; rotas da playlist/dress-code devem ser **incluídas explicitamente** no roteador antes do fallback de assets e não podem cair em `/api/content/site` (endpoint anônimo). Todas as leituras de convidados validam a sessão existente no backend (`sessionEvent`/`authorizedSession`), `site_content_selection`, `activeEvent` e `public_json`, `approved_at` não nulos, `removed_at` nulo. Nenhum `eventId` arbitrário fornecido pelo cliente seleciona o conteúdo.
2. Retornos autorizados contêm **só** o documento publicado da unidade editorial solicitada, validado a partir do JSON armazenado. Rascunho, revision, actor, ID interno de convite, dados RSVP e informações administrativas nunca retornam. Se edição/retirada ocorrer durante a sessão, a próxima consulta deve recusar/sinalizar ausência da publicação; não depender de revalidação somente no frontend.
3. Em chamadas sem sessão, de evento diferente, com convite expirado/rotacionado/revogado ou evento desligado, negar sem revelar conteúdo nem existência de playlist/dress-code. `GET` somente, queries inesperadas rejeitadas, `HEAD/POST/PATCH/DELETE` desautorizados. Respostas protegidas com `Cache-Control: private, no-store`, `X-Robots-Tag: noindex, nofollow, noarchive`, `Vary: Cookie, X-RSVP-Context`, `X-Frame-Options` se aplicado ao contrato existente, e sem assets R2/streaming.
4. API admin segue exclusivamente o Worker administrativo, validação Access JWT e allowlist atuais, proteção de Origin e body estrito, versionamento, preview privado, auditoria e feedback apropriado para revisão obsoleta. `event_id` editado na área admin está sempre autorizado/validado no backend; nunca usar evento da página pública para salvar.
5. Atenção ao banco existente: verificar esquema de `site_content`, constraints de `section`, formatos de audit/selection e compatibilidade com fixtures. Migrações, se necessárias, **aditivas** e com plano de rollback preservando as cinco seções atuais, mural, countdown e suas migrations. Não alterar aprovações de Pix, SSO ou fluxos do RSVP.

## 5. Critérios de aceite e testes

**CA-095**: Admin Conteúdo do site permite cadastrar/sequenciar seções e faixas, com título/artista/ordem, rascunho/preview/publish/unpublish e auditoria; a playlist não começa a tocar nem inclui URLs; mudanças não publicadas não aparecem; publicação não altera Dress-code ou seção Event.

**CA-096**: `/evento` com convite válido exibe Playlist inicialmente fechada; não faz fetch das faixas antes de expandir, nem inclui dados no HTML ou `/api/content/invited` genérico. Ao expandir carrega somente publicação do evento da sessão, ordenada; sem sessão, evento errado ou conteúdo em draft não obtém dados via API; ao despublicar, novas consultas ocultam conteúdo.

**CA-097**: Admin cadastra livremente as seções de Dress-code e itens de cor com observações e ordem, rascunho/preview/publish/unpublish, auditoria, sem categoria predefinida no banco; publicação independente da playlist e Evento.

**CA-098**: `/evento` exibe Dress-code inicialmente fechado, expansão faz fetch protegido e ordenado, com descrição por texto; não renderiza rascunhos, dados de outro evento nem conteúdo já despublicado após revalidação.

**Testes adicionais mandatórios:**
- Publicação cruzada: salvar playlist/dress em rascunho, publicar uma e provar que outra continua invisível; atualizar rascunho de playlist enquanto a publicação anterior segue visível; despublicar só uma.
- Ordem e integridade: múltiplas seções, múltiplas faixas/cores, empates de títulos, reordenação dentro/entre seções, remoção de seção com itens, IDs estáveis e conflito de versão, dois admins concorrentes.
- Segurança: sessão convidado válida após deadline RSVP (continua leitura), expiração/revogação/rotação de convite, evento desligado, seleção de outro evento, ID conhecido, request anônimo, método/query inválidos, draft não vazando em home/SEO/OG.
- UI: abrir/fechar/retentar, navegação direta em `/evento`, refresh/BFCache, carregamento sob demanda confirmado via interceptação de rede, conteúdos vazios, revisão administrativa e teclado/toque em largura de 320 px em Chromium/Firefox/WebKit/Edge e emulações Android/iOS disponíveis.
- Regressão: contador HANDOFF-018 e dados de evento aprovados (DEC-010 ainda pendente); Mural/Likes HANDOFF-017, Presentes/Pix, RSVP, Galeria, conteúdo CMS atual e admin navigation.
- Comandos: typecheck, lint, build, build:admin, testes públicos e admin, `demo:smoke`, `git diff --check`. Reportar números exatos e erros honestamente; não declarar testes executados se não forem.
- Demo local: criar **somente conteúdo sintético** e preservar o estado persistente D1/R2 dos noivos. O smoke deve comprovar publicação independente, leitura sob convite e ausência de dados privados em acesso anônimo. Não criar staging Cloudflare.

## 6. Restrições e handoff final

**Não implementar**: countdown novo, data/local definitivos do evento, streaming/Spotify, download de música, links externos, swatches/paleta visual, redesign integral, fotos de convidados, mudança de permissões públicas, mudanças em produção. **Não abrir PR, não dar merge, não fazer deploy, não tocar Cloudflare remota, não alterar main nem SDD.** O Codex trabalha **só na branch `feature-event-playlist-dresscode`** e commita localmente a implementação, usando D1/R2 emulado.

Entregar relatório contendo: branch e commit final; contratos e APIs públicos/admin; arquivos e migrations; estratégia de preservação do CMS e da independência de publicação; evidências dos CA-095–098, proteção de convites, testes locais executados, regressões, pendências e declaração explícita de que não houve PR/merge/deploy. **A revisão técnica precederá a abertura do PR e a aprovação explícita precederá qualquer merge.**
