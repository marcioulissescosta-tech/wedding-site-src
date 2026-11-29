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
| 024C · `/convidados` | Grupos e convites, participantes e RSVP, expiração, emissão de acesso, exportação, auditoria e paginação | Grupos expansíveis, edição em modal e auditoria recolhida. B organiza Grupos e convites, RSVP e participantes e Auditoria em abas com tabelas e drawers. | B · pendente |
| 024D · `/presentes` | Catálogo, mídia, edição, publicação, exclusão, configuração Pix, QR e revisão por segunda identidade | Catálogo expansível e edição em modal. C organiza catálogo, configurações Pix e recados em subáreas, com drawer de trabalho. Os fluxos reais de acesso, aprovação dupla e registro de contribuições precisam de cenários próprios. | C · pendente |
| 024E · `/mural` | Recados, filtros, revisão de consentimento, publicação, revogação, moderação e prévia dos layouts | Seções com filtros e cartões. C propõe abas, ações agrupadas, drawer de revisão e prévia de apresentação. | C · pendente |
| 024F · `/galeria` | Envios recebidos, fotos, álbuns, apresentação, upload, prévia privada e ações de moderação | Controles, listas e fila estão na mesma página. B usa abas Envios recebidos, Álbuns e fotos e Apresentação, tabela e drawer para detalhe. | B · pendente |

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
