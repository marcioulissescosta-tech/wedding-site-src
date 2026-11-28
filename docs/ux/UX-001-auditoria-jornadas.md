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
