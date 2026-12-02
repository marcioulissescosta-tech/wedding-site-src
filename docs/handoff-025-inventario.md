# HANDOFF-025 — Inventário integrado de fidelidade

Base SRC `e8d59cee7cecba0b362a091c14f9be50546caa2c` (PR #31). SDD `main` em `880ddc537c3bbec2d0840740423fe6bfb96bceeb`. PRs #18–22 e #25–31 constam no histórico integrado. O inventário registra a base antes de alterações. Os noivos decidem o aceite.

## Referências conferidas

| Código | HTML original | CSS e assets | SHA-256 |
| --- | --- | --- | --- |
| P | `Prototipo-UX-002-publico-v02/Prototipo-Publico-UX-002D-v02.html` | CSS/JS embutidos e JPG em `assets/` (hero, floral e foto 01–09). Os JPG têm uso de referência | `7a95bb3ef2a3f6d8989fece5127b52fb4ca4b0095577611bce2100f670bba05b` |
| A | `Prototipos-UX-002-administracao-v06/01-Playlist-e-Dress-code-v02.html` | CSS/JS embutidos | `ee07221330d56c1e3fc6b32bfe13b41894f31612376630b8cb394cfed49d2490` |
| B | `Prototipos-UX-002-administracao-v06/02-Convidados-e-Galeria-v03.html` | CSS/JS embutidos | `d189ac024bca43c0a46c0316bf7403ec276b1b619fe8363100ee74f57faf6115` |
| C | `Prototipos-UX-002-administracao-v06/03-Presentes-e-Mural-v03.html` | CSS/JS embutidos | `846cf46708ecc7ca25bfb2432000fb526fcb0ccbb8708cbe8d49bba9f3c30510` |
| D | `Prototipo-UX-002-publico-v02/Prototipo-Admin-Capa-Home-v01.html` | CSS/JS embutidos e foto de referência em `assets/` | `a634ec8dd31065b508acb6a3466d4bdcfbca62b4e00c9f7d8feea3809dcb22f3` |

## Rotas públicas e estados de referência

| Prioridade | Rota e estados | Referência e componente | Situação anterior e diferença na base | Classificação inicial |
| --- | --- | --- | --- | --- |
| 1 | `/`, foto publicada; visitante e sessão de convidado | P #inicio; HomePage, HomeArtwork, SiteLayout | 021 funcional. Hero dividido, CTA único e seis atalhos frente a fotografia de fundo, dois CTAs, boas-vindas e três atalhos | FAIL |
| 2 | `/historia`, abertura e capítulos | P #historia; StoryPage, StoryBlocks | Sem comparação integral. Título genérico e cartões de texto frente ao bloco editorial de duas colunas e encerramento em faixa | FAIL |
| 3 | `/evento`, detalhes, hospedagem e transporte | P #evento e janela Hospedagem; EventPage, EventInformation, LodgingItems | 021 incorporou as seções. Base empilha painéis; P tem grade de cartões. O mapa e dados do CMS exigem comparação com dados equivalentes | FAIL |
| 4 | `/evento`, Playlist e Dress-code fechados/abertos | P #evento e janelas conceituais; EventExtras | 019 funcional. P tem cartões de entrada com ações, e janelas ilustrativas. O SDD exige seções recolhidas e carregamento autorizado | FAIL na moldura, BLOCKED nos catálogos reais abaixo |
| 5 | `/presentes`, catálogo e detalhe | P #presentes e janela de presente; GiftsPage, GiftsPanel, Messages | 005/013 funcionais. Grade, identificação do valor, janela, fechamento e aviso precisam de comparação. P tem Pix ilustrativo e nome livre. Conservar remetentes autorizados, verificação, consentimento e declaração | FAIL |
| 6 | `/mural`, lista Cards | P #mural; Mural, MuralEntries | 017 funcional. Cabeçalho e composição dos Cards diferem. P usa nomes e ação demonstrativa. Preservar inicial, reações e cursor | FAIL |
| 7 | `/privacidade`, retirada de foto e recado | P #privacidade; PrivacyPage, Revocation, GuestPhotoWithdrawal | Duas ações recolhidas dentro da retenção na base, dois cartões abertos com proteção de dados abaixo em P | FAIL |
| 8 | `/convite`, entrada, papelaria aberta, finalizada e prazo encerrado | P #convite; InvitationPage, RsvpPanel, InvitationCard | 022 comparou papelaria e RSVP aberto. Exceções documentadas para CTA, datas, direitos e simulação. Retestar estados e foco no HEAD integrado | BLOCKED — evidência atual pendente |
| 8 | `/rsvp`, pendente, confirmado/recusado, só consulta, cadastro e remoção de acompanhantes | P #rsvp; RsvpPanel, RsvpGuests | 022 aproximou moldura e lista. Triestado, cotas e salvamento automático seguem o contrato real | BLOCKED — evidência atual pendente |
| 9 | `/galeria`, livro, álbum selecionado, mais fotos | P #galeria; GalleryPage, Gallery, GalleryPictureList | 023 em PENDING-REVIEW, com extração posterior do renderizador no 024F. Retestar navegação e gesto | BLOCKED — evidência atual pendente |
| 9 | `/enviar-fotos`, seleção, consentimento e resultado | P #enviar-fotos; SendPhotosPage, GuestPhotoUpload | 023 em PENDING-REVIEW. P só simula seleção e recibos; direitos e limites em operação real | BLOCKED — evidência atual pendente |

### Estados públicos sem referência completa

| Rota ou estado | Referência que falta e contrato a verificar | Classificação |
| --- | --- | --- |
| Cabeçalho/rodapé | Saída de sessão real, contador autorizado e suas transições. Preservar navegação aprovada e ausência de dados antes de autorizar | BLOCKED |
| Home e história | Home sem foto aprovada, erro da mídia e história sem conteúdo publicado. Testar fallback, direitos de imagem e CMS | BLOCKED |
| Evento | Dados definitivos/DEC-010, mapa real/erro, FAQ, catálogo persistido de Playlist e Dress-code, estados vazios/erros | BLOCKED |
| Presentes | Pix verificável, simulação identificada, Pix ausente/revogado, IA opcional, comprovante e erros. Manter fluxos funcionais com fixtures | BLOCKED |
| Mural | Balões, Quotes, lista vazia, carregamento/erro, paginação e Like real com estado compartilhado por convite | BLOCKED |
| Convite/RSVP | Link/código inválido, sessão expirada/revogada, conflito concorrente, validação, espera e retirada de acesso. A maquete não prova comportamento dependente de credencial ou limite | BLOCKED |
| Galeria/upload | Foto ampliada, Grade/Carrossel, vazio/erro, autorização, progresso, retry, falha parcial e provedores de proteção reais | BLOCKED |
| Privacidade | Falha/retry, proteção de abuso e resultado genérico que evita revelar existência. Preservar aviso provisório e revisão jurídica | BLOCKED |
| Compatibilidade e técnicas | `/hospedagem`, `/nossa-historia`, `/convite/:token`, rotas desconhecidas, estados de acesso e endpoints/mídias. Verificar redirecionamento/negação no Worker; nenhuma tela própria correspondente | BLOCKED |

## Rotas administrativas e estados

| Rota/área | Referência e componente | Comparação anterior, diferença residual e pendência | Classificação inicial |
| --- | --- | --- | --- |
| Estrutura, entrada/admin `/`, navegação e Sair | B; AdminApp, AdminPage, ADMIN_PAGES | 024A PENDING-REVIEW para moldura. Sair real pelo Access; indisponibilidade, credencial recusada e logout não têm maquete própria | BLOCKED — recaptura e estados Access sem referência |
| `/resumo`, cinco cartões e subcontagens RSVP | B; SummaryPage | B exibe área não prototipada. Testar indicadores, loading e erro | BLOCKED |
| `/conteudo`, foto da Home e Playlist/Dress-code | D e A; SiteContentAdmin, EditorialCatalog | 024B PENDING-REVIEW. Manter prévia privada, revisão, publicação independente e proteção contra perda. Crop fictício de D, edição de seções, erros e conflitos têm lacunas | BLOCKED — recaptura; lacunas de referência |
| `/conteudo`, textos Home, história, evento, hospedagem/transporte e FAQ | SiteContentAdmin | A/D não modelam esses editores. Testar salvar, prévia, publicação, despublicação, concorrência e descarte | BLOCKED |
| `/convidados`, Grupos e convites, criação/edição | B; GuestsPage, GuestPresentation, forms, expiration | 024C PENDING-REVIEW. Regressão de busca/filtro, paginação, drawer, expiração, capacidade, rotação, revogação e emissão única | BLOCKED — recaptura; operações reais sem referência |
| `/convidados?tab=respostas`, RSVP e exportar | B + adendo 024C; GuestsPage e Worker export-table | Tabela global, busca unificada, Editar/Excluir e Exportar Respostas no topo, sem formulário de prazo. CSV legado protegido. Exportação HTML e diálogos reais carecem de maquete | BLOCKED — recaptura; exportação real sem referência |
| `/convidados?tab=auditoria` | B; GuestsPage | B conceitual. Testar consulta sob demanda, filtros e cursor | BLOCKED |
| `/presentes`, catálogo/drawer e `?tab=recados` | C; GiftsAdmin | 024D PENDING-REVIEW. Pix real com segunda identidade, revisão concorrente, revogação, contribuições sem recado, auditoria e limpeza carecem de referência completa | BLOCKED — recaptura e lacunas |
| `/mural`, fila e `?tab=apresentacao` | C; MessagesAdmin, MuralPresentationAdmin | 024E PENDING-REVIEW. Confirmação, edição e prévia protegidas. Revogação, conflitos, seleção de evento e comportamento visual dos presets reais carecem de referência | BLOCKED — recaptura e lacunas |
| `/galeria`, envios, `?tab=albuns`, `?tab=ajustes` | B; GalleryAdmin, GuestPhotoQueue, GalleryLayoutAdmin | 024F PENDING-REVIEW. Detalhe editorial de foto, upload, visibilidade/publicação reais, retirada, permissões e presets de apresentação carecem de referência | BLOCKED — recaptura e lacunas |

Referências de cobertura anterior: [022](handoff-022-fidelidade-visual.md), [023](handoff-023-fidelidade-visual.md) e [024A–F](handoff-024-matriz-visual.md). A documentação anterior permanece histórica. Capturas anteriores a correções subsequentes não representam o HEAD de um PR do 025.

## Divisão e riscos

- **025A** segue a ordem das páginas públicas acima e termina com regressão das jornadas 022/023. O primeiro recorte começa pela Home. Evidências comparáveis e testes usam D1/R2 descartáveis.
- **025B** faz regressão das seis áreas administrativas e dos fluxos/estados detalhados acima, com correções sustentadas pela referência de cada área.
- **025C** integra os resultados revisados, matriz UX-CA-001–012, roteiro, fixtures, checklist local e riscos de beta. Usa uma base de integração autorizada.
- Riscos prioritários: layout compartilhado alterar as outras jornadas; links privados ou imagens atravessarem limites de convite/evento; modificar ordem do RSVP ou expor dados provisórios; confundir recado com confirmação Pix; contagem de Likes ou consentimento perdidos; mudar o comportamento de publicação; simulação expor credenciais ou dados reais. Verificar teclado, toque, WebKit/Firefox, zoom, largura móvel, estado persistente e autorizações.
- Beta mantém as pendências DEC-010, revisão jurídica dos consentimentos, limites reais dos Workers e configuração Access/produção. O aceite técnico e visual é registrado pelo responsável antes de uma decisão independente de beta.

## 025A, revisão inicial da Home

RF-001, RF-002, RNF-004, RNF-011, CA-085, UX-CA-001 e UX-CA-002 orientam este recorte. A capa e os controles mantêm a leitura das versões publicadas do CMS e o destino protegido para evento. A seção de boas-vindas usa o campo de boas-vindas já existente. Os atalhos seguem a ordem História, Evento e Álbum.

| Estado | Diferença na base | Resultado para revisão |
| --- | --- | --- |
| Visitante com foto publicada | Capa dividida, um CTA, boas-vindas no hero, seis atalhos. | Capa em toda a largura, tipografia central sobre a foto, dois CTAs, boas-vindas abaixo do hero e grade responsiva com três atalhos. Comparar em 320, 390, 768 e 1440 px. |
| Sem foto publicada ou erro da mídia | Arte floral local era exibida em arco. | Pode usar a arte floral local como capa, com texto alternativo vazio. Estado visual BLOCKED — REFERÊNCIA AUSENTE. |
| Sessão válida | O contador pode integrar o rodapé após validação do convite e da data. | A política do contador permanece a mesma. Estado visual BLOCKED — REFERÊNCIA AUSENTE. |

A comparação usa os mesmos valores editoriais e a mesma imagem geométrica do D1/R2 descartável. O HTML original, com SHA-256 verificado, recebe a foto no slot original. A nota sobre edição e a legenda ilustrativa foram excluídas da fixture de comparação por descreverem a própria maquete. A validação de contraste também usa uma versão sintética clara da imagem.

### Correções da revisão visual do PR #32

Medições de partida no HEAD `e390638`. A contagem é das caixas de texto renderizadas com a fixture publicada, em Chromium. A observação da revisão indicava quatro linhas a 320 px no protótipo. A medição automatizada registrou cinco.

| Elemento e arquivo | Causa e valores de partida | Correção e validação |
| --- | --- | --- |
| Boas-vindas · `src/PublicPages.tsx`, `src/home.css` | Em 320 px, o padding horizontal de `8px` aumentava a largura do título de `280px` para `304px`. Ambos tinham Georgia `48px`, altura de linha e espaçamento normais. O React aplicava `pre-wrap/anywhere` e ocupava três linhas (`165px`), frente a cinco (`275px`) do HTML. | Padding de `20px`, largura de `280px` e quebra natural, sem inserir separadores no título. A altura e as linhas são comparadas nas quatro resoluções. Palavras que ultrapassem a largura da tela ativam `overflow-wrap: anywhere`, coberto no teste de CMS. |
| Cartões · `src/PublicPages.tsx`, `src/home.css` | Os rótulos perderam os prefixos e usavam `#875e4b`. No primeiro cartão a 320 px, a posição do rótulo era `25px` da esquerda e `36px` do topo, como no HTML. | Restaurados `01 / CONHEÇA`, `02 / PLANEJE`, `03 / RECORDE` e `#a37863`. Mantidos `12px`, espaçamento `.22em` (`2.64px`) e posição. O Playwright mede essas propriedades e testa os nomes acessíveis e os destinos dos três links. |
| Capa · `src/home.css` | O véu cobria toda a imagem com `#18231fa6 → #18231fb3` (65% a 70%). O gradiente normativo usa `#18231f50 → #18231f78` (31,4% a 47%). | Restaurado o gradiente normativo. Uma camada suavizada `#18231f85` fica atrás dos textos e CTAs, com transições de `80px` nas laterais e `60px` na vertical. O comparador mede o pior contraste sob cada texto e CTA para as duas imagens em cada resolução, exigindo pelo menos `4.5:1`. O reforço local fica para aceite como exceção. O recorte permanece `cover` em `center 54%`. |
| Rodapé e avisos · `src/SiteLayout.tsx`, `src/home.css` | O rodapé já tinha `36px 24px`, texto central de `12px/19.2px` e fundo `#f2f1ec`. Faltava uma segunda linha equivalente no modo de demonstração. A faixa tinha `11px/15.4px` e `7px 12px`, com uma fonte de reserva adicional. | Distribuição em duas partes na demonstração, com a nota local abaixo do link de Privacidade, e fonte da faixa igual à do HTML. Preservado `#61665a` no rodapé por legibilidade frente ao `#7c8075` original. A nota descreve os dados sintéticos. A data e os créditos ilustrativos da maquete ficam fora do site, e o contador conserva sua verificação de sessão. A quebra do rodapé pode diferir em telas estreitas. |

Arquivos de regressão e evidência: `tests/home.spec.ts`, `tests/content.browser.spec.ts` e `scripts/demo/compare-ux-025a.ts`. Os resultados dos comandos e os links para as capturas do HEAD ficam no [PR #32](https://github.com/marcioulissescosta-tech/wedding-site-src/pull/32).

Para reproduzir, execute `node scripts/demo/compare-ux-025a.ts <diretório-do-protótipo> depois` no commit sob revisão. O script grava capturas individuais e lado a lado, quatro capturas da capa clara, o manifesto e as medições em `.wrangler/handoff-025a-visual`. O pacote para revisão contém apenas PNGs e relatórios.

Home em **PENDING-REVIEW**. Estados sem referência permanecem **BLOCKED**. Nossa história fica para depois do aceite visual das quatro correções.

## 025A.2 · Nossa história

Base `e09211ec72b8e34b9ce7c73ba60624aa01e2a2df`, merge do PR #32. SDD `main` em `880ddc537c3bbec2d0840740423fe6bfb96bceeb`. Esta etapa cobre RF-001, RF-002, RNF-004, RNF-011, CA-085 e a entrada de Nossa história no menu aprovado em UX-CA-002.

**Contrato de tela.** `/historia` abre em sessão de convite válido do evento editorial selecionado. O Worker e a consulta de conteúdo convidado validam o acesso. O carregamento apresenta o estado de verificação e a negativa direciona à entrada do convite ou mostra a mensagem de acesso restrito. A abertura com publicação mostra capa, capítulos na ordem editorial e faixa de encerramento. Com o CMS vazio permanece o aviso de texto provisório. As ações são os links e o menu padrão do site. O editor mantém as ações de salvar, pré-visualizar e publicar. Um teste verifica que a prévia do rascunho contém o texto do editor e faz zero leituras da capa pública.

| Elemento | Estado na base | Referência P `#historia` e correção |
| --- | --- | --- |
| Abertura | Título à esquerda e largura editorial de 896 px em viewport de 1440 px. Cabeçalho e rodapé genéricos. | Área de 1130 px, título central em Georgia até 76 px e introdução do protótipo. Em 768 px, 18 px de margem interna lateral. Em celular, título de 46 px e espaçamento vertical de 32/55 px. |
| Primeiro capítulo | Painel com borda e título de 30 px em desktop, sem imagem. | Grade de duas colunas com intervalo de 22 px e imagem de 300 px de altura, recortada em `50% 58%`. Capítulo em Georgia itálica de 50 px, em uma coluna abaixo da imagem até 760 px com título de 38 px. |
| Capítulos adicionais | Um painel por bloco, na ordem publicada. | Capítulos seguintes vêm abaixo do primeiro, na coluna editorial em desktop e em sequência no celular. A quebra de palavras longas e os parágrafos preservam o conteúdo e evitam overflow. |
| Encerramento | Faixa ausente. | Faixa de fundo `#eaece6`, padding de 44 px e título central em Georgia de 40 px. A chamada usa o texto do protótipo aplicável ao site. |

**Exceções para homologação.** O CMS publica capítulos de texto. O protótipo usa na história a mesma foto da Home. O aplicativo reaproveita a capa com autorização de uso público e publicação ativa, entregue pela API existente. Na ausência da foto há arte floral decorativa do site. A referência tem texto de maquete, data ilustrativa e um capítulo. O comparador substitui o capítulo pela publicação de teste e usa a mesma imagem geométrica fictícia dos dois lados. Textos e datas exclusivos da maquete ficam fora da página. A marca e a introdução mantêm cores com maior contraste. A faixa da demo e o contador condicionado à sessão mantêm suas funções e podem alterar a altura total da captura. Para conteúdo ausente, múltiplos capítulos e acesso negado inexiste estado equivalente no protótipo. Esses casos têm cobertura funcional.

**Evidências e status.** [ZIP de revisão no GitHub](https://github.com/marcioulissescosta-tech/wedding-site-src/blob/handoff-025a-2-story-v1/HANDOFF-025A-2-Nossa-historia.zip) com pares em 320×780, 390×844, 768×1024 e 1440×900, medições, estado de acesso negado e manifestos por revisão. Para reproduzir localmente, execute `node scripts/demo/compare-ux-025a-story.ts <diretório-do-protótipo> depois`. Os resultados técnicos do HEAD são registrados no PR. A página publicada está em **PENDING-REVIEW** e os estados sem referência estão **BLOCKED** para homologação visual. A revisão de O evento depende do aceite de Nossa história.

## 025A.3 · Contrato de tela de O evento

Base `4a92f6c49bea049c84812c33dfe93080fc021b04`, merge do PR #33. SDD `main` em `880ddc537c3bbec2d0840740423fe6bfb96bceeb`. RF-001, RF-002, RF-003, RF-033, RF-034, RNF-004, RNF-011 e UX-CA-002/010/011/012. O hash de P foi conferido antes da comparação.

| Ordem na página autorizada | Dados, ação e estado | Cobertura normativa |
| --- | --- | --- |
| Cabeçalho, título, introdução e destaque | Identidade e navegação do protótipo. O aviso publicado pelo CMS ocupa o destaque editorial. | P `#evento`, abertura completa. |
| Cerimônia, Recepção e Como chegar | Cartões com data e horário aprovados no primeiro, informações pendentes de recepção no segundo, local, endereço, mapa e orientações no terceiro. A única data e o único local do CMS identificam a celebração. O link de mapa só aparece quando aprovado e abre externamente. | P, cartões pendentes completos. Dados publicados e mapa real **BLOCKED — REFERÊNCIA AUSENTE**. |
| Hospedagem | Botão no quarto cartão abre a janela com hospedagem e transporte publicados. Acesso por `/hospedagem` chega a `/evento#hospedagem` e abre a janela com foco interno. Escape e Fechar devolvem o foco ao botão. Links externos mantêm as proteções do CMS. | P, cartão e janela. A maquete contém explicação conceitual. O formato dos registros reais é **BLOCKED — REFERÊNCIA AUSENTE**. |
| Playlist e Dress-code | Quinto e sexto cartões, com ações nos próprios cartões. Cada catálogo começa recolhido e só consulta a API autorizada ao expandir. Fecha e descarta o conteúdo em memória. Mantém carregamento, vazio, despublicado, sessão negada, erro e tentativa novamente. | P, cartões fechados completos. As janelas conceituais mostram exemplos estáticos. Catálogos reais abertos e estados associados **BLOCKED — REFERÊNCIA AUSENTE**. UX-002D-10 exige seções expansíveis. |
| Perguntas frequentes | Seção abaixo da grade, com perguntas na ordem publicada. Cada resposta começa recolhida e pode ser acionada por teclado ou toque. A ausência de publicação mantém o aviso. | FAQ fechado e aberto **BLOCKED — REFERÊNCIA AUSENTE**. |
| Acesso e gestão editorial | O Worker e a sessão do convite controlam rota e leituras. O editor mantém rascunho, prévia e publicação independentes. | Estados de acesso e indisponibilidade **BLOCKED — REFERÊNCIA AUSENTE** para aceite visual, com regressão funcional. |

**Estado de base.** `PublicPages.tsx` mostra as informações, hospedagem, FAQ e catálogos em uma pilha de painéis. `SiteContentViews.tsx` também renderiza a prévia administrativa. `EventExtras.tsx` concentra carregamento sob demanda, revalidação de sessão, descarte e retry. Os contratos existentes em `shared/siteContent.ts` fornecem uma data e um local aprovados por evento, além de publicações independentes. DEC-010 mantém pendentes os dados definitivos.

| Divergência na base | Correção |
| --- | --- |
| Abertura genérica com 280 px de largura no título em 320 px e 704 px em 768 px. | Abertura editorial compartilhada, com 320 e 732 px nas mesmas resoluções. Título em Georgia e introdução centralizada. |
| Ausência da grade do protótipo. | Seis cartões na ordem de P, largura da página de até 1130 px e intervalos de 22 px. Uma, duas ou três colunas conforme os mesmos pontos de quebra da referência. |
| Hospedagem visível em uma seção da pilha. | Janela nativa acionada no cartão e pela âncora protegida, com foco, fechamento por Escape ou botão e retorno ao controle. Mantém 16 px de margem nas telas estreitas e alvo de fechar de 44 px. |
| Catálogos abaixo do FAQ em painéis genéricos. | Cada catálogo é um cartão com detalhe nativo recolhido. FAQ segue abaixo da grade, com detalhes individuais e as perguntas na ordem editorial. |

**Exceções.** A maquete tem data ilustrativa e o navegador de demonstração tem contador autorizado e aviso próprios. A página usa os bloqueios e os dados oficiais do CMS. O botão de fechar modal tem alvo de 44 px e a largura do modal preserva as margens do viewport. No estado aberto de dependências editoriais reais, o conteúdo do CMS usa o comportamento e a ordem existentes. A prévia administrativa conserva os renderizadores compartilhados de conteúdo. As capturas de dados publicados têm local fictício e link de mapa exclusivamente local, sem abrir um serviço externo.

**Evidência.** [ZIP de revisão no GitHub](https://github.com/marcioulissescosta-tech/wedding-site-src/blob/handoff-025a-3-event-v1/HANDOFF-025A-3-O-evento.zip). Abertura lado a lado antes e depois, e janela de Hospedagem lado a lado após a correção com a mesma fixture em 320×780, 390×844, 768×1024 e 1440×900. A abertura inclui FAQ e catálogos fechados. Há capturas React de FAQ, Playlist e Dress-code abertos e de dados publicados. Esses estados permanecem **BLOCKED — REFERÊNCIA AUSENTE**. O pacote contém somente PNGs e manifestos, inclusive medidas CSS e SHAs. Para reproduzir, execute `node scripts/demo/compare-ux-025a-event.ts <diretório-do-protótipo> depois`.

**Status.** Verificações técnicas do HEAD registradas no PR. Os estados comparáveis ficam em **PENDING-REVIEW** até o aceite técnico e visual. A próxima página aguarda essa homologação.
## HANDOFF-025A.4A — Presentes e Pix

Base `08ce18a2f75e6a30074687ab1bf0e7a7e730b13a` (PR #34). O [contrato de tela](handoff-025a-4a-presentes-contrato.md) registra as divergências anteriores, as ações e as exceções por estado.

O catálogo passa a usar a abertura editorial, a grade de três ou duas colunas e a faixa de aviso do HTML. O detalhe abre sobre o catálogo, com título, mídia, valor, descrição, Pix e formulário nessa ordem. O diálogo oferece retorno de foco ao cartão, fechamento por toque e Escape, e rolagem própria. A apresentação usa os dados autorizados e preserva a distinção entre registrar declaração e confirmar pagamento.

Catálogo e composição da janela estão **PENDING-REVIEW** para homologação visual, com as exceções registradas. Pix operacional, Pix indisponível/revogado, remetente de grupo, IA, comprovante, paginação e falhas permanecem **BLOCKED — REFERÊNCIA AUSENTE** para homologação visual dos estados específicos.

[ZIP de revisão no GitHub](https://github.com/marcioulissescosta-tech/wedding-site-src/blob/handoff-025a-4a-gifts-v1/HANDOFF-025A-4A-Presentes-e-Pix.zip). Catálogo e abertura do detalhe antes e depois em 320×780, 390×844, 768×1024 e 1440×900. O conjunto final inclui formulário e confirmação com comprovante mascarado. O script `node scripts/demo/compare-ux-025a-gifts.ts <diretório-do-protótipo> depois` gera PNGs, comparações e manifestos em estado local isolado.

## HANDOFF-025A.4B — Mural público

Base `085f267128dcb6c8ad3251261bcfcd32f62833ff` (PR #35). [Contrato de tela, referência e exceções](handoff-025a-4b-mural-contrato.md).

| Estado | Diferença na base e resultado | Evidência e status visual |
| --- | --- | --- |
| Abertura e Cards | A abertura genérica e o painel interno deram lugar ao título central, à introdução e à grade de 3, 2 ou 1 coluna em cartões brancos com citações em Georgia. A assinatura visual usa somente a inicial autorizada. | Comparação normativa em quatro resoluções. **PENDING-REVIEW**. |
| Reação e ação final | O coração permanece abaixo da assinatura, agora sem a moldura redonda no estado inicial. Mantém alvo de 44 px com foco visível e total real por convite. Restaurado o CTA “Deixar um recado”, que encaminha a Presentes. | Comparação normativa para posição e composição. Contador real e estado pressionado têm exceção funcional, com captura do React. **PENDING-REVIEW** para os elementos comparáveis. |
| Balões e Quotes | Presets e sua publicação administrativa conservam o comportamento existente. | Capturas React. **BLOCKED — REFERÊNCIA AUSENTE** para a página pública nesses presets. |
| Carregamento, vazio, erro e paginação | Estados existentes preservados. Links do cursor ficam abaixo dos recados e o título recebe foco ao navegar entre páginas. | Capturas React. **BLOCKED — REFERÊNCIA AUSENTE** para os quatro estados. |

As diferenças residuais incluem o aviso e os créditos da maquete, o maior contraste do texto editorial, a altura mínima compartilhada da área principal e a área maior do controle real de reação. Os recados, corpos das citações e iniciais da fixture são os mesmos nos dois lados. As comparações medem a largura das colunas, o alinhamento do primeiro cartão, a fonte da citação e o overflow. A aprovação visual cabe aos noivos.

[ZIP de revisão no GitHub](https://github.com/marcioulissescosta-tech/wedding-site-src/blob/handoff-025a-4b-mural-v2/HANDOFF-025A-4B-Mural.zip). PNGs e manifestos da base e do HEAD em 320×780, 390×844, 768×1024 e 1440×900. Para reproduzir, execute `node scripts/demo/compare-ux-025a-mural.ts <diretório-do-protótipo> depois`. As capturas e os testes usam um D1/R2 isolado da demonstração persistente.

## HANDOFF-025A.4C — Privacidade

Base `5330bfab0c8d19835a3ce545e279c840705b8e29` (PR #36). [Contrato de tela](handoff-025a-4c-privacidade-contrato.md) com a origem dos dados, a ordem dos controles e as exceções.

| Estado | Base e correção | Evidência e status |
| --- | --- | --- |
| Abertura | Título genérico à esquerda. Passa a usar a abertura editorial, com o título e a introdução da referência. | Comparação normativa. **PENDING-REVIEW**. |
| Formulários | Duas seções recolhidas dentro de Retenção. Passam a cartões distintos e visíveis, fotografia primeiro, recado em seguida. Limite de 1000 px, gap de 22 px, duas colunas acima de 760 px. | Comparação normativa com a mesma fixture anônima. Campos reais têm rótulo e máscara, botões preservam ações e a âncora do recado recebe foco. **PENDING-REVIEW**. |
| Proteção de dados e retenção | Aviso na introdução e retenção antes dos formulários. Aviso, revisão do canal e retenção ficam no cartão abaixo dos formulários. | O cartão é comparável. A altura varia com o conteúdo jurídico provisório e o prazo real de retenção. **PENDING-REVIEW** visual, com revisão jurídica separada. |
| Solicitação de retirada | O HTML simula validação e confirmação. O React preserva os resultados genéricos do Worker local e anuncia processamento ou falha. | Capturas P das simulações. Sucesso genérico, validação, espera, erro e proteção desabilitada têm evidência funcional React e permanecem **BLOCKED — REFERÊNCIA AUSENTE** para homologação visual específica. |

Os comprovantes têm entrada mascarada e os endpoints preservam a validação, as proteções e o comportamento anônimo. Os campos usam fonte de 16 px para evitar ampliação involuntária de entrada no iOS. A referência tem aviso de maquete e data ilustrativa no rodapé. Os textos do cartão real preservam a política vigente de encerramento e retenção. O aviso definitivo, o atendimento a terceiros e a revisão jurídica continuam pendentes.

[ZIP de revisão no GitHub](https://github.com/marcioulissescosta-tech/wedding-site-src/blob/handoff-025a-4c-privacy-v1/HANDOFF-025A-4C-Privacidade.zip). PNGs e manifestos da base e do HEAD em 320×780, 390×844, 768×1024 e 1440×900. Reproduza com `node scripts/demo/compare-ux-025a-privacy.ts <diretório-do-protótipo> depois`. O comparador usa D1/R2 separados da demonstração persistente e mascara as entradas preenchidas nas capturas.

## Correção transversal pós-HANDOFF-025A.4C — Cabeçalho e rodapé públicos (01/12/2026)

**Motivação:** na Home os links do cabeçalho apresentavam peso maior que nas demais telas; o rodapé usava duas estruturas/classes diferentes, com texto da demonstração local aparecendo apenas em Home e Nossa história.

**Implementação proposta em PR separado:** uniformização do peso `600` dos links de navegação em Home, páginas editoriais e Meu Convite/RSVP; um componente de rodapé público com a mesma identidade visual, link de privacidade/retirada e contador condicionado a sessão autorizado, preservando aviso de demonstração em todas as páginas apenas no modo local.

**Escopo e exceções:** manter links de navegação e atalhos contextualizados por jornada, menu móvel, estados `aria-current`, foco e controle de sessão. Igualdade exigida para tipografia do menu, identidade visual e composição do rodapé — não forçar que páginas com permissões diferentes exponham as mesmas ações ou informações. Não altera o aviso de privacidade, endpoints, Pix nem RSVP.

**Correção no PR #38.** Home, Convite/RSVP e páginas editoriais passaram a usar o mesmo componente, as mesmas regras de tamanho e peso e o mesmo rodapé. As variações por rota ficam no indicador de página atual e na autorização do conteúdo. A faixa de 761–800 px tem espaçamento mais compacto para manter a navegação desktop dentro da viewport no WebKit. O teste da moldura foi incluído nos projetos Playwright.

**Evidências.** [ZIP do HEAD do PR #38](https://github.com/marcioulissescosta-tech/wedding-site-src/blob/ux-002d-public-shell-v1/PR-38-moldura-publica.zip). As pranchas confrontam as dez rotas em 320×780, 390×844, 768×1024 e 1440×900, com menu aberto em mobile e rodapés com e sem convite. Reproduza com `node scripts/demo/compare-public-shell.ts`. **PENDING-REVIEW** para homologação visual.

## HANDOFF-025B.1 — Mural administrativo

A prévia de Cards deixa a classificação inicial **FAIL** e passa a **PENDING-REVIEW** com o mesmo renderizador editorial da publicação. A fila, as confirmações e os drawers comparáveis permanecem em revisão. Balões, Quotes, revogação, concorrência e erro seguem **BLOCKED — REFERÊNCIA AUSENTE** para aceite visual específico. A [matriz 025B](handoff-025b-matriz-auditoria.md#025b1--resultado-para-homologação) registra as divergências, o recorte equivalente, a fixture e as evidências.

## HANDOFF-025B.2 — Convidados e RSVP

O ajuste elimina o recorte de abas e filtros e adapta a tabela à largura útil da área de Convidados. A comparação dos estados equivalentes está em revisão. A exportação HTML foi verificada com busca e situação ativas e consulta completa no servidor. A [matriz 025B](handoff-025b-matriz-auditoria.md#025b2--convidados-e-rsvp) registra os critérios, os estados sem referência e o pacote de evidências.

## HANDOFF-025B.3 — Presentes e Pix administrativo

Catálogo, filtros, edição e revisão de recados estão em revisão nas quatro larguras. O editor distingue a configuração Pix vigente, a proposta pendente e o formulário de nova proposta. As operações financeiras reais e as contribuições avulsas têm evidência funcional e ficam **BLOCKED — REFERÊNCIA AUSENTE** para aceite visual. A [matriz 025B](handoff-025b-matriz-auditoria.md#025b3--presentes-e-pix) vincula contrato, divergências, repertório de estados e evidências.

## HANDOFF-025B.4 — Galeria administrativa

Envios, Álbuns e Apresentação têm comparações no mesmo evento e estado fictícios. A página e o drawer adaptam tabelas à largura útil. O carrossel de prévia opera sem gravar a escolha. Operações reais de mídia, moderação, auditoria e presets completos têm evidência funcional e ficam **BLOCKED — REFERÊNCIA AUSENTE** para aceite visual. A [matriz 025B](handoff-025b-matriz-auditoria.md#025b4--galeria) vincula o contrato e as capturas.

## HANDOFF-025B.5 — Conteúdo do site administrativo

Playlist, Dress-code e Capa têm comparações em quatro larguras. O diagnóstico distinguiu o expansor público da Playlist do drawer administrativo e registrou a revalidação após `toggle` agrupado. A [matriz 025B](handoff-025b-matriz-auditoria.md#025b5--conteúdo-do-site) reúne diferenças, evidências e estados **BLOCKED — REFERÊNCIA AUSENTE** para avaliação visual.

## HANDOFF-025B.6 — Navegação e Resumo administrativo

A moldura das seis rotas tem comparações em quatro larguras, com pares de faixa inicial e foco em Galeria. A pista de continuidade móvel e a rolagem do item atual preservam a faixa horizontal do protótipo. As verificações funcionais cobrem a URL da subaba ao cancelar saída, o destino do Access, o retorno após perder autenticação e os totais do Resumo. A [matriz 025B](handoff-025b-matriz-auditoria.md#025b6--navegação-e-resumo) vincula o contrato e as capturas. A moldura aguarda homologação. O interior do Resumo permanece **BLOCKED — REFERÊNCIA AUSENTE**.

## HANDOFF-025C — Revisão do HEAD integrado

O [relatório de homologação](handoff-025c-relatorio.md) registra a base após #45, o checklist de telas, UX-CA-001–012, os contratos de segurança e os bloqueios remanescentes. As classificações das seções anteriores são históricas. O índice e o manifesto do ZIP integrado identificam as imagens e os logs válidos para a revisão atual.
