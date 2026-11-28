# UX-001 — Auditoria inicial de jornadas e arquitetura da informação

**Status:** diagnóstico documental inicial, baseado em leitura estática do SRC. **Sem alterações funcionais, visuais ou de backend.**
**Repositório:** `marcioulissescosta-tech/wedding-site-src`. **Baseline:** `main` commit `9cb39a9edd012d1b2e0ba9db0ce52ea570ff245d` (HANDOFF-020 integrado).
**Escopo:** nove rotas públicas, seis entradas principais da administração e subfluxos de cadastro, edição, consentimento, revisão, publicação e moderação. Refletir decisão UX no SDD **somente após aprovação**; este relatório não altera o SDD.

## 1. Método, evidência e limites

Esta primeira iteração é uma **auditoria heurística de código e arquitetura de informações**. Foram verificados `shared/publicRoutes.ts`, `shared/admin-pages.ts`, `src/PublicPages.tsx`, `src/rsvp/RsvpPanel.tsx`, `src/gifts/GiftsPanel.tsx`, `src/Gallery.tsx`, `src/GuestPhotos.tsx`, `src/Mural.tsx`, `src/EventExtras.tsx`, `admin/src/AdminApp.tsx`, `admin/src/SiteContentAdmin.tsx`, `admin/src/GuestsPage.tsx`, `admin/src/GiftsAdmin.tsx`, `admin/src/MessagesAdmin.tsx`, `admin/src/GalleryAdmin.tsx` e `admin/src/GuestPhotoQueue.tsx`.

**Informação de usuário:** foi relatada experiência muito confusa em Playlist/Dress-code, formulários em cascata, dificuldade de navegar com muitos itens e falta de clareza visual em jornadas públicas e administrativas. Esses relatos são evidência qualitativa de dificuldade real, não testes quantitativos.

**Limite importante:** esta auditoria **não executou a UI no navegador**, não capturou telas reais, não mediu contraste, acessibilidade por leitor de tela, tempos de tarefa ou taxa de sucesso. As hipóteses de fricção fora do padrão de edição de catálogo devem ser confirmadas no UX-002 por walkthroughs reais, capturas de desktop/mobile e, idealmente, usuários representativos. O inventário cobre **rotas registradas** e componentes de maior relevância, não assegura mapeamento exaustivo de cada estado de modal/erro.

### Classificação

- **P0 — Bloqueio de escala/operabilidade:** inviabiliza ou compromete fortemente o cenário declarado; corrigir antes do piloto real.
- **P1 — Alta fricção, exposição a erro ou perda de contexto:** redesign prioritário e teste de tarefa obrigatório.
- **P2 — Inconsistência de orientação, status, visualização ou refinamento:** incorporar ao design system e testes integrados.
- Classificar impacto UX **não equivale** a declarar vulnerabilidade de segurança ou bug funcional no código existente.

## 2. Inventário de navegação

**Público:** `/` (Início), `/nossa-historia` (Nossa história), `/evento` (O evento), `/hospedagem` (Hospedagem e FAQ), `/galeria` (álbuns e upload), `/presentes` (catálogo, declarações e PIX), `/mural` (mensagens e likes), `/privacidade` (informações e retiradas) e `/convite` (código de convite, grupo, RSVP). Acesso anônimo é limitado a `/`, `/convite` e `/privacidade`; as demais rotas são protegidas por convite (independentemente de decisões futuras de UX).

**Administração:** `/resumo`, `/conteudo`, `/convidados`, `/presentes`, `/mural`, `/galeria`. O componente `SiteContentAdmin` reúne sete unidades editoriais: home, história, evento, hospedagem, FAQ, playlist e dress-code. A galeria inclui fila de submissões dos convidados, mas **sem entrada independente no menu**. São seis áreas principais; há múltiplas suboperações em cada uma.

## 3. Achados priorizados e evidências

| ID | Impacto | Jornada | Evidência técnica e problema de interação | Direção recomendada |
|---|---|---|---|---|
| UX01 | **P0** | Admin → Playlist | `admin/src/SiteContentAdmin.tsx`: `Rows` renderiza `fieldset` para **cada** seção e música, com título, artista e botões subir/descer/remover. `shared/siteContent.ts` limita catálogo a **8 seções × 8 itens = 64 músicas** por coleção; incompatível com cenário relatado de **centenas** de músicas. | Separar **consulta (catálogo em linhas compactas)** da edição contextual; busca, filtros, gerenciamento por seção, paginação/virtualização, ações em lote/importação quando aprovadas. Redefinir limites/contrato no SDD antes de mudar dados. |
| UX02 | **P0** | Admin → Dress-code | O mesmo `Rows` aninha seções e cores, incluindo título/observações e comandos por cor. A edição em massa mostra todos os controles de uma vez. | Lista de categorias com número de cores; editar seção/cor sob demanda em painel lateral ou modal; manter acessibilidade por teclado e ordem explícita. |
| UX03 | **P1** | Admin → Conteúdo do site | `SiteContentAdmin`: escolha de evento, `Seção do site` e fluxo Salvar → Pré-visualizar → Aprovar/Publicar; Playlist e Dress-code ficam ocultos dentro de seletor genérico. | Navegação editorial perceptível (abas/subnavegação), status persistente de **Rascunho / Alterações não salvas / Publicado / Despublicado**, ações principais contextuais e confirmação clara. Preservar auditoria e revisão otimista. |
| UX04 | **P1** | Admin → Galeria | `admin/src/GalleryAdmin.tsx`: gestão de álbuns, lista de fotos com `details`, formulário de metadados, substituição de imagem, controles de visibilidade/publicação; `GuestPhotoQueue` acrescenta moderação na mesma área. | Separar **Álbuns e fotos** de **Moderação de envios** na subnavegação; tabela/lista filtrável com status; editor contextual e prévia isolada; ações perigosas claramente diferenciadas. |
| UX05 | **P1** | Admin → Convidados | `GuestsPage.tsx`: filtro, expansão de grupos, gestão de participantes, criação de convite, prazos, exportação e auditoria na mesma rota. Há lista/edit modal, mas a tarefa principal compete visualmente com formulários secundários. | Visão-padrão “Grupos e convites” com busca e status, detalhe de grupo; tarefas “Criar convite” e “Exportar” em fluxos guiados; separar prazo/auditoria em opções apropriadas. |
| UX06 | **P1** | Admin → Presentes | `GiftsAdmin.tsx`: CRUD, imagem, PIX, publicação, configurações e relatórios, várias forms e controles por contexto. | Separar catálogo, presente, parâmetros PIX e relatórios; status e confirmação visíveis; reduzir concorrência de ações na mesma tela. |
| UX07 | **P1** | Público → Convite/RSVP | `RsvpPanel.tsx` combina entrada por código, recuperação de sessão, grupo, pessoas e operações RSVP, com múltiplos estados. | Mapear estados explicitamente e testar um caminho de cada vez: abrir → reconhecer grupo → revisar vagas → confirmar → concluir. Status de confirmados e acompanhantes visível sem jargão técnico. |
| UX08 | **P1** | Público → Presentes/PIX | `GiftsPanel.tsx` alterna catálogo e detalhe, depois declaração e instruções de PIX; identificação pode ser por convite ou livre. | Etapas sem ambiguidade: escolher presente → identificação → mensagem opcional → obter/copiar PIX → confirmação do fluxo (sem sugerir validação de pagamento inexistente). |
| UX09 | **P1** | Público → Galeria colaborativa | `Gallery.tsx` cuida de navegação por álbum, `GuestPhotos.tsx` acrescenta seleção, consentimento, envio, resultado por arquivo, recibos e retirada em Privacidade. | Distinguir visualmente “Ver fotos” e “Enviar fotos”; progresso por arquivo, revisibilidade da seleção, aviso sobre moderação, instruções simples para guardar comprovante. Não ocultar ações essenciais em locais improváveis. |
| UX10 | **P1** | Admin → Moderação Mural/Galeria | `MessagesAdmin.tsx` e `GuestPhotoQueue.tsx` possuem fila, filtros e decisões; diferentes fluxos de rejeição/despublicação. | Padrões compartilhados de fila: Pendente, Publicado, Retirado/Rejeitado; prévia, motivo, estado, ações consistentes, prevenção de aprovação acidental. |
| UX11 | **P2** | Público → Evento/hospedagem | `EventExtras.tsx` usa `details/summary` fechado por padrão, busca lazy; FAQ também usa `details`. A forma é acessível em princípio, mas exige walkthrough para validar compreensão e descobribilidade. | Hierarquia e títulos autoexplicativos, expand/collapse legível, indicação de disponibilidade, estados vazios/erros/retry consistentes. |
| UX12 | **P2** | Público → Mural/história/home | `Mural.tsx` possui paginação e likes; páginas `PublicPages.tsx` contêm navegação e placeholders. | Avaliar busca/descoberta, instruções e aparência dos estados vazios, localização da ação principal e consistência da navegação entre páginas. |
| UX13 | **P1 transversal** | Todas as telas | Biblioteca de UI espalhada por `src/styles.css`, `admin/src` e componentes específicos. Os padrões de formulários, feedback, exclusão/retirada, loaders e layout não formam um contrato de experiência explícito. | Criar design system leve e padrões de interação (não só tokens de cor): navegação, listas, CRUD, drawers/dialogs, estados, notificações, confirmação, foco e mobile. |
| UX14 | **P1 transversal** | Publicação/editorial | Existe diferença técnica entre rascunho e versão publicada, bem como entre status de moderação e visibilidade. Misturar esses conceitos em botões genéricos prejudica legibilidade. | Modelo visual universal para **em edição / alterações pendentes / pronto para revisão / publicado / despublicado / retirado**, com textos e regras de ação coerentes. |

**Importante:** UX01/UX02 são diretamente demonstráveis pelo desenho do editor e pelo limite do modelo. Nos demais itens, as recomendações são hipóteses priorizadas para validação de navegação real, não afirmações de insucesso observado em teste.

## 4. Jornadas a observar no UX-002

| Persona | Tarefa | Evidência a registrar |
|---|---|---|
| Administrador | Cadastrar 100–300 músicas em quatro seções, encontrar uma música, editar artista, mover entre seções, salvar e publicar | Tempo, número de cliques/campos simultâneos, orientações, riscos de perda de alterações; **necessita decisão para elevar limite atual** |
| Administrador | Cadastrar cinco categorias de dress-code e reorganizar cores | Tempo, taxa de erro, clareza entre seção/item/versão pública |
| Administrador | Criar convite de grupo, editar nomes, consultar RSVP e exportar | Informação encontrada, navegação, erros, sucesso da tarefa |
| Administrador | Revisar 20 fotos enviadas e publicar apenas aprovadas | Filtros, comparação de imagens, estados, segurança das confirmações |
| Administrador | Criar um presente e publicar com imagem, sem confundir PIX com pagamento | Passos e compreensão |
| Convidado mobile | Abrir convite, revisar nominais e vagas, confirmar presença | Tarefa sem instrução, erros, tempo e clareza do resultado |
| Convidado mobile | Escolher presente, enviar mensagem opcional e copiar PIX | Compreensão de autorização/publicação e do que significa finalizar |
| Convidado mobile | Selecionar e enviar fotos, consentir, guardar comprovante | Controle de tamanho/formato, resultados parciais, acessibilidade |
| Convidado mobile | Encontrar local/horário e consultar playlist/dress-code | Descoberta dos blocos e entendimento de dados ainda não aprovados |
| Convidado | Retirar publicação por comprovante sem sessão ativa | Localizar formulário, comportamento neutro e confirmação compreensível |

## 5. Princípios para a próxima especificação

1. **Uma tarefa principal por contexto.** Tela de consulta primeiro; revelar edição conforme ação explícita. Painéis densos apenas quando úteis ao trabalho.
2. **Organização por objeto, não por formulário.** Uma música é uma linha compacta, não uma caixa completa; um álbum é uma coleção com estado; um convite abre um detalhe de grupo.
3. **Navegação visível e progressiva.** Informar onde o usuário está, o que pode fazer e o que mudou, com volta segura e busca.
4. **Estados operacionais explícitos.** Diferenciar versão pública, rascunho salvo, alterações locais, pendência de moderação e retirada; confirmar ações destrutivas.
5. **Escala legítima.** Projetar para centenas de músicas, dezenas de convidados e fotos; não aumentar limites de dados só na UI sem análise de validação, D1, payload, versionamento e concorrência.
6. **Mobile-first para convidados; produtividade responsiva para administração.** Admin pode explorar densidade de desktop, mas precisa funcionar em telas pequenas.
7. **Proteção persistente.** Não alterar autenticação Access, sessão por convite, autorização no Worker, gating DEC-010, R2 privado, consentimento, cotas, revisão otimista ou auditoria para tornar UI “mais simples”.
8. **Acessibilidade verificável.** Teclado e foco, rótulos, feedback/erros, leitores de tela, contraste medido, reduzido movimento, 320px; testar navegadores e dispositivos.
9. **Sem dados reais para protótipos.** Fixtures fictícias, consentimento desmarcado, e mensagens operacionais ainda não aprovadas não apresentadas como finais.

## 6. Backlog proposto (não aprovado como HANDOFF de implementação)

- **UX-002 — Arquitetura e protótipos:** aprovar navegação pública/admin, sitemap, wireframes das 10 jornadas, padrões de CRUD, estados e design system; especificar opção de escalabilidade da Playlist e versionamento.
- **UX-003 — Administração:** aplicar design system e reformular Playlist/Dress-code primeiro, depois Convidados, Galeria/Moderação, Presentes, Mural e CMS; cada área com testes de tarefa.
- **UX-004 — Público:** fluxo RSVP, Presentes, Galeria/Uploads, Evento, Mural, privacidade e navegação mobile; validando dados restritos e visualizações.
- **UX-005 — Homologação de jornada:** testes instrumentados de tarefas, mobile e desktop, regressão e orçamento de acessibilidade.
- **Operacional pré-beta paralelo:** performance real dos codecs WASM, expurgo DEC-011, texto de consentimento e atendimento a terceiros, migrações em cópia de base com backup; não confundir auditoria UX com autorização de deploy.

### Proposta de critérios de aceite UX (sujeitos a validação)

- Pelo menos **100 músicas cadastráveis e navegáveis sem renderizar todos os campos de edição**, com busca e edição individual; metas de capacidade e importação somente após aprovação de requisitos.
- Uma tarefa de edição deve expor **uma única ação primária claramente identificável** e sinalizar modificações não salvas, publicação anterior e confirmação explícita de publicar.
- Administrador consegue achar Playlist/Dress-code e iniciar cadastro **sem conhecer antecipadamente o seletor genérico do CMS**.
- Convidados executam os quatro fluxos críticos (RSVP, presente/PIX, fotos, retirada) em 320px e desktop sem perda de contexto nem vazamento de dados.
- Resultados de testes UX reportam **protocolo, cenários, número de participantes, tarefas, taxa de conclusão, erros e tempos observados**; não fabricar métricas ou alegar validação de usabilidade com Playwright apenas.

## 7. Próximas decisões e governança

**Agora:** revisar e aprovar/ajustar este diagnóstico inicial; confirmar prioridades e escopo das jornadas. **Depois:** UX-002 deverá produzir protótipos/wireframes e proposta objetiva de IA/design system, para aprovação antes de abrir handoff de código.

**Restrições desta branch:** documento exclusivamente. **Sem alteração em SRC funcional, sem PR/merge/deploy, sem Cloudflare remota e sem mudança do SDD.** Qualquer mudança em limites de negócio, APIs ou esquema requer decisão explícita no SDD e teste de regressão.


## 8. Decisão de processo — Contrato de Experiência antes do SDD e do Codex (28/11/2026)

**Contexto do usuário:** a aceitação formal de requisitos funcionais não impediu que componentes fossem desenvolvidos literalmente, porém sem um modelo explícito de navegabilidade, posição dos elementos, edição de dados e ações. A solução é tornar **o desenho de interação uma entrada obrigatória para especificação e desenvolvimento**; requisitos de backend e testes automatizados continuam necessários, mas não substituem essa camada.

**Ordem obrigatória dos próximos ciclos:**

```text
Auditoria UX-001 + mapa de jornadas
    ↓
UX-002A: padrões de navegação, layout, formulários e ações
    ↓
UX-002B: wireframes de cada tela + fluxos de estados + protótipos navegáveis
    ↓
Avaliação do usuário, walkthrough e revisões dos protótipos
    ↓ APROVAÇÃO EXPLÍCITA DO MODELO
Registro das decisões de UX no SDD (fluxos + critérios + imagens/links versionados)
    ↓ APROVAÇÃO DO SDD ATUALIZADO
HANDOFF do Codex referenciando versão exata do SDD e protótipos aprovados
    ↓
Implementação fiel (com revisão visual periódica e aceite em desktop/mobile)
    ↓
Homologação UX + regressão técnica → aprovação de merge / deploy separada
```

**Regra de bloqueio:** **não autorizar mudanças funcionais de UI via Codex sem protótipos e especificação de comportamento aprovados** para as jornadas afetadas. Não autorizar aprovação de UI baseada somente em typecheck, lint e Playwright funcional. Se houver incompatibilidade entre código, SDD e protótipo, **interromper a mudança e solicitar decisão**, sem improvisar layout ou comportamento. O protótipo é fonte de referência visual/interacional e o SDD é fonte formal dos critérios; o handoff deve referenciar **ambos por commit/versão imutável**. Ajustes cosméticos sem impacto de jornada podem seguir processo reduzido definido previamente.

### 8.1 Padrão obrigatório de navegabilidade (documentar e prototipar)

- **Mapa de navegação** separado para convidados e administração, com hierarquia de áreas, subáreas e objetos. Rotas, nomes, títulos, contexto atual, ação de voltar, menu ativo e breadcrumbs quando aplicáveis. Evitar áreas importantes escondidas em dropdown genérico sem indicação da estrutura.
- **Tarefas orientadas ao objeto:** consulta/lista → detalhe → ação; fluxos de múltiplas etapas devem indicar progresso, possibilidade de voltar, preservação e validação dos dados. O usuário deve saber **onde está, o que está fazendo, o que mudou e qual próximo passo**.
- **Transição de contexto:** comportamento ao mudar evento, seção, aba, filtro ou página com alterações pendentes; confirmação de descarte, retorno do foco, preservação/restauração de posição e filtros, paginação e URLs compartilháveis quando não contiverem informação sensível.
- **Convidados:** priorizar menu compacto, orientação progressiva e uma tarefa de cada vez em dispositivos móveis. **Admin:** navegação persistente por função, subnavegação contextual e produtividade em desktop sem tornar tarefas inviáveis no celular.
- **Estados completos de página:** inicial, carregando, vazio, erro, sem permissão, dados desatualizados, em edição, salvo, publicado, despublicado, aprovação pendente e sucesso. Não depender somente de toast transitório.

### 8.2 Padrão obrigatório de disposição dos elementos

Para **cada tipo de página**, apresentar modelo de layout em desktop, tablet e mobile, descrevendo:

1. Cabeçalho/identidade e menu principal; título e contexto atual (por exemplo, evento e seção); área de notificações e status.
2. **Barra de ações de página** posicionada de maneira consistente (por padrão, junto ao título ou imediatamente acima da lista). Diferenciar **ação primária**, ações secundárias e ações perigosas; não repetir controles sem necessidade.
3. **Ferramentas da lista** (busca, filtros, totalizadores, seleção, paginação) agrupadas acima da coleção; conteúdo em linhas ou cards conforme tarefa, não em formulários abertos para todos os registros.
4. **Detalhe/edição** apresentado somente após solicitação (drawer, modal ou página de detalhe, a decidir por caso) com rótulo, ajuda, validação e ações estáveis. Não usar `fieldset`/accordion como estratégia genérica para catálogos grandes.
5. **Informações secundárias** (ajuda, auditoria, opções avançadas) em regiões progressivas ou subáreas, sem competir com a tarefa primária.
6. Densidade responsiva, tamanhos mínimos de alvo de toque, ordem de tabulação, foco, rolagem, cabeçalhos fixos apenas se não ocultarem conteúdo, estados vazios e hierarquia tipográfica; contraste e zoom devem ser testados na interface renderizada.

**Posicionamento não pode ser deixado implícito:** cada wireframe deve indicar onde ficam navegação, filtros, lista, CTA principal, edição, cancelar/salvar, confirmação, mensagens e mudanças de status.

### 8.3 Padrão obrigatório de CRUD e edição de dados

- **Modo leitura versus modo edição** visivelmente distintos. Em listas volumosas, por padrão **somente a linha resumida**; editar um item por vez ou lote explicitamente escolhido.
- Novo item: `Adicionar` abre formulário contextual; campos obrigatórios, formato, ajuda, validação inline, erro associado ao campo e foco previsível.
- `Salvar rascunho` persiste dados sem publicar. `Pré-visualizar` mostra exatamente o que será exposto, com versão e origem. `Aprovar/Publicar` deve ser ação separada, com indicação clara do alcance. `Despublicar`, `Retirar` e `Excluir` têm resultados distintos e avisos específicos.
- **Mudanças não salvas**: indicador persistente, ação explícita de cancelar/descartar, confirmação ao navegar; em caso de conflito otimista, comparar e recuperar sem sobrescrever silenciosamente.
- **Escala:** busca/filtros, ordenação, paginação/virtualização e/ou importação onde especificados, com confirmação de lote e preservação de IDs. No caso Playlist, o limite atual **8×8** é incompatível com centenas de músicas; alteração de limite é **decisão funcional e de contrato D1/API** a ser aprovada em SDD, não mera correção CSS.
- Preservar a trilha de auditoria, validações de backend, segredos, consentimento, aprovação e segregação de acesso. Não representar uma operação incompleta como concluída.

### 8.4 Padrão obrigatório de ações: posição e comportamento

| Ação | Posição padrão proposta | Comportamento mínimo a prototipar |
|---|---|---|
| Criar/adicionar | Barra de ações da área/lista, posição consistente, destaque primário | Abre editor com contexto, sem expor todos os campos da lista |
| Buscar/filtrar | Imediatamente acima da coleção | Atualiza resultados, contagem e estado vazio; preservar filtro ao voltar |
| Editar | Menu contextual da linha/detalhe, alvo inequívoco | Abre edição do registro correto e mantém contexto |
| Salvar | Rodapé do editor, posição fixa visualmente quando útil e acessível | Validar, persistir, indicar sucesso/erro; sem publicar automaticamente |
| Cancelar | Próximo de Salvar | Descartar somente mediante confirmação quando houver alterações |
| Pré-visualizar | Barra editorial contextual | Mostrar snapshot/revisão específica, sem publicação |
| Publicar/aprovar | Barra editorial contextual, ação distinta de Salvar | Exigir confirmação explícita e indicar público afetado |
| Despublicar/rejeitar/retirar/excluir | Área de ações secundárias/perigosas do objeto | Estilo perigoso, confirmação proporcional e explicação das consequências |
| Reordenar | Ao lado do item e/ou modo de ordenação dedicado | Teclado e toque; deixar claro se ordem é rascunho e quando será publicada |
| Voltar/fechar | Cabeçalho do detalhe/editor | Retornar à origem mantendo filtros/foco/rolagem; proteger mudanças não salvas |
| Tentar novamente | Dentro do estado de falha, junto ao objeto | Retry idempotente e feedback, sem duplicar transações |

**Essas posições são a proposta inicial para UX-002, não uma decisão visual final.** Caso algum domínio necessite exceção, documentar a razão e obter aprovação no protótipo. Definir também ordem dos botões (Salvar/Cancelar), ícones + rótulos, estados desabilitados, loading, teclas Escape/Enter, confirmação e permissões.

### 8.5 Entregáveis obrigatórios do UX-002

- **Mapa navegável do site público e da administração** (sitemap/arquitetura de informação) com nome e agrupamento das áreas.
- **Biblioteca de padrões de interface** documentando layouts de página, cabeçalhos, subnavegação, listas/tabelas, paginação, formulários, editores, drawers/modais, ações primárias/segundárias/perigosas, estados, feedback e acessibilidade.
- **Wireframes de baixa fidelidade** para todas as nove rotas públicas e seis entradas administrativas, incluindo estados principais (lista, vazio, erro e edição). Em páginas complexas, subfluxos e componentes merecem wireframes específicos.
- **Protótipos navegáveis de fidelidade suficiente para avaliar comportamento** das jornadas críticas: Playlist com >100 itens fictícios, Dress-code, grupo/convite e RSVP, presentes e PIX, galeria e upload, moderação, retirada. Precisam demonstrar **interação e estados**, não somente imagens bonitas.
- **Comparativo antes/depois** das telas problemáticas, com comportamento de navegação, posição dos elementos e razão da decisão.
- **Matriz tela → componente → ação → estado → resultado → teste**. Cada ação deve ter localização, rótulo, permissão, validação, resultado esperado, fallback e efeito em publicação/auditoria.
- **Versões desktop (mín. 1280px), tablet (aprox. 768px) e mobile (320–390px)** com diferenciações explícitas. Protótipos devem permitir avaliar com teclado e foco quando viável e devem ser complementados por checklist acessível.
- **Revisão iterativa com o usuário**: apresentar os protótipos para inspeção e solicitações de ajuste. Alterações de UX voltam ao protótipo antes de mudar o SDD. Publicar registro de aprovação por tela/jornada e versão.
- **Guia de implementação para Codex**, incluindo componentes reutilizáveis, estados, posicionamento, interações, critérios visuais e capturas/wireframes aprovados, e os aspectos intocáveis (autorização, consentimento, revision, privacidade, fluxo Pix).
- **Testes de aceitação visuais e comportamentais**: screenshots em breakpoints acordados, verificações de estados, caminhada de tarefas completas, foco/teclado, sem regressão de CSS e de funcionalidades. Playwright é auxiliar; aceitação UX requer comparação visual e tarefa.

### 8.6 Critérios de aceite e checkpoints do processo

- **Gate A — UX-001 aceito:** inventário e problemas revistos; prioridades e fluxos críticos aprovados.
- **Gate B — Protótipos aceitos (UX-002):** cada tela principal e jornada crítica tem modelos desktop/mobile; cada ação possui localização e comportamento; estados vazios/erro/progresso/confirmação; simulação navegável; divergências e exceções anotadas.
- **Gate C — SDD aceito:** decisões do Gate B incorporadas em requisitos explícitos com links/imagens versionados e critérios verificáveis. Atualização passa por revisão formal no repositório de SDD.
- **Gate D — Handoff Codex:** checklist exige referência imutável do SDD e protótipo aprovado, mapa de componentes, restrições de negócio e critérios de UI; Codex não decide por conta própria padrões visuais ou fluxos sem referência.
- **Gate E — Revisão da implementação:** comparar visualmente tela por tela com protótipo; apresentar capturas e resultados de jornada com dados sintéticos; apontar qualquer desvio e corrigir antes do aceite técnico/merge; validar mobile e desktop.
- **Gate F — Deploy:** autorização separada, com critérios operacionais e privacidade atendidos. Merge de código não implica deploy.

**Situação desta adição:** registrada como **requisito de processo solicitado pelo usuário** e **proposta detalhada de padrões**; as escolhas específicas de layout, posição de botões e protótipos ainda requerem elaboração e validação no UX-002. Nenhum protótipo foi implicitamente aprovado por esta atualização.
