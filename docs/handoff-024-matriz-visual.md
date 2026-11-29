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
| 024B · `/conteudo` | Seleção de evento/seção, editor, rascunho, prévia, publicação e despublicação, Playlist, Dress-code, capa, página inicial, história, evento, hospedagem, transporte e FAQ | Formulários em sequência. A usa área de trabalho com listas, ações fixas e drawer de edição, incluindo prévia do bloco. A capa tem composição e controles próprios. | A e Capa · pendente. Demais formulários editoriais sem HTML correspondente localizado |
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
