# HANDOFF-024 — Matriz de revisão visual administrativa

Base SRC `a0f4181465bc10aeb5d427db75f7544ecb47890d` (PR #25) e SDD `main` em `0fa01bb3920db4b37fea4c24fdfb82cc93d9bab6`. O inventário segue o HANDOFF-024, o protocolo de fidelidade e o adendo UX-002D. O escopo compartilhado cruza RF-010, CA-084 e UX-CA-001/010–012, com a homologação visual registrada separadamente dos testes funcionais.

## Referências originais

| Referência | Arquivo local | SHA-256 |
| --- | --- | --- |
| A | `Prototipos-UX-002-administracao-v06/01-Playlist-e-Dress-code-v02.html` | `ee07221330d56c1e3fc6b32bfe13b41894f31612376630b8cb394cfed49d2490` |
| B | `Prototipos-UX-002-administracao-v06/02-Convidados-e-Galeria-v03.html` | `d189ac024bca43c0a46c0316bf7403ec276b1b619fe8363100ee74f57faf6115` |
| C | `Prototipos-UX-002-administracao-v06/03-Presentes-e-Mural-v03.html` | `846cf46708ecc7ca25bfb2432000fb526fcb0ccbb8708cbe8d49bba9f3c30510` |
| Capa | `Prototipo-UX-002-publico-v02/Prototipo-Admin-Capa-Home-v01.html` | `a634ec8dd31065b508acb6a3466d4bdcfbca62b4e00c9f7d8feea3809dcb22f3` |

## Inventário antes da implementação

| Subentrega e rota | Telas, componentes e estados para comparação | Divergências observadas na base | Referência e situação inicial |
| --- | --- | --- | --- |
| 024A · estrutura compartilhada | Marca, menu em ordem, item atual, barra de contexto, título, navegação direta, histórico, faixa móvel e Sair | Cabeçalho horizontal claro com links quebráveis e título com escala fluida. B usa sidebar azul de 244 px, trilha de navegação, título Georgia 35 px e faixa móvel rolável. | B · priorizada nesta entrega |
| 024A · `/resumo` | Indicadores RSVP, subcontagens, carregamento e erro | O React exibe cinco indicadores. O botão Resumo de B abre “Área ainda não prototipada”. | BLOCKED — REFERÊNCIA AUSENTE para o conteúdo |
| 024B · `/conteudo` | Seleção de evento/seção, editor, rascunho, prévia, publicação e despublicação, Playlist, Dress-code, capa, página inicial, história, evento, hospedagem, transporte e FAQ | Formulários em sequência. A usa área de trabalho com listas, filtros, ações e drawer de edição do item. A capa tem composição e controles próprios. | A e Capa · PENDING-REVIEW para os estados comparados. Formulários editoriais sem HTML correspondente e gerenciamento visual das seções dos catálogos · BLOCKED |
| 024C · `/convidados` | Grupos e convites, participantes e RSVP, expiração, emissão de acesso, exportação, auditoria e paginação | Grupos expansíveis, edição em modal e auditoria recolhida. B organiza Grupos e convites, RSVP e participantes e Auditoria em abas com tabelas e drawers. | B · PENDING-REVIEW nos estados comparados. BLOCKED nos estados sem equivalente |
| 024D · `/presentes` | Catálogo, mídia, edição, publicação, exclusão, configuração Pix, QR e revisão por segunda identidade | Catálogo expansível e edição em modal. C organiza catálogo, configurações Pix e recados em subáreas, com drawer de trabalho. Os fluxos reais de acesso, aprovação dupla e registro de contribuições precisam de cenários próprios. | C · pendente |
| 024E · `/mural` | Recados, filtros, revisão de consentimento, publicação, revogação, moderação e prévia dos layouts | Seções com filtros e cartões. C propõe abas, ações agrupadas, drawer de revisão e prévia de apresentação. | C · PENDING-REVIEW nos estados comparados. BLOCKED nos estados sem referência |
| 024F · `/galeria` | Envios recebidos, fotos, álbuns, apresentação, upload, prévia privada e ações de moderação | Controles, listas e fila estão na mesma página. B usa abas Envios recebidos, Álbuns e fotos e Apresentação, tabela e drawer para detalhe. | B · PENDING-REVIEW nos estados comparados. BLOCKED nos estados sem referência |

Os PRs 024B–024F serão separados por área e devem usar como base a estrutura 024A depois de integrada com autorização. A matriz deve receber por linha o link do PR, capturas por estado e viewport, exceções e decisão da revisão visual. A variante B define a estrutura comum por conter o menu completo. Variantes editoriais específicas de A e C entram nas comparações das respectivas áreas.

## Evidências e limites do 024A

| Elemento | Protótipo B | React na base | React após 024A |
| --- | --- | --- | --- |
| Estrutura desktop | Grid `244px minmax(0, 1fr)`, sidebar `#112e48`, padding `27px 15px` | Cabeçalho horizontal sobre fundo marfim | Grid, largura, fundo e espaçamentos de B |
| Marca e navegação | Georgia 25 px, botões verticais, estado atual azul `#295d7d`, ícones junto aos rótulos | Marca de 1,3 rem, links sublinhados e quebráveis | Marca e realce de B, ícones decorativos e links reais com `aria-current` |
| Contexto e conteúdo | Barra branca `16px 28px`, trilha de 13 px, fundo `#f5f7f9`, conteúdo até 1330 px com padding de 31 px | Sem trilha, conteúdo limitado a 68 rem | Barra, trilha e dimensões de B |
| Título | Georgia regular, 35 px no desktop e 30 px no mobile | `clamp(2rem, 5vw, 3.4rem)` | Tamanho e posição reproduzidos. Playwright compara as coordenadas do título nas quatro larguras |
| Navbar móvel | Faixa rolável a partir de 850 px, marca em linha própria até 540 px | Links quebram em várias linhas | Mesmos pontos de quebra e faixa rolável, com teste de overflow no documento |

**Navegação e estrutura compartilhada — PENDING-REVIEW. Resumo — BLOCKED para fidelidade do conteúdo.**

- [Antes (ZIP)](evidence/handoff-024a-antes.zip) e [depois (ZIP)](evidence/handoff-024a-depois.zip), com PNGs do protótipo à esquerda e React à direita. Cada ZIP contém pares e montagens de Convidados e Galeria em 320×780, 390×844, 768×1024 e 1440×900, além de quatro capturas do Resumo em React.
- [Comparação móvel](evidence/handoff-024a-convidados-390x844.png) e [comparação desktop](evidence/handoff-024a-convidados-1440x900.png) para revisão direta. As imagens comparam navegação, barra de contexto, título e fundo. Os módulos internos ficam mascarados para esta etapa e deverão ser comparados nos PRs próprios.
- O HTML original é servido em loopback e verificado pelo SHA-256. Na captura, seu selo recebe o mesmo texto de dados fictícios usado pelo React. O selo existente só aparece no modo `demo-local`. O texto da sessão autenticada ocupa a linha contextual acima do título no React. O link Sair permanece depois de Galeria para fazer logout real via Access, conforme CA-084. A referência não possui esse link. Links mantêm foco visível e área de toque de pelo menos 44 px.
- Os indicadores e os estados do Resumo existente foram preservados. Suas capturas servem como registro do React enquanto o HTML aprovado correspondente estiver ausente. A homologação visual do 024A permanece pendente de revisão das capturas e, para o conteúdo do Resumo, da referência original.
- O cenário usa a identidade administrativa A e os registros fictícios do seed, com D1/R2 emulados em um diretório isolado. A validação não usa dados da demo persistente.

Para reproduzir o depois no Windows, rode na raiz do SRC com o Node e o Chromium Playwright instalados:

```powershell
$reference = 'C:/Users/marci/Downloads/Prototipos-UX-002-administracao-v06/02-Convidados-e-Galeria-v03.html'
node scripts/demo/compare-ux-024a.ts $reference depois
```

Para reproduzir o antes, use uma cópia de trabalho na base SRC com o script de comparação e passe `antes`. Os PNGs ficam em `.wrangler/handoff-024a-visual/<etapa>`. Compare manualmente a barra lateral, o item ativo, a tipografia, o contexto e a faixa móvel. Role a faixa até Galeria e Sair e verifique teclado/toque, foco ao navegar, acesso direto e histórico.

Para revisão interativa na branch do PR, use `npm.cmd run demo:start`. Se a demo já estiver rodando com um build anterior, `npm.cmd run demo:restart` aplica o build desta branch e conserva o estado. Abra o roteiro exibido por `npm.cmd run demo:status` e selecione o Operador A.

## Validação local 024A

| Comando | Resultado |
| --- | --- |
| `npm.cmd run typecheck` e `npm.cmd run lint` | Passaram |
| `npm.cmd run build` e `npm.cmd run build:admin` | Passaram |
| `npm.cmd run test` | 159 passaram |
| `npm.cmd run test:admin` | 58 passaram |
| `npm.cmd run test:admin -- navigation.browser.spec.ts --no-deps` | 5 passaram com as larguras adicionais de 375 e 1280 px |
| `npm.cmd run demo:smoke` | 21 etapas concluídas em Chromium headless |
| `git diff --check` | Passou |

As regressões Playwright cobriram Chromium, Firefox, WebKit e emulações Android e iOS. As comparações de imagem foram geradas em Chromium. O smoke validou Access sintético, migrations locais 0001–0012, persistência no reinício isolado, RSVP, Pix, privacidade, moderação e fluxos editoriais da base.

## Evidências e limites do 024B

Base SRC `266390b34eff756f817d57c5743499e1b0a00eb8` (PR #26) e SDD oficial `0fa01bb3920db4b37fea4c24fdfb82cc93d9bab6`. Critérios do handoff UX-CA-001/010/011/012, além de RF-010, RF-012, RNF-004 e RNF-011.

| Elemento e estado | Referência aprovada | Antes no React | Alteração ou pendência |
| --- | --- | --- | --- |
| Playlist e Dress-code, lista com itens e busca vazia | A define título Georgia 34/29 px, contexto e indicadores com três colunas, superfície branca de raio 13 px, tabela de quatro colunas e linhas empilhadas até 620 px | Formulários abertos em sequência, sem busca, filtro ou paginação de itens | Lista, filtro, busca, paginação e ações por item. Contexto usa o evento e as revisões do CMS. PENDING-REVIEW |
| Playlist e Dress-code, edição de item | A contém drawer lateral branco de até 510 px, cabeçalho e rodapé e campos por tipo de item | Campos editáveis em todas as linhas | Drawer nativo acessível, com foco ao abrir e restaurado ao fechar. Aplicar atualiza o rascunho em memória. PENDING-REVIEW |
| Playlist e Dress-code, edição e ordem de seções | A contém CSS e JavaScript que referenciam controles e drawer de seção sem os respectivos elementos no HTML publicado | Títulos, notas, ordem e remoção operáveis em fieldsets | Controles funcionais de gerenciamento agrupados junto à lista. Aparência da edição de seção · BLOCKED — REFERÊNCIA AUSENTE |
| Playlist e Dress-code, prévia | A usa diálogo de até 1060 px com enquadramento ilustrativo de O evento e bloco em expansão | Prévia inline ao fim do formulário | Diálogo e composição contextual, com o componente real dos itens. Dados lidos da revisão salva pelo endpoint protegido. PENDING-REVIEW |
| Home, foto com rascunho | Capa define painéis de 340 px + coluna flexível, separados por 28 px, empilhados até 760 px, com prévia de 430/500 px | Upload intercalado com os campos de texto, foto em prévia inline | Painéis de edição da foto e composição lado a lado, com revisão persistida, alt e consentimento. PENDING-REVIEW |
| Home, campos editoriais, Nossa história, O evento, Hospedagem/transporte e FAQ | Nenhum HTML administrativo correspondente localizado | Formulários com operações do CMS | Apresentação funcional preservada. Hospedagem e FAQ agrupados sob O evento na seleção. BLOCKED — REFERÊNCIA AUSENTE |
| Confirmações de publicação e retirada, erro de rede, auditoria e concorrência | Há simulações de confirmação em A. Fluxos de falha, auditoria e conflitos carecem de referência visual correspondente | Confirmação, mensagens do backend e auditoria protegida | Fluxos do CMS e diálogos reais preservados. Testes funcionais cobrem as transições. PENDING-REVIEW para o fluxo simulado, BLOCKED para os estados sem referência |

**Diferenças para revisão.** A navegação externa corresponde ao 024A. A edição real mantém a seleção de evento e seção, confirmação explícita, revisão salva, autorização para mídia, exclusão do item e retirada de conteúdo. A aprovação continua condicionada à prévia da mesma revisão. O protótipo da capa tem um controle de recorte que muda só a simulação. A posição vertical na Home existente é fixa em 44% e o contrato não tem campo para edição desse valor. A prévia da capa segue a composição do protótipo administrativo, com a posição fixa da imagem, e é protegida pelo Access. A capa pública usa sua própria estrutura e proporção. A opção fictícia de restaurar exemplo é representada no produto pela ação de descartar mudanças locais.

**Como as comparações foram geradas.** O script verifica o SHA-256 dos HTMLs originais. No HTML A servido em loopback foram acrescentados elementos ocultos para evitar a falha de inicialização provocada pelas referências a IDs ausentes. Nenhum componente inserido aparece na referência. Os itens fictícios e a ordem são lidos do seed D1 e injetados na referência por evento de teste. A imagem geométrica da capa é a mesma em ambos os lados. Os recortes isolam a área editorial da navegação compartilhada. Toda a execução usa Workers locais e estado de D1/R2 separado da demo persistente.

- [Antes (ZIP, 60 PNGs)](evidence/handoff-024b-antes.zip) e [depois (ZIP, 120 PNGs)](evidence/handoff-024b-depois.zip). Cada montagem tem HTML à esquerda e React à direita, em 320×780, 390×844, 768×1024 e 1440×900. O depois inclui confirmações de publicação e busca sem resultados. Antes da subentrega não havia drawer nem busca para os catálogos.
- [Lista no desktop](evidence/handoff-024b-playlist-1440x900.png) e [drawer no celular](evidence/handoff-024b-editor-390x844.png).

Para reproduzir localmente com as dependências e o Chromium Playwright instalados:

```powershell
$catalogo = 'C:/Users/marci/Downloads/Prototipos-UX-002-administracao-v06/01-Playlist-e-Dress-code-v02.html'
$capa = 'C:/Users/marci/Downloads/Prototipo-UX-002-publico-v02/Prototipo-Admin-Capa-Home-v01.html'
node scripts/demo/compare-ux-024b.ts $catalogo $capa depois
```

Use o mesmo script numa cópia da base SRC e passe `antes` para a referência inicial. Para revisão no navegador, use o roteiro de `npm.cmd run demo:status` após `demo:start` ou `demo:restart` na branch do PR. Acesse **Operador A → Conteúdo do site** e selecione o evento e a seção a revisar.

### Validação local 024B

| Validação | Resultado |
| --- | --- |
| `npm.cmd run typecheck`, `npm.cmd run lint` e `git diff --check` | Passaram |
| `npm.cmd run build` e `npm.cmd run build:admin` | Passaram |
| `npm.cmd run test` | 159 testes passaram |
| `npm.cmd run test:admin -- --workers=4 --retries=1` | 58 testes passaram sem precisar de retries na execução final |
| `npm.cmd run demo:smoke` | 21 etapas passaram com D1/R2 emulados |

Uma execução anterior da suíte administrativa falhou no teste existente de moderação do Mural. O teste passou na execução final sem alteração do Mural. As regressões cobriram autorização e privacidade, revisão concorrente com duas identidades Access sintéticas, preservação de snapshots publicados, auditoria, independência dos catálogos, cancelamento, reordenação, retorno de foco e operação com teclado/toque em Chromium, Firefox, WebKit e emulações Android/iOS.

## Inventário do 024C

Base SRC `64902d18a1157871557a74d53aef916416c94349` (PR #27), SDD `0fa01bb3920db4b37fea4c24fdfb82cc93d9bab6`, referência B com SHA-256 verificado. Regras relevantes de RF-009/010/026, SPEC-002/004, CA-014–023, CA-038–042, CA-062–066, CA-072–079, CA-084 e UX-CA-006/007/012.

| Área | HTML original | React na base | Correção prevista |
| --- | --- | --- | --- |
| Organização | Abas Grupos e convites, RSVP e participantes e Auditoria, faixa contextual e quatro métricas | Seções empilhadas na mesma página | Abas com estado no histórico, contexto e indicadores proporcionais ao conjunto carregado |
| Grupos | Superfície branca com borda `#dce4e9`, raio 12 px, tabela de quatro colunas, filtro em faixa e selo de estado | Botões para expandir e formulário de pesquisa em painel separado | Tabela, pesquisa e estados com a composição B; preservar Expirado, distinto de Pendente |
| RSVP | Tabela com cinco colunas e busca, com selos e linhas rotuladas em até 540 px | Participantes só no grupo expandido | Aba com tabela e seleção explícita do grupo; consulta do participante continua restrita ao grupo solicitado |
| Detalhe, novo grupo e edição | Drawer branco de até 540 px, título Georgia 28 px e rodapé | Expansão inline e modais centrais | Drawer acessível com acesso sob demanda e formulários existentes |
| Auditoria | Aba com título, contexto e um texto conceitual. Sem registros ou filtros implementados | Registros reais paginados por cursor, inicialmente fechados | Aba com carregamento sob demanda; visual dos registros reais sem referência |
| Operações sensíveis | Criação e edição simplificadas, mensagem individual simulada. Sem credencial real, edição de RSVP, expiração, rotação, revogação ou CSV | Fluxos autorizados existentes | Preservar operações. Registrar como referência ausente os estados sem equivalente no HTML |

### Resultado visual 024C

| Estado | React após o 024C | Classificação |
| --- | --- | --- |
| Grupos, pesquisa, filtros e vazio | Aba de tabela com oito linhas por página, cartões de situação e filtros roláveis. Em até 540 px, as linhas apresentam rótulos por célula. O filtro de Estado vem do backend. As contagens dos filtros descrevem a página carregada e os pendentes representam pessoas | PENDING-REVIEW |
| Detalhe, edição e novo convite | Drawers brancos de até 540 px. Os campos de fuso, expiração, capacidade e cadastro de participantes existentes entram na composição aprovada. O detalhe só carrega participantes quando aberto. Os botões de Fechar, Escape e Cancelar preservam os formulários e restauram o foco | PENDING-REVIEW. Estados específicos de conflito, revogação, rotação, criação de credenciais e data/fuso são BLOCKED — REFERÊNCIA AUSENTE |
| RSVP e participantes | Tabela global, uma linha por participante, com busca unificada por participante ou grupo. Os indicadores mostram os totais antes dos filtros e a lista é paginada no servidor. Ações reais de edição e exclusão ficam na linha. O preparo manual de mensagens continua disponível na emissão do link e do código do grupo | PENDING-REVIEW para a lista. Drawer real de edição/substituição · BLOCKED — REFERÊNCIA AUSENTE |
| Auditoria | A aba monta a consulta protegida sob demanda. Mantém filtros de origem e grupo, paginação por cursor e registros reais. O HTML apresenta somente a mensagem conceitual | PENDING-REVIEW para a estrutura da aba. Resultados e filtros · BLOCKED — REFERÊNCIA AUSENTE |
| Prazo e exportação | A aba RSVP e participantes oferece **Exportar Respostas** no topo. O download contém a tabela completa após confirmação. O formulário de prazo foi removido da aba | BLOCKED — REFERÊNCIA AUSENTE para aspectos visuais |

A comparação mantém a estrutura compartilhada do 024A e mostra todo o conteúdo interno de cada estado. O HTML original tem códigos ilustrativos na lista, gera nomes genéricos no detalhe e simula envio no RSVP. O produto mostra somente os metadados permitidos pela API e mantém link, token e código válidos na janela de emissão. Para a comparação foram usados os mesmos grupos, totais, participantes, tipos e estados do D1 sintético na tabela. Os detalhes do HTML geram seus próprios nomes e estados ilustrativos a partir dos totais, e o controle de paginação de grupos representa apenas os registros da fixture inseridos no HTML. A primeira captura registra a lista legada de 25 por página.

- [Antes, 48 PNGs](evidence/handoff-024c-antes.zip) e [depois, 100 PNGs](evidence/handoff-024c-depois.zip), com capturas individuais e montagens do HTML à esquerda e React à direita em 320×780, 390×844, 768×1024 e 1440×900. O drawer real de edição de participante também foi capturado individualmente. Os ZIPs contêm apenas PNGs.
- [Listagem no desktop](evidence/handoff-024c-grupos-1440x900.png) e [detalhe no celular](evidence/handoff-024c-detalhe-390x844.png).

```powershell
$referencia = 'C:/Users/marci/Downloads/Prototipos-UX-002-administracao-v06/02-Convidados-e-Galeria-v03.html'
node scripts/demo/compare-ux-024c.ts $referencia depois
```

O script valida o SHA-256 e só usa loopback e dados fictícios, com D1/R2 isolados da demonstração persistente. Para rever interativamente, execute `npm.cmd run demo:start` ou `npm.cmd run demo:restart` na branch do PR. No roteiro de `npm.cmd run demo:status`, abra Painel como Operador A e acesse Convidados.

### Validação local 024C

| Comando | Resultado |
| --- | --- |
| `npm.cmd run typecheck` e `npm.cmd run lint` | Passaram |
| `npm.cmd run build` e `npm.cmd run build:admin` | Passaram |
| `npm.cmd run test` | 159 testes passaram |
| `npm.cmd run test:admin -- --workers=4 --retries=1` | 58 testes passaram na execução final, sem retries |
| `npm.cmd run demo:smoke` | 21 etapas passaram com Access sintético e D1/R2 emulados |
| `git diff --check` | Passou |

A regressão verificou acesso autorizado e recusado, criação e edição de grupo, expiração em fuso explícito, conflito de versão, edições do RSVP, capacidade, revogação e rotação, escopo de grupo, auditoria, CSV, foco e navegação por histórico. A suíte cobre Chromium, Firefox, WebKit e emulações de Android e iOS. Nenhum contrato de API ou migração foi alterado.

### Correção da lista global de RSVP

Na primeira versão do PR, a aba exigia escolher um grupo antes de carregar a tabela. O protótipo abre com participantes de todos os grupos. A correção remove o seletor e mostra a lista paginada de oito em oito. **Buscar participante ou grupo** aplica a pesquisa aos dois campos, em conjunto com os filtros de situação do protótipo. A aba de grupos continua com seu próprio filtro. A exportação mantém o escopo escolhido nos seus respectivos controles.

O endpoint adicional `GET /api/admin/participants` usa a proteção Access existente, respeita retenção e exclusão de participantes, entrega apenas a página solicitada e calcula os totais no D1. As operações de alteração continuam nos endpoints existentes de cada grupo. Não há migração.

[Comparações atualizadas de RSVP](evidence/handoff-024c-rsvp.zip) em 320×780, 390×844, 768×1024 e 1440×900, para a lista inicial e a busca por grupo. O ZIP contém apenas PNGs fictícios. Use o modo `rsvp` de `compare-ux-024c.ts` para reproduzir. Estas capturas substituem a comparação da aba RSVP no pacote inicial do 024C.

Validação da correção com typecheck, lint, ambos os builds, 159 testes públicos, 59 administrativos, 21 etapas do smoke local e `git diff --check`. A demo foi reiniciada com seu estado persistente.

### Exportação de respostas

A aba RSVP e participantes termina na tabela e na paginação. A ação **Exportar Respostas** fica no topo. Após a confirmação, baixa `respostas-rsvp.html` com todos os participantes, independente da página, da busca e dos filtros da tela. O arquivo usa a ordem e as quatro colunas de dados da tabela, com os selos de situação e sem ações interativas. Pode ser aberto no navegador e impresso.

O endpoint adicional `POST /api/admin/export-table` exige Access, origem válida, corpo vazio (objeto JSON) e registra a exportação na auditoria existente. Ele respeita a retenção e a remoção de participantes. Os contratos de prazo e CSV existentes continuam disponíveis no backend.

## HANDOFF-024D — Administração de Presentes e Pix

Base SRC `1c1f823b0ba0c1f3fefc65fa3f0d1f366568b0f1`. SDD `880ddc537c3bbec2d0840740423fe6bfb96bceeb`. Referência visual `03-Presentes-e-Mural-v03.html` com SHA-256 `846cf46708ecc7ca25bfb2432000fb526fcb0ccbb8708cbe8d49bba9f3c30510`. [Contrato de tela e inventário das ações](handoff-024d-contrato-presentes.md).

| Estado | Antes | Depois | Classificação |
| --- | --- | --- | --- |
| Catálogo, busca, estados de publicação e página | Formulário de criação aberto e lista de grupos expansíveis | Duas abas de Presentes, indicadores, tabela de seis colunas, pesquisa, filtros com contagens, página de nove itens e reordenação | PENDING-REVIEW |
| Novo presente e edição | Criação inline e edição em modal central | Drawer lateral com seções de dados, imagem e Pix, prévia local da imagem e ações de publicação no detalhe | PENDING-REVIEW |
| Pix configurado, pendente e suspenso | Resumo e QR na expansão, formulário recolhido no modal | Estado visível no catálogo, configuração e QR protegido na seção Pix do drawer, fluxo real de proposta, segunda identidade e revogação | PENDING-REVIEW para a seção de edição. Aprovação, revogação, rejeição, suspensão e substituição reais · BLOCKED — REFERÊNCIA AUSENTE |
| Recados e revisão | Cartões com contribuições e auditoria ao final do catálogo, moderação em Mural | Aba de cinco colunas, busca por recado, pessoa ou presente, sete filtros e drawer de revisão com confirmação de moderação | PENDING-REVIEW |
| Contribuições sem recado, auditoria e limpeza | Blocos abertos e controle de limpeza fora do editor | Controles contextuais nos cabeçalhos com drawers e consultas sob demanda | BLOCKED — REFERÊNCIA AUSENTE |

### Exceções visuais e operacionais

- O HTML v0.3 combina regras móveis que cortam as colunas essenciais. Em até 540 px, o React aplica rótulos por célula e deixa visíveis valor, publicação e ações. A interface preserva o cabeçalho compartilhado com a indicação de sessão autenticada. Textos exclusivos da simulação do HTML ficam na referência original.
- O editor usa operações versionadas independentes para dados, ordem, imagem, proposta Pix e publicação. A criação habilita os demais controles após salvar o registro. O HTML simula um salvamento conjunto, upload de QR bancário e autorização sem uma segunda sessão. O sistema real valida o material e gera o QR pelo backend. O uso de link bancário continua bloqueado enquanto a verificação externa estiver pendente.
- O catálogo mostra recados e **Comprados** separadamente. Comprados segue contando declarações simbólicas, incluindo contribuições sem recado. O nome e o conteúdo das mensagens ficam no painel protegido pelo Access. A autorização pública continua limitada à inicial e depende de consentimento válido e moderação.
- O protótipo não representa as políticas de erro e concorrência, o histórico administrativo ou a prévia R2 protegida. Os dados fictícios da comparação refletem os estados equivalentes, e essas diferenças ficam sujeitas a revisão.

### Comparações Playwright

- [Antes, 48 PNGs](evidence/handoff-024d-antes.zip) e [depois, 120 PNGs](evidence/handoff-024d-depois.zip). Cada ZIP contém somente capturas do protótipo, React e montagem lado a lado. Viewports de 320×780, 390×844, 768×1024 e 1440×900.
- [Catálogo no desktop](evidence/handoff-024d-catalogo-1440x900.png) e [editor no celular](evidence/handoff-024d-editor-390x844.png).

```powershell
$referencia = 'C:/Users/marci/Downloads/Prototipos-UX-002-administracao-v06/03-Presentes-e-Mural-v03.html'
node scripts/demo/compare-ux-024d.ts $referencia depois
```

O script verifica o hash e usa D1/R2 emulados com dados fictícios, em diretórios isolados da demo persistente. Para rever no navegador, execute `npm.cmd run demo:start` na branch e use os atalhos de Operador A e Operador B apresentados em `npm.cmd run demo:status`. O QR e os códigos da demo são de simulação. A comparação automatizada coleta evidências. A homologação visual depende da revisão das capturas.

### Validação local 024D

| Comando | Resultado |
| --- | --- |
| `npm.cmd run typecheck` e `npm.cmd run lint` | Passaram |
| `npm.cmd run build` e `npm.cmd run build:admin` | Passaram |
| `npm.cmd run test` | 159 testes passaram |
| `npm.cmd run test:admin -- --workers=4 --retries=1 --reporter=dot` | 61 testes passaram na rodada final, sem retries |
| `npm.cmd run demo:smoke` | 21 etapas passaram com Access sintético e D1/R2 emulados |
| `git diff --check` | Passou |

Os testes cobrem CA-024, CA-080–084 e CA-062–066 no escopo de Presentes. Incluem acesso negado, consulta paginada, filtragem, reordenação concorrente, criação, edição, publicação, arquivamento, prévia de imagem protegida, consentimento e revogação. O smoke exercita duas identidades, QR simulado, substituição e suspensão após alteração de preço. Uma execução intermediária teve falha intermitente na prévia do layout do Mural em WebKit, que passou no retry e na rodada final.

Contratos aditivos sob `/api/admin/gifts`. `GET /catalog` retorna paginação, filtros e resumos de Pix sem material bancário. `GET /catalog/metrics` alimenta os indicadores de Recados. `GET /:id` carrega o editor e `GET /positions` oferece referências do mesmo evento. `PATCH /:id/position` valida as duas versões, atualiza a ordem numa instrução D1 e registra auditoria. `GET /messages` aceita busca e a visão opcional `view=reports`. Os endpoints de mutação Pix e moderação continuam com os contratos anteriores. Esta entrega não exige migração D1.

## HANDOFF-024E — Administração do Mural

Base SRC `2b62382cce4ec059a47c067457d8c86c413d013c` (PR #29), SDD `880ddc537c3bbec2d0840740423fe6bfb96bceeb`. A referência C v0.3 foi verificada com SHA-256 `846cf46708ecc7ca25bfb2432000fb526fcb0ccbb8708cbe8d49bba9f3c30510`. [Contrato de tela registrado antes da implementação](handoff-024e-contrato-mural.md).

| Estado | Antes | Depois e exceções | Classificação |
| --- | --- | --- | --- |
| Moderação inicial | Rascunho, seletor de filtro e cartões na mesma página, filtro inicial de fila | Abas independentes com histórico, quatro indicadores, tabela de cinco colunas, filtro inicial Todos e ação Revisar. O cabeçalho compartilhado mantém o contexto de sessão, e o lembrete exclusivo do protótipo ficou no HTML | PENDING-REVIEW |
| Filtros, busca, paginação e vazio | Seletor sem busca textual, páginas de 25 | Campo único, sete chips com contagens globais, resultado e total calculados no D1, páginas de nove. Até 570 px as células são rotuladas e ficam inteiras, pois a combinação de CSS da referência corta células. Nos casos de erro e carregamento são usados avisos reais | PENDING-REVIEW. Erro e carregamento · BLOCKED — REFERÊNCIA AUSENTE |
| Revisão pendente, privada, aprovada e decisão | Conteúdo e botões expostos diretamente nos cartões | Drawer de até 500 px, confirmação explícita e retorno à fila. A rejeição de uma mensagem já aprovada segue disponível conforme o Worker. Só um registro elegível pode receber Aprovar. O protótipo simula a decisão; no React a operação é auditada | PENDING-REVIEW |
| Revogação, autorização e concorrência | Estado de retirada e respostas do backend existentes | Drawer informa retirada e oculta decisões. Versão, consentimento e Access são revalidados na escrita. O Worker público preserva a elegibilidade por convite e evento | BLOCKED — REFERÊNCIA AUSENTE. Revogação registrada em capturas individuais do React |
| Apresentação e confirmação | Editor acima da fila, prévia inline | Aba própria com atalhos nos locais do HTML, rascunho e publicado separados e confirmação de publicação. A seleção obrigatória de evento e a proteção de alterações locais permanecem no fluxo real | PENDING-REVIEW. Seleção de evento, descarte e conflito · BLOCKED — REFERÊNCIA AUSENTE |
| Prévia dos três layouts | Lista real inline | Drawer com a moldura marfim do HTML. O React monta o componente público de cada estilo com recados elegíveis, iniciais e contagens reais da fixture. A maquete do HTML mantém a mesma apresentação interna nos três estilos e exibe nome completo e 12 curtidas fixas | Moldura PENDING-REVIEW. Representações reais Cards, Balões, Quotes e exemplo vazio · BLOCKED — REFERÊNCIA AUSENTE |

As novas consultas são aditivas sob `GET /api/admin/gifts/messages`. `view=mural` devolve página, total de resultados, contagens globais e elegibilidade de aprovação. `view=metrics` retorna apenas os totais usados na aba de apresentação. Escritas, auditoria, rotas públicas, Likes, componentes públicos e schema D1 seguem os contratos existentes.

### Evidências Playwright

Comparações com Chromium em **320×780, 390×844, 768×1024 e 1440×900**. Cada montagem mostra HTML à esquerda e React à direita. A mesma fixture local traz um recado privado, um pendente e um aprovado. O cenário de revogação usa um comprovante sintético temporário no fluxo de privacidade.

- [Antes — 48 PNGs](evidence/handoff-024e-antes.zip) e [depois — 148 PNGs](evidence/handoff-024e-depois.zip), com manifestos de data, versão, fixture e estados. O conjunto anterior representa a base. O conjunto posterior foi capturado no commit de código `a184b3dee85f13fa91e77b66c1b5cf46b180706a`. A revisão seguinte acrescenta somente documentação e imagens.
- [Moderação em desktop](evidence/handoff-024e-moderacao-1440x900.png) e [drawer de revisão no celular](evidence/handoff-024e-revisar-pendente-390x844.png).

```powershell
$referencia = 'C:/Users/marci/Downloads/Prototipos-UX-002-administracao-v06/03-Presentes-e-Mural-v03.html'
node scripts/demo/compare-ux-024e.ts $referencia depois
```

Para rever interativamente, execute `npm.cmd run demo:start` na raiz do SRC e acesse **Operador A → Mural** pelos atalhos de `npm.cmd run demo:status`. O script de comparação e a validação integrada usam D1/R2 emulados e isolados da demo persistente. A homologação visual depende da revisão das imagens.

A comparação preliminar encontrou sobreposição entre o aviso de rascunho salvo e o atalho superior de prévia em desktop. O aviso passou a ficar abaixo da linha de ação. A regressão testa o atalho após salvar em 768 px. As capturas publicadas foram geradas após a correção.

### Validação local 024E

| Verificação | Resultado |
| --- | --- |
| `npm.cmd run typecheck`, `npm.cmd run lint`, `git diff --check` | Passaram |
| `npm.cmd run build` e `npm.cmd run build:admin` | Passaram |
| `npm.cmd run test -- --reporter=dot` | 159 testes passaram |
| `npm.cmd run test:admin -- --workers=4 --retries=1 --reporter=dot` | 61 testes passaram |
| `npm.cmd run demo:smoke` | 21 etapas passaram |

CA-084 e CA-088–092 foram exercitados por testes de Access, lista e paginação protegidas, aprovação e despublicação, retirada de consentimento, concorrência entre duas identidades sintéticas, auditoria, rascunho versus publicação e Like por convite. O smoke usa a própria tela para moderar e publicar o layout e verifica o resultado na sessão de convidado, antes e depois da retirada.

## HANDOFF-024F — Administração da Galeria

Base SRC `e1a5e8fed9daa6b99b7b847066e78a6b941dd587` (PR #30), SDD `880ddc537c3bbec2d0840740423fe6bfb96bceeb`. Referência B v0.3 verificada com SHA-256 `d189ac024bca43c0a46c0316bf7403ec276b1b619fe8363100ee74f57faf6115`. [Contrato e inventário de tela anteriores à implementação](handoff-024f-contrato-galeria.md).

| Estado | Antes | Depois e exceções | Classificação |
| --- | --- | --- | --- |
| Galeria e Envios recebidos | Álbuns, configuração e cartões de envios empilhados. A fila abre nos pendentes | Abas com URLs e histórico, resumo do evento, quatro indicadores, abertura em Todos, busca por título e filtros server-side. A tabela de quatro colunas segue o HTML, com oito resultados por página. O seletor de evento e os chips de retirada e exclusão correspondem a operações reais | PENDING-REVIEW para a estrutura. Retirada, exclusão, erro e auditoria · BLOCKED — REFERÊNCIA AUSENTE |
| Revisar e publicar envio | Expansão inline com controles de aprovação | Drawer de 540 px, título Georgia de 28 px, fatos, imagem, alt e legenda. A miniatura privada é ampliável. Título, visibilidade e exclusão refletem os contratos existentes. A confirmação de aprovação e o estado Aprovada estão capturados. O indicador Publicadas conta fotos efetivamente elegíveis, inclusive quando a aprovação por si só ainda deixa o álbum oculto | PENDING-REVIEW para revisão e aprovação. Ampliação, exclusão e estados reais sem equivalente · BLOCKED — REFERÊNCIA AUSENTE |
| Álbuns | Cartões com criação inline | Aba com título, quantidade de fotos, estado, ação Abrir álbum, busca, filtros e páginas de oito. O cadastro usa drawer com as ações no rodapé. Descrição e ordem têm campos reais além do título ilustrado no HTML | PENDING-REVIEW para lista, busca e moldura dos drawers |
| Álbum e edição de foto | Gerenciamento inline com expansões | Resumo Fotos/Estado/Tipo no drawer do álbum. Edição de metadados, upload, ordem e visibilidade continuam funcionais. Fotos Enviadas mantém restrições próprias e link para a fila | Resumo PENDING-REVIEW. Edição de foto, visibilidade, upload, arquivamento e estados de publicação reais · BLOCKED — REFERÊNCIA AUSENTE |
| Apresentação | Configuração abaixo dos álbuns | Aba própria com Grade, Mosaico, Carrossel e opção de rótulos. A prévia reutiliza o renderizador dos presets do site e usa até 12 imagens do primeiro álbum elegível do evento. A leitura e cada imagem revalidam a elegibilidade e exigem Access. Salvar aplica apenas as configurações do evento selecionado | Moldura PENDING-REVIEW. Controles, presets e prévia · BLOCKED — REFERÊNCIA AUSENTE |

As consultas filtradas e paginadas são aditivas sob `/api/admin/gallery`. A prévia usa o mesmo predicado de elegibilidade do site dos convidados, com entrega de mídia separada sob Access. A edição continua usando versionamento e os endpoints de mutação existentes. O estado Aprovada na fila representa a decisão de moderação. A exposição aos convidados depende também da publicação e das permissões do álbum e da foto. A entrega dispensa migração D1.

### Evidências Playwright

Quatro viewports, **320×780, 390×844, 768×1024 e 1440×900**. O HTML recebe metadados da mesma fixture fictícia usada no React, que inclui um upload sintético pelo fluxo oficial. As montagens mostram o HTML à esquerda. Estados sem referência são registrados individualmente em React.

- [Antes — 60 imagens](evidence/handoff-024f-antes.zip) e [depois — 128 imagens](evidence/handoff-024f-depois.zip). Os arquivos contêm apenas PNGs e manifestos. O antes representa a base. O depois usa o commit de código `46da5a665c2071dab1b664a58446e672fd1c15d9`, com a mesma implementação do HEAD que inclui as evidências.
- [Fila no desktop](evidence/handoff-024f-envios-1440x900.png) e [revisão no celular](evidence/handoff-024f-revisar-envio-390x844.png).

```powershell
$referencia = 'C:/Users/marci/Downloads/Prototipos-UX-002-administracao-v06/02-Convidados-e-Galeria-v03.html'
node scripts/demo/compare-ux-024f.ts $referencia depois
```

Para revisão interativa, use `npm.cmd run demo:start` e acesse **Operador A → Galeria** pelo roteiro de `npm.cmd run demo:status`. A comparação automatizada e o smoke usam D1/R2 isolados da demo persistente. A homologação visual permanece pendente.

### Validação local 024F

| Verificação | Resultado |
| --- | --- |
| `npm.cmd run typecheck`, `npm.cmd run lint`, `git diff --check` | Passaram |
| `npm.cmd run build` e `npm.cmd run build:admin` | Passaram |
| `npm.cmd run test -- --reporter=dot` | 159 testes passaram |
| `npm.cmd run test:admin -- --workers=4 --retries=1 --reporter=dot` | 61 testes passaram |
| `npm.cmd run demo:smoke` | 21 etapas passaram |

A regressão cobre CA-043–054, CA-084 e CA-099–105 no escopo, incluindo consultas bloqueadas sem Access, prévia por evento, isolamento de mídia, visibilidade combinada, upload concorrente, confirmação e publicação. O smoke modera pelo drawer e verifica a retirada por comprovante na galeria de convidados e na fila administrativa.
