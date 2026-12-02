# HANDOFF-025B — Matriz inicial da auditoria administrativa

Auditoria de 01/12/2026. Base administrativa SRC `8dc59c0ef5e2338264e817a9864930c0500613ed`. SDD `main` em `880ddc537c3bbec2d0840740423fe6bfb96bceeb`. O adendo 024C rege Convidados/RSVP. A rodada inventaria a interface e propõe a ordem dos PRs. A avaliação visual cabe aos noivos, separada das validações funcionais (RF-010/012/026, RNF-004/011, CA-084 e UX-CA-011/012).

## Referências e evidências

| Referência | HTML original | SHA-256 |
| --- | --- | --- |
| A | `Prototipos-UX-002-administracao-v06/01-Playlist-e-Dress-code-v02.html` | `ee07221330d56c1e3fc6b32bfe13b41894f31612376630b8cb394cfed49d2490` |
| B | `Prototipos-UX-002-administracao-v06/02-Convidados-e-Galeria-v03.html` | `d189ac024bca43c0a46c0316bf7403ec276b1b619fe8363100ee74f57faf6115` |
| C | `Prototipos-UX-002-administracao-v06/03-Presentes-e-Mural-v03.html` | `846cf46708ecc7ca25bfb2432000fb526fcb0ccbb8708cbe8d49bba9f3c30510` |
| Capa | `Prototipo-UX-002-publico-v02/Prototipo-Admin-Capa-Home-v01.html` | `a634ec8dd31065b508acb6a3466d4bdcfbca62b4e00c9f7d8feea3809dcb22f3` |

[Matriz histórica 024A–F](handoff-024-matriz-visual.md) e [inventário integrado](handoff-025-inventario.md). A recaptura local dos scripts 024A–F usa Chromium em 320×780, 390×844, 768×1024 e 1440×900, Operador A e D1/R2 de demonstração isolados. Os comparadores conferem os hashes e gravam em `.wrangler/handoff-024*-visual/depois`. Os scripts e argumentos estão na matriz 024. As imagens locais desta inspeção são diagnósticas. Cada PR de correção deverá publicar os pares do seu próprio HEAD, com fixture, estado e manifesto.

## Matriz por área

| Área e estado | Estado atual e referência | Divergência ou exceção | Prioridade e risco | Plano de correção |
| --- | --- | --- | --- | --- |
| Navegação compartilhada | **PENDING-REVIEW**, B, `AdminApp` e estrutura de `AdminPage`. Barra lateral, trilha, título e faixa móvel reproduzidos em Convidados e Galeria. | Trilha e selo usam contexto e ambiente reais. “Sair” e a faixa horizontal continuam alcançáveis por teclado, mas a última ação fica fora da primeira área visível em celular. | P1. Mudança compartilhada pode deslocar todas as áreas ou prejudicar foco e logout. | Revalidar posição, foco e descoberta da faixa rolável. Preservar ordem, realce e logout real do Access. |
| Resumo | B fornece a moldura. Cinco indicadores de RSVP do React permanecem operáveis. **BLOCKED — REFERÊNCIA AUSENTE** para indicadores, subcontagens, indisponibilidade e vazio. | B exibe “Área ainda não prototipada” onde o React mostra os cinco indicadores. | P2. Alteração por inferência pode alterar totais e leitura das vagas. | Solicitar referência aprovada para o conteúdo e conservar a regressão funcional do resumo nesta etapa. |
| Conteúdo do site, Playlist/Dress-code e capa | **PENDING-REVIEW**, A/Capa, `SiteContentAdmin` e `EditorialCatalog`. Lista, filtros, busca vazia, edição, confirmação e prévia recapturados. | Em 390 px o cabeçalho do drawer da Playlist termina mais abaixo e desloca o aviso e primeiros campos. A prévia da capa usa posição fixa, diferente do recorte simulado. | P1. Alteração visual pode afetar foco inicial, proteção de edição e prévia de revisão. | Equalizar divisores, espaçamento e ações do drawer. Conservar a separação de rascunho e publicação. Tratar crop apenas após aprovação de contrato próprio. |
| Conteúdo do site, editores sem maquete | **BLOCKED — REFERÊNCIA AUSENTE** para campos textuais de Home, História, Evento, Hospedagem/FAQ, gerenciamento visual de seções e recuperação de conflito. | A menciona gerenciamento de seções, porém faltam controles HTML completos. | P2. Reorganização sem referência pode induzir perda de rascunho ou publicação indevida. | Inventariar requisitos dos estados ausentes e manter as operações e sua validação. |
| Convidados, Grupos e convites | **PENDING-REVIEW**, B + adendo. Lista, busca, filtros, novo convite, detalhe e edição foram confrontados. | Texto de contexto e rótulos de estado refletem operações reais. Em 390 px algumas abas/filtros estão em faixa rolável. | P1. Mudanças podem duplicar busca ou expor acesso de convite. | Comparar espaçamentos e acesso às ações finais por teclado e toque. Preservar busca independente e cuidado com credenciais no material de revisão. |
| RSVP, respostas e auditoria | **PENDING-REVIEW** para moldura e tabela, B + adendo. React mostra uma linha por participante de todos os grupos com busca única, filtros e exportação no topo. | “Exportar Respostas” e “Editar/Excluir” substituem as ações simuladas por decisão C-024C-04/05. Em 390 px a cópia real encurta o cabeçalho da tabela. Exportação HTML completa, prazo em fluxo próprio, auditoria real, rotação e falhas ficam **BLOCKED — REFERÊNCIA AUSENTE** na aparência desses estados. | P0. Escopo da exportação, auditoria e credenciais podem regredir. | Corrigir somente deslocamentos de layout. Cobrir C-CA-01–08, sem reintroduzir seletor de grupo, bloco de prazo, exportação ao rodapé ou dados fora do escopo. |
| Presentes, Catálogo e Recados | **PENDING-REVIEW**, C e `GiftsAdmin`. Lista, filtro, rascunhos, novo/edição, recados e drawer de detalhe. | A maquete usa dados e ações simuladas. React mantém critérios e estado real de contribuição, imagem e publicação, com avisos adicionais. | P1. Alterar o contexto das ações pode levar a editar presente ou recado incorreto. | Ajustar espaçamento dos grupos de campos e separar operações reais das simulações na fixture. Verificar navegação de volta preservando filtros. |
| Presentes, Pix | **PENDING-REVIEW** para o contexto visual de C; configurações publicadas com QR, simulação, duas identidades, rejeição/revogação e conflitos financeiros completos **BLOCKED — REFERÊNCIA AUSENTE**. | Em 390 px o formulário real tem QR e confirmação explícita empilhados, enquanto C mostra a proposta de cadastro e instruções. A comparação é parcial. | P0. Risco de confundir proposta com Pix publicado ou relaxar segregação. | Rever hierarquia dos estados reais sem alterar valor, confirmação, segregação, auditoria nem política de fallback. Solicitar referência completa. |
| Mural, moderação | **PENDING-REVIEW**, C e `MessagesAdmin`. Fila, busca, revisão pendente/aprovada/privada e confirmação recapturadas. | Controles reais dependem de consentimento. Estados retirada, recusa de acesso e concorrência **BLOCKED — REFERÊNCIA AUSENTE**. | P0. Qualquer mudança pode sugerir publicação de mensagem inelegível. | Rever densidade e agrupamento do drawer mantendo elegibilidade, versões e transições. |
| Mural, apresentação e prévia | **FAIL** para aderência da prévia Cards à página pública atual. C documenta a moldura. `MuralPresentationAdmin` usa `MuralEntries` sem a variante editorial publicada no PR #36. | Cards na prévia mantém painel creme, corpo corrente e assinatura descritiva, enquanto a página pública usa cartão branco, citação Georgia e assinatura editorial. C simula o corpo dos três presets. Balões/Quotes completos ficam **BLOCKED — REFERÊNCIA AUSENTE**. | P0. A equipe pode publicar um layout diferente do que viu na prévia. | Reusar apresentação editorial de Cards na prévia protegida, mantendo separação rascunho/publicado, sem ações públicas de reação nem nome completo. |
| Galeria, Envios recebidos | **PENDING-REVIEW**, B, fila, detalhe privado, aprovação e confirmação. | A captura posterior de Álbuns passou a ter “Moderação atualizada” e métrica de publicação diferente da referência depois de exercitar o fluxo. Comparar por snapshot equivalente antes de atribuir deslocamento à aparência. | P1. Misturar estados de moderação pode esconder vazamento de mídia ou distorcer contagens. | Comparar abertura em um contexto limpo e capturar confirmação/retorno separadamente. Preservar mídia autorizada. |
| Galeria, Álbuns e Apresentação | **PENDING-REVIEW** para moldura, busca, novo álbum, álbum e abas. Editor efetivo de foto, upload, visibilidade, reordenação, arquivamento, auditoria, limpeza e presets com prévia real **BLOCKED — REFERÊNCIA AUSENTE**. | B apresenta texto conceitual de layout. React tem dropdown de evento e operações protegidas adicionais, que aumentam a área superior e o rodapé em mobile. | P1. Alterações podem publicar mídia privada ou perder contexto do álbum. | Comparar abas e navegação; separar as capturas dos estados efetivamente equivalentes. Solicitar referência para fluxos completos. |
| Drawers, confirmação e foco | **PENDING-REVIEW** nos pares A/B/C com ação simulada equivalente. `Dialog` centraliza foco e fechamento. | Chamadas destrutivas e financeiras exigem confirmação real. Conflitos, erro de Access, confirmação de exportar e logout **BLOCKED — REFERÊNCIA AUSENTE**. | P1. Uma consolidação ampla pode retirar foco de retorno ou reduzir avisos necessários. | Rever tokens e espaçamento no PR da área. Regredir Escape, toque, ordem do foco, confirmação e cancelamento em cada ação. |

## Divisão proposta

1. **025B.1 — Mural**, começando pela divergência da prévia Cards. Depois, revisar fila e drawer da mesma área.
2. **025B.2 — Convidados e RSVP**, com escopo definido pelo adendo 024C e exportação coberta ponta a ponta.
3. **025B.3 — Presentes e Pix**, com capturas específicas de proposta e estado publicado, incluindo duas identidades.
4. **025B.4 — Galeria**, com fixture congelada em cada transição e verificações de mídia.
5. **025B.5 — Conteúdo do site**, focado nos estados que possuem referência.
6. **025B.6 — Navegação e Resumo**, com mudanças compartilhadas isoladas e referência aprovada do Resumo como pré-requisito para alterar seus indicadores.

Cada PR deve manter alterações de interface na sua área, citar a decisão que rege cada ação, exercitar estados comparáveis nas quatro resoluções e registrar explicitamente os estados sem referência. Qualquer alteração compartilhada exige regressão das demais áreas. O HANDOFF-025C consolida evidências depois da homologação das áreas aplicáveis.

## Revisão na base integrada do PR #38

Esta revisão parte de `02e30204d62f6a772431981ca67164f51a84aed6`. As diferenças em relação à base da auditoria original estão na moldura pública, em testes e em documentação. As telas administrativas e os renderizadores dos recados examinados na matriz continuam os mesmos. O inventário acima foi recuperado do commit `6fd3c2b3ea97f0cdc60e3c78af893336083a042f`.

Foram conferidos o HANDOFF-025, o protocolo de fidelidade e o adendo 024C no SDD, assim como a [matriz 024A–F](handoff-024-matriz-visual.md), os contratos de [Presentes/Pix](handoff-024d-contrato-presentes.md), [Mural](handoff-024e-contrato-mural.md) e [Galeria](handoff-024f-contrato-galeria.md) e o [inventário integrado](handoff-025-inventario.md). No RSVP, as correções do adendo prevalecem para escopo, busca, ações por participante e exportação, inclusive quando a demonstração B usa outras ações.

### Componentes e evidências por divergência

Os links abaixo permitem revisar o material histórico e localizar o código na base integrada. Esses pares documentam os estados comparados no 024. A recaptura de diagnóstico citada acima serve para localizar diferenças. O aceite visual de cada correção dependerá de comparações do HEAD do respectivo PR.

| Área | Componente React na base | Evidência e alcance |
| --- | --- | --- |
| Navegação compartilhada e Resumo | [AdminApp, AdminPage e SummaryPage](../admin/src/AdminApp.tsx) | [024A, pares da moldura e captura do Resumo](evidence/handoff-024a-depois.zip). Usar o B para conferir trilha, item ativo e faixa de navegação. Os cinco indicadores do Resumo são registro funcional do React. |
| Conteúdo do site | [SiteContentAdmin](../admin/src/SiteContentAdmin.tsx) e [EditorialCatalog](../admin/src/EditorialCatalog.tsx) | [Drawer de edição em 390 px](evidence/handoff-024b-editor-390x844.png) e [pares de Playlist, Dress-code e capa](evidence/handoff-024b-depois.zip). Conferir altura do cabeçalho, alinhamento dos campos e rodapé nas referências A e Capa. Crop e editores sem HTML permanecem bloqueados para homologação específica. |
| Convidados e RSVP | [GuestsPage](../admin/src/GuestsPage.tsx), [GuestDrawer](../admin/src/GuestPresentation.tsx) e [formulários](../admin/src/forms.tsx) | [024C, grupos, abas e drawers](evidence/handoff-024c-depois.zip) e [pares da revisão da lista global de RSVP](evidence/handoff-024c-rsvp.zip). Conferir tabela e navegação com B e usar C-024C-01–10 para a semântica das ações. Exportação operacional e auditoria real têm aceite visual bloqueado. |
| Presentes, Pix e Recados | [GiftsAdmin](../admin/src/GiftsAdmin.tsx) | [024D, catálogo, editor, Pix e recados](evidence/handoff-024d-depois.zip). Comparar a organização de campos, ações, filtros e estados simulados com C. Tratar a hierarquia da proposta e o estado publicado como capturas distintas. |
| Mural, moderação e apresentação | [MessagesAdmin](../admin/src/MessagesAdmin.tsx), [MuralAdminDrawer](../admin/src/MuralAdminDrawer.tsx), [MuralPresentationAdmin](../admin/src/MuralPresentationAdmin.tsx) e [MuralEntries](../src/MuralEntries.tsx) | [024E, fila, drawers, confirmações e prévias](evidence/handoff-024e-depois.zip). Para o desvio da prévia Cards, confrontar com os Cards públicos do [PR #36](https://github.com/marcioulissescosta-tech/wedding-site-src/pull/36). C orienta a moldura administrativa. O conteúdo da prévia deve representar a variante efetivamente publicada. |
| Galeria, envios, álbuns e apresentação | [GuestPhotoQueue](../admin/src/GuestPhotoQueue.tsx), [GalleryAdmin](../admin/src/GalleryAdmin.tsx) e [GalleryLayoutAdmin](../admin/src/GalleryLayoutAdmin.tsx) | [024F, fila, álbuns, drawers e apresentação](evidence/handoff-024f-depois.zip). Conferir moldura e metadados comparáveis em B. Fotografar a lista antes de alterar moderação e a confirmação com sua própria fixture. A diferença de contagem entre cenários não serve para diagnosticar layout. |
| Drawers, confirmações e foco | [Dialog](../admin/src/components.tsx), [GuestDrawer](../admin/src/GuestPresentation.tsx), [MuralAdminDrawer](../admin/src/MuralAdminDrawer.tsx) e [GalleryDrawer](../admin/src/GalleryPresentation.tsx) | Os pares 024B–F acima registram os fluxos com simulação equivalente. Confirmar posição de ações nas referências A/B/C por área, com testes de teclado e cancelamento para as confirmações reais. |

### Escopo, aceite e dependências das seis entregas

| PR | Escopo e condição de aceite | Dependências e riscos a verificar |
| --- | --- | --- |
| **025B.1 · Mural** | Primeira correção em `/mural?tab=apresentacao`. Comparar, com a mesma fixture e largura útil, a prévia protegida do rascunho salvo em Cards e os Cards públicos após publicação explícita. Conferir superfície, tipografia, espaçamento e inicial. Regredir a fila e o drawer, com filtro preservado ao voltar. | Usa o renderizador público já integrado no PR #36, o contrato 024E e o endpoint protegido de prévia. Pode começar sem aguardar outro PR 025B. Testar Access, seleção por evento, consentimento, versão, foco e ausência de ações de reação na prévia. Balões e Quotes exigem regressão funcional. |
| **025B.2 · Convidados e RSVP** | Somente `/convidados` e suas três abas. Conferir C-CA-01–08, incluindo busca por participante ou grupo, edição/exclusão por linha, auditoria sob demanda e exportação imprimível do conjunto autorizado completo. Comparar tabela e drawers a B nas quatro larguras. | Usa B e o adendo 024C. A exportação deve escapar conteúdo, omitir credenciais, respeitar retenção, isolamento e escopo, e registrar auditoria. Mudanças em filtros da interface não podem alterar o arquivo exportado. |
| **025B.3 · Presentes e Pix** | Somente `/presentes`, catálogo e recados, com o editor e estados do Pix. Validar filtros, paginação, foco, publicação separada, proposta, revisão por outra identidade e revogação. Confrontar com C as partes comparáveis e registrar seus limites. | Usa C, contrato 024D e duas identidades Access fictícias. Proposta e publicação financeira têm permissões e estados independentes. Proteger dados financeiros, auditoria e operação sem fallback. |
| **025B.4 · Galeria** | Somente `/galeria`, nas três abas. Confrontar fila e álbuns com B, fixando evento e estado da fixture. Testar imagem privada, moderação e retorno à mesma busca, visibilidade, publicação, retirada de consentimento e prévia do layout. | Usa B e contrato 024F. Requer D1/R2 locais e cenário isolado de mídia. Checar acesso ao Worker, isolamento do álbum sistêmico, autorização combinada de álbum/foto e auditoria. |
| **025B.5 · Conteúdo do site** | Somente `/conteudo`, nos estados comparáveis de Playlist, Dress-code e capa. Conferir a abertura dos drawers, foco, seleção do evento, ações de rascunho, prévia, confirmação, publicação e despublicação. Validar que a prévia lê a revisão salva. | Usa A, Capa e 024B. Crop, estados sem HTML e alterações do modelo editorial precisam de referência ou decisão própria. Proteger foto, consentimento, controle de versão, confirmação e alterações ainda não salvas. |
| **025B.6 · Navegação e Resumo** | Escopo compartilhado limitado à navegação, trilha e faixa móvel, com comparação das rotas e regressão de foco, histórico e Sair. Conferir funcionalmente os cinco indicadores do Resumo. | Usa B e 024A. Depende de referência aprovada para mudar a composição dos indicadores. Qualquer ajuste compartilhado deve repetir os cenários das outras áreas e preservar Cloudflare Access e o destino de logout. |

Os seis PRs podem ser desenvolvidos separadamente a partir da base integrada e revisados na ordem proposta. `Dialog` e a moldura administrativa são pontos transversais. Se algum ajuste precisar alcançá-los, validar as áreas afetadas e registrar a dependência antes de integrar. O estado **BLOCKED — REFERÊNCIA AUSENTE** exige referência aprovada ou decisão explícita para avançar no aceite visual daquele estado. Toda execução usa dados fictícios e D1/R2 locais. As evidências devem omitir tokens, códigos de convite, URLs com credenciais, informações financeiras reais e arquivos do emulador.

**Prioridade confirmada.** Na base integrada, [o Mural público](../src/Mural.tsx#L124) passa `editorialCards` para `MuralEntries`. [A prévia administrativa](../admin/src/MuralPresentationAdmin.tsx#L26) usa o mesmo componente com a opção padrão desativada. Como a [variante depende explicitamente dessa opção](../src/MuralEntries.tsx#L7), salvar um rascunho em Cards e publicá-lo pode levar a uma aparência diferente da prévia. A primeira correção deve alinhar esse conteúdo visual e manter a prévia privada, sem ação de curtida, com dados do evento e rascunho autorizado. A moldura C e os demais presets continuam sujeitos aos estados de referência indicados na matriz.

## 025B.1 — Resultado para homologação

Base SRC `bb5308da71b074d4fd9f323846d8dd35c8ae83b9` (PR #39). SDD `main` em `880ddc537c3bbec2d0840740423fe6bfb96bceeb`. RF-010/029–031, RNF-004/011, CA-084/088–092 e contrato 024E.

| Estado | Antes | Depois e classificação |
| --- | --- | --- |
| Cards, prévia protegida | Variante padrão na prévia. A superfície, fonte e assinatura divergiam do Mural público integrado. | O mesmo `MuralEntries` aplica a variante editorial nas duas rotas. Seus estilos, incluindo fonte, rubrica e assinatura, estão no CSS compartilhado. O símbolo da prévia é decorativo e acompanha a contagem, enquanto a ação de reação continua no site público. **PENDING-REVIEW**. |
| Fila, busca, filtros e drawer | Posição do início dos metadados e do selo de estado no drawer estava mais próxima do topo do que em C. | O ajuste de margens aproxima o bloco de metadados de C. O texto de confirmação mantém seu conteúdo real de auditoria. Ordem dos filtros, ações, permissões e contratos existentes preservados. Pares C/React de fila, busca vazia, cinco estados de moderação e confirmação. **PENDING-REVIEW**. |
| Rascunho salvo e publicação | Prévia usa a versão de rascunho retornada pelo backend. Publicação é uma ação separada. | O comparador salva Cards mantendo Quotes publicado, confirma Quotes no site dos convidados, publica Cards pelo painel e compara a prévia com a publicação. **PENDING-REVIEW** para os estados comparáveis. |
| Balões, Quotes, revogação, erro e concorrência | O HTML administrativo representa a moldura e simulações; inexiste tela normativa completa desses estados reais. | Layouts e fluxos existentes exercitados. Balões, Quotes e revogação têm capturas funcionais. **BLOCKED — REFERÊNCIA AUSENTE** para a aparência desses estados operacionais e dos presets alternativos. |

A comparação direta usa o recorte dos recados. Em cada viewport administrativo, a página pública é medida com a mesma largura útil da lista na prévia. A moldura do drawer segue C e a página pública mantém sua composição própria. As duas sessões, Operador A e convidado, são independentes. O manifesto registra fixture, SHA do HTML, HEAD e propriedades CSS.

[ZIP de homologação do 025B.1](https://github.com/marcioulissescosta-tech/wedding-site-src/blob/handoff-025b-1-mural-admin-v1/HANDOFF-025B-1-Mural-admin.zip). Para reproduzir, execute `node scripts/demo/compare-ux-024e.ts <HTML-v03> depois .wrangler/handoff-025b-1-visual`. Os comparadores e testes usam D1/R2 locais e dados fictícios. A homologação precede o 025B.2.

## 025B.2 — Convidados e RSVP

O [contrato de tela](handoff-025b-2-convidados-contrato.md) registra a referência B, o adendo 024C e a divergência inicial por componente. A revisão visual dos pares equivalentes aguarda homologação.

| Área | Antes | Depois | Aceite e limites da referência |
| --- | --- | --- | --- |
| Grupos e convites | Abas e filtros parcialmente recortados em telas estreitas. A tabela dependia do tamanho da janela. | Controles quebram linha e as tabelas se adaptam à largura útil, inclusive com a barra lateral aberta. Grupos mantêm busca própria, métricas, paginação e os drawers de criação, detalhe e edição. | **C-CA-07 e 08**. Evidências de lista, busca, vazio e drawers com a mesma fixture. Credenciais, revogação e rotação têm cobertura funcional. Emissão de credenciais fica fora das capturas. |
| RSVP e participantes | Listagem global já disponível. Filtros recortados em mobile e ações comprimidas quando a área útil ficava abaixo de 600 px. | Abas, busca e filtros ficam acessíveis em telas estreitas. Linhas móveis preservam rótulos, selos e ações. Busca e situação continuam combináveis. | **C-CA-01–04 e 08**. Evidências de listagem, filtros e drawer. O adendo prevalece sobre a ação de envio simulada no HTML. Edição de participante, confirmação de exclusão e conflitos são **BLOCKED — REFERÊNCIA AUSENTE** para comparação visual. |
| Exportar Respostas | Exportação protegida no topo, com confirmação. | Testes verificam cancelamento, download após pesquisa e situação ativos, linhas além da primeira página, ordem, selos, escape e trilha de auditoria. O CSV legado continua disponível no fluxo próprio. | **C-CA-04–07**. Confirmação, arquivo imprimível e falhas são **BLOCKED — REFERÊNCIA AUSENTE** para comparação visual. Há capturas funcionais do download real em modo de impressão. |
| Auditoria | Consulta sob demanda, com origem, grupo em contexto e cursor. | Moldura comparada nas quatro larguras. A evidência mascara identificadores. A consulta e os registros reais seguem o contrato existente. | **C-CA-07 e 08**. Registros reais, paginação e filtros operacionais, falhas e Access negado são **BLOCKED — REFERÊNCIA AUSENTE** para comparação visual. |

O pacote inclui pares em 320×780, 390×844, 768×1024 e 1440×900 e identifica as capturas somente funcionais. Para reproduzir, execute `node scripts/demo/compare-ux-024c.ts <HTML-v03> depois .wrangler/handoff-025b-2-visual` com a demonstração local disponível. [ZIP de homologação do 025B.2](https://github.com/marcioulissescosta-tech/wedding-site-src/blob/handoff-025b-2-convidados-rsvp-v3/HANDOFF-025B-2-Convidados-RSVP.zip)

## 025B.3 — Presentes e Pix

O [contrato de tela](handoff-025b-3-presentes-contrato.md) registra a referência C, os critérios CA-024, CA-062–066 e CA-080–084 e a divergência inicial por operação.

| Estado em `/presentes` | Antes | Depois | Classificação visual |
| --- | --- | --- | --- |
| Catálogo, busca, situação, vazio | Filtros com recorte horizontal em mobile; tabela dependia da largura total da janela | Filtros quebram linha e linhas rotuladas se adaptam à largura da seção. Busca, métricas, paginação e ordem seguem o catálogo real | **PENDING-REVIEW** nas quatro larguras |
| Novo presente e edição | Drawer equivalente com operações próprias por seção; publicação dentro de outro cartão | Dados, imagem e Pix mantêm blocos. A publicação fica depois da divisória, com ações destrutivas distinguíveis. Fechar devolve foco à ação; arquivar devolve foco à busca | **PENDING-REVIEW** para estrutura e campos equivalentes. Cadastro por etapas, descarte real, upload/remoção e publicação persistida têm exceções funcionais |
| Pix | Formulário de nova proposta precedia a proposta pendente, abaixo do estado atual | O Pix vigente, a proposta em revisão e a nova proposta têm áreas próprias. Mostra a configuração publicada durante uma proposta de substituição | Formulário em **PENDING-REVIEW** para campos comparáveis. Aprovação dupla, material inválido, QR real protegido, suspensão, revogação e conflito **BLOCKED — REFERÊNCIA AUSENTE** |
| Recados e contribuições | Filtros podiam ficar recortados. Confirmação e dados privados excedem a simulação | Controles e ações visíveis em mobile. Revisão preserva busca e devolve foco ao acionador ou à busca quando o recado sai do filtro | Moldura, fila e drawer **PENDING-REVIEW**. Consentimento revogado, concorrência, erro e contribuições sem mensagem **BLOCKED — REFERÊNCIA AUSENTE** |

Evidências com dados fictícios em 320×780, 390×844, 768×1024 e 1440×900. O manifesto separa pares comparáveis e evidências funcionais. Reproduza com `node scripts/demo/compare-ux-024d.ts <HTML-v03> depois .wrangler/handoff-025b-3-visual`. [ZIP de homologação do 025B.3](https://github.com/marcioulissescosta-tech/wedding-site-src/blob/handoff-025b-3-presentes-pix-v3/HANDOFF-025B-3-Presentes-Pix.zip)

## 025B.4 — Galeria

O [contrato de tela](handoff-025b-4-galeria-contrato.md) registra o inventário anterior, as ações e os critérios CA-043–054, CA-062–066, CA-084 e CA-099–105.

| Estado | Antes | Depois e classificação visual |
| --- | --- | --- |
| Envios, busca e vazio | Controles de estado e tabela dependiam em parte do breakpoint da janela | A Galeria usa sua própria largura disponível para abas, controles e linhas rotuladas. A fixture é congelada antes da aprovação. **PENDING-REVIEW** |
| Revisão | Prévia real e metadados adicionais em relação a B. Uma decisão podia remover o acionador da lista filtrada | Espaçamento e leitura dos metadados ajustados. Fechar volta à origem. Após moderação que remove a linha, o foco volta à busca sem redefinir o filtro. Moldura em **PENDING-REVIEW**. Ampliação, confirmações e retirada reais são **BLOCKED — REFERÊNCIA AUSENTE** |
| Álbuns e fotos | Tabela interna fora da superfície responsiva | Tabela de fotos responde à largura do drawer. O resumo, a listagem e a criação comparável ficam **PENDING-REVIEW**. Upload protegido, edição, visibilidade combinada, publicação e arquivamento são **BLOCKED — REFERÊNCIA AUSENTE** |
| Apresentação | Controles do carrossel dentro do formulário de salvamento | Prévia fora do formulário e navegação sem persistência. A moldura fica **PENDING-REVIEW**. Presets completos, falhas, conflito de versão, Access e auditoria são **BLOCKED — REFERÊNCIA AUSENTE** |

O comparador gera PNGs individuais, pares e evidências funcionais nas quatro resoluções com o evento fictício explícito. Reproduza com `node scripts/demo/compare-ux-024f.ts <HTML-v03> depois .wrangler/handoff-025b-4-visual --auditoria`. [ZIP de homologação do 025B.4](https://github.com/marcioulissescosta-tech/wedding-site-src/blob/handoff-025b-4-galeria-v1/HANDOFF-025B-4-Galeria.zip)

## 025B.5 — Conteúdo do site

O [contrato de tela](handoff-025b-5-conteudo-contrato.md) registra referências, riscos, critérios e o diagnóstico da reabertura.

| Estado | Antes | Depois e classificação |
| --- | --- | --- |
| Playlist e Dress-code, lista, busca e edição | Drawer cerca de 10 px mais alto na comparação de 390 px. Tabela dependente da largura da janela | Cabeçalho compacto, alvo de fechamento de 44 px e linhas responsivas à largura útil. **PENDING-REVIEW**. O filtro funcional por seção fica **BLOCKED — REFERÊNCIA AUSENTE** porque o seletor em A está vazio |
| Edição de seção, preparo da versão e confirmação | O HTML A tem referência incompleta de seção e simula parte das transições | Mantém campos reais, rascunho, prévia da revisão salva e publicação separada. Prévia e confirmação comparáveis em **PENDING-REVIEW**. Seções completas, conflito e falha **BLOCKED — REFERÊNCIA AUSENTE** |
| Capa da Home | Ações empilhadas e prévia com 44% de posição vertical. Home pública usa 54% | Ações em quebra de linha e posição fixa de 54%, sem novo editor de crop. Composição **PENDING-REVIEW**. Fluxos operacionais de imagem e reposicionamento **BLOCKED — REFERÊNCIA AUSENTE** |
| Reabertura da Playlist pública | 5 falhas em 10 no teste isolado. Instrumentação mostrou fechamento/reabertura agrupados em um único toggle | Nova abertura revalida mesmo se agrupada. Teste específico cobre a sequência e o drawer administrativo tem regressão independente |
| Editores textuais de Home, História, Evento, Hospedagem, Transporte e FAQ | Sem HTML normativo completo | **BLOCKED — REFERÊNCIA AUSENTE** |

Para reproduzir os pares e evidências funcionais, execute `node scripts/demo/compare-ux-024b.ts <HTML-A> <HTML-Capa> depois .wrangler/handoff-025b-5-visual --auditoria` com Chromium Playwright. [ZIP de homologação do 025B.5](https://github.com/marcioulissescosta-tech/wedding-site-src/blob/handoff-025b-5-conteudo-v1/HANDOFF-025B-5-Conteudo.zip)

## 025B.6 · Navegação e Resumo

Base SRC `99028fc00c7a0c8cdae9ba2b1c300fe2233f480b` (PR #44). SDD `880ddc537c3bbec2d0840740423fe6bfb96bceeb`. O [contrato de navegação e Resumo](handoff-025b-6-navegacao-contrato.md) registra a referência B, as divergências na base, os critérios e os riscos.

| Estado | Antes e depois | Evidência e status |
| --- | --- | --- |
| Moldura e item atual | Sidebar de 244 px, tipografia e contexto preservados. Acesso direto e navegação interna revelam o item atual em telas estreitas. | As seis rotas têm pares em quatro resoluções. **PENDING-REVIEW** para a moldura. Títulos e trilhas de Convidados e Galeria são os estados completos de B. |
| Faixa móvel | A continuação dependia do recorte de textos ou da barra nativa. Um realce na borda sinaliza conteúdo fora da vista. O foco revela o link dentro da faixa, mantendo a ordem e alvos de 44 px. | Faixa inicial e foco em Galeria lado a lado. Sair tem registro funcional. O realce é uma exceção de acessibilidade para revisão. |
| Histórico, rascunho e Sair | Cancelar saída restabelece a URL da edição com a subaba. O documento é ocultado imediatamente em `pagehide`, inclusive no WebKit, antes da revalidação no retorno. | Cobertura de teclado, toque, descarte, retorno com e sem Access e destino de logout. Estados operacionais **BLOCKED — REFERÊNCIA AUSENTE** para aceite visual. |
| Conteúdo do Resumo | Cinco indicadores, subcontagens e consulta protegida preservados. | Capturas React de dados, espera, zero e erro, e teste de exclusão de dados além da retenção. **BLOCKED — REFERÊNCIA AUSENTE** para o conteúdo. |

As seis rotas têm também capturas React com o módulo visível para verificar a moldura integrada. Os interiores pertencem aos respectivos HANDOFFs. Reproduza com `node scripts/demo/compare-ux-024a.ts <HTML-B> depois .wrangler/handoff-025b-6-visual`. [ZIP de homologação do 025B.6](https://github.com/marcioulissescosta-tech/wedding-site-src/blob/handoff-025b-6-navegacao-resumo-v1/HANDOFF-025B-6-Navegacao-e-Resumo.zip)

## Consolidação 025C

Os PRs #40–45 constam na primeira linhagem da base integrada. O [relatório 025C](handoff-025c-relatorio.md) vincula checklist, evidências atuais, matriz de segurança e bloqueios por estado. As capturas dos PRs por área são históricas. Para revisar a moldura e o conteúdo integrado, use os pares do manifesto 025C quando disponíveis.
