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

A comparação usa os mesmos valores editoriais e imagem geométrica do D1/R2 descartável. O HTML recebe a mesma foto no slot original. Sua nota de edição e legenda ilustrativa são controles de demonstração. A aplicação mantém a indicação da simulação local e o rodapé de privacidade, sem a data e a atribuição da imagem ilustrativas do HTML. A grade usa os rótulos dos atalhos sem numeração decorativa. O véu da capa é mais escuro para manter o contraste do texto mesmo com uma foto clara. Os botões mantêm alvo de pelo menos 44 px e navegação por teclado. Essas diferenças ficam submetidas à revisão visual.

Para reproduzir, execute `node scripts/demo/compare-ux-025a.ts <diretório-do-protótipo> depois` no commit sob revisão. O script valida o hash do HTML, publica a foto sintética em estado descartável e grava PNGs com o manifesto em `.wrangler/handoff-025a-visual`. Para a base, execute a mesma comparação com `antes` sobre o frontend do PR #31. O ZIP de revisão usa apenas imagens e manifestos.

As demais páginas e os estados sem referência permanecem com as classificações iniciais desta matriz. O aceite da Home e a conclusão do 025A dependem da revisão e da cobertura restante.
