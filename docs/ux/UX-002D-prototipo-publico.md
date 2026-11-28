# UX-002D — Protótipo navegável do site público (v0.1)

**Status: proposta para revisão, não aprovada.** Criado depois do feedback positivo sobre a reorganização de Recados aos noivos na administração (UX-002C v0.3). Este documento pertence à branch **documental** `ux-002-prototipos-admin`. Nenhuma alteração em `main`, SDD, APIs, dados de produção ou Cloudflare.

## Objetivo e escopo

Prototipar o conjunto de jornadas do **convidado**, com comportamento adequado para celular, antes de estabelecer contratos no SDD ou mandar o Codex implementar.

O HTML independente `Protótipo-Público-UX-002D-v01.html` foi entregue em ZIP nesta conversa (não versionado neste commit). Ele utiliza **somente dados fictícios em memória**, nunca processa pagamentos, credenciais, imagens, autorizações ou solicitações remotas. Não deve ser confundido com o site real ou com prova de segurança/acessibilidade.

**Inventário de nove rotas, conforme `shared/publicRoutes.ts`:** `/` (Início), `/nossa-historia`, `/evento`, `/hospedagem`, `/galeria`, `/presentes`, `/mural`, `/privacidade` e `/convite`. O protótipo usa **hashes internos** para navegação local e não representa a implementação de roteamento definitivo.

## Arquitetura de navegação proposta

- **Desktop:** marca Luzia & Marcio à esquerda, navegação pública horizontal com itens claros e botão persistente **Meu convite** à direita.
- **Mobile:** marca e ação Meu convite acessíveis; demais seções em faixa de navegação horizontal com rolagem. É uma **hipótese inicial**, não um padrão aceito como o menu lateral da administração: validar se haverá menu condensado melhor em 320px.
- **Páginas internas:** título e descrição da jornada no topo; uma ação principal visível por painel; blocos de conteúdo com leitura clara; feedback contextual e indicações explícitas de ações sensíveis.
- **Acesso:** na aplicação existente, as páginas anônimas são `/`, `/convite`, `/privacidade` e demais páginas são restritas por convite. O HTML utiliza apenas a opção **Simular acesso ao convite**; as guardas reais continuam sendo requisitos imutáveis. O catálogo de presentes no protótipo é demonstrativo e visível mesmo sem convite, apenas para facilitar avaliação — **não replicar essa exceção no produto**.

## Modelo dos fluxos

### P-01 — Convite e RSVP

A página Meu convite tem dois estados: entrada por código de grupo e visualização do grupo fictício. O grupo contém respostas individuais de **convidados nominais** e **acompanhantes**. Apresentar contadores e abas de status `Todos / Pendente / Confirmado / Não irá` para ajudar a encontrar pessoas, botões explícitos de Confirmar ou Não irá, confirmação antes de efetivar mudança, opção de adicionar acompanhante fictício e substituir acompanhante respeitando a diferença de modalidade. Persistência do real é por participante; vagas nominais são intransferíveis. O prazo fechado exibe estado somente leitura. O protótipo não implementa autenticação, prazo, desafio antiabuso ou concorrência.

### P-02 — Presentes e recados

Catálogo visual com imagem fictícia, nome, valor e ação `Ver presente`. Um painel contextual mostra instrução de Pix **sem QR real** e formulário de identificação/recado **opcional**, com autorização separada para publicação no Mural. Registros de contribuição e recado **não confirmam** recebimento financeiro. Mensagens sem consentimento permanecem privadas. Os estados/links reais deverão respeitar `src/gifts/GiftsPanel.tsx` e o fluxo `shared/messages.ts`. **Pendência:** o protótipo v0.1 simplifica a ordem de identificação/recado/Pix e ainda não simula um Pix copiável ou QR bancário validado; avaliar a sequência preferida pelo convidado.

### P-03 — Mural

Expor apenas mensagens **aprovadas e autorizadas**, com layout de cards e retorno contextual à página de presentes para escrever um recado. Estados de moderação pertencem à administração, não ao público. No produto, o layout deve seguir a apresentação publicada no SDD e o componente público real; o HTML é somente referência conceitual.

### P-04 — Galeria colaborativa

Separar **fotos publicadas** e a ação **Enviar fotos**, com seleção de arquivos, consentimento explícito, estados de envio/pendência e aviso de que os noivos farão moderação. Requisitos já existentes: máximo 10 fotos por lote, 15.000.000 bytes por original JPEG/PNG/WebP e 50 fotos por convite. Após envio real, cada foto possui comprovante privado que permite retirada em `/privacidade`. O protótipo gera **um comprovante fictício de lote** apenas para representar a tela; **não implementar essa simplificação no produto**, que exige comprovante individual por foto. No protótipo nenhum arquivo é transmitido.

### P-05 — Privacidade / retirada

`/privacidade` é acessível sem convite, mantendo a entrada de comprovante para solicitação de retirada de foto. A redação e o aviso legal são placeholders, não documentos finais. A retirada real deve preservar o efeito de despublicar e bloquear mídia, sem divulgar a existência de dados por descoberta de comprovantes. A retirada de autorização de recado também existe na aplicação real e **precisa entrar no protótipo de próxima revisão**, pois v0.1 mostra apenas foto.

### P-06 — Evento, dress-code, playlist, história e hospedagem

As páginas auxiliares exibem hierarquia de conteúdo de demonstração e convite para navegação contextual. A prévia de dress-code é meramente ilustrativa. **Não** inferir data/hora/endereço oficiais a partir dos placeholders. Playlist/Dress-code real é conteúdo protegido por convite e só publicado após revisão editorial.

## Matriz resumida de ações e estados

| Jornada | Ação principal | Estado de retorno | Garantia antes do Codex |
|---|---|---|---|
| Convite | Acessar código válido | Grupo e participantes | Autenticação e sessão reais; destino restrito |
| RSVP | Confirmar/Não irá | Resposta individual | Limites, prazos, auditoria, conflito e confirmação |
| Acompanhante | Adicionar/substituir | Participante atualizado | Vaga adicional autorizada e histórico |
| Presente | Abrir item | Detalhe + Pix + recado | Pix validado e não confundir declaração com pagamento |
| Recado | Registrar | Privado ou pendente de moderação | Consentimento e comprovante privado quando aplicável |
| Galeria | Enviar fotos | Pendente + comprovantes individuais | Limites, privacidade, retoques, retries e consentimento |
| Privacidade | Solicitar retirada | Resposta não enumerável | Proteção contra abuso e despublicação efetiva |
| Mural | Ler mensagens | Apenas aprovadas | Não vazar mensagens privadas ou pendentes |
| Evento | Abrir playlist/dress-code | Conteúdo publicado | Mesmos componentes e revisão do editorial aprovado |

## Roteiro de avaliação do usuário

1. Em desktop e celular, encontrar **Meu convite**, ativar simulação e atualizar o estado de Ana; confirmar que a mudança não afeta Bruno.
2. Adicionar acompanhante com nome completo, reconhecer limite de vagas e distinguir nominal de adicional.
3. Visitar Presentes, abrir presente, preencher recado e observar que consentimento para o Mural é separado do registro.
4. Visitar Galeria, identificar o que está publicado versus o que aguarda moderação, escolher fotos, consentir, simular envio e guardar comprovante fictício.
5. Em Privacidade, reconhecer como retirar a autorização mesmo depois de sair do convite.
6. Verificar a legibilidade e navegação no celular, com prioridade na sequência **navegação → tarefa → confirmação**.
7. Registrar ajustes antes de elaborar wireframes definitivos e atualizações do SDD.

## Validação e limitações

- JavaScript embutido no HTML extraído e validado com `node --check`; arquivo ZIP verificado no container.
- A tentativa de executar Playwright não pôde iniciar: **executável do Chromium ausente no ambiente**. Não há afirmação de homologação visual, acessibilidade ou funcionamento em browsers reais.
- Simulações não guardam dados após recarga e não representam integrações bancárias, Cloudflare Access, Worker, banco ou R2.
- **UX-002D v0.1 é a primeira rodada pública**, não o fechamento de UX-002B/UX-002C. Próximas revisões devem prover protótipos para casos de erro/loading/convite expirado, retirada de recado, comprovante por foto, preview WYSIWYG e responsividade aprovada.
- Aprovação de UX/protótipo → registro no SDD → aprovação do SDD → Codex, sem inversão.

**Sem alteração de SDD, código funcional, PR, merge ou deploy.**


## UX-002D v0.2 — Consolidação após revisão de modelos visuais pelo casal (28/11/2026)

**Origem:** feedback explícito do usuário acompanhado de referências visuais de sites de casamento, mosaico e convites impressos. **Direção aprovada para o protótipo**, sujeita a homologação visual da versão v0.2; não autoriza implementação nem modificação imediata do SDD. O fluxo de estados do convite foi aceito expressamente.

### Matriz de decisões por página

| Página | Direção de UX aceita | Alteração em relação a v0.1 |
|---|---|---|
| Início | Hero **fotográfico** em tela ampla, com texto tipográfico sobre foto e CTA claro; imagem de fundo **administrável em Conteúdo do site** | Prévia e ajuste de enquadramento para desktop/mobile, opção de trocar imagem e fluxo separado de salvar rascunho/publicar |
| Nossa história | **Manter composição v0.1** | Somente refinamento de integração visual |
| O evento | **Manter disposição v0.1** | Adicionar **Hospedagem** como mais um card/área da página; texto, links e transporte permanecem editáveis |
| Hospedagem | **Remover como página independente** | Descontinuar navegação `/hospedagem` quando o SDD for atualizado; planejar redirect/compatibilidade de links existentes; conteúdo editorial não se perde |
| Galeria | **Fotos prioritárias em mosaico; metáfora de álbum físico** | Página de livro, nome do álbum em letra cursiva, mosaico de fotos “coladas”, rolagem vertical para ver mais fotos do mesmo álbum, navegação por setas, nomes discretos e gesto horizontal para virar página/álbum |
| Enviar fotos | **Separar completamente da galeria** | Nova página privada `/enviar-fotos` como candidata de rota canônica; formulário, consentimento, limite de lote e comprovantes por foto permanecem necessários |
| Presentes | **Manter disposição v0.1** | Contratos Pix/recado preservados |
| Mural | **Manter disposição v0.1** | Moderação e consentimento permanecem contratos de backend |
| Privacidade | **Manter e prosseguir** | Incluir também retirada de autorização de recado; conservar acesso anônimo às retiradas |
| Meu Convite | **Convite virtual como papelaria de casamento**, inspirado por referência floral fornecida | Convite estilizado com nome do grupo, data/horário/local quando cadastrados; RSVP em **segunda página** `/convite/presenca` (rota candidata); nome da página/menu permanece **Meu Convite**, nunca “Meu grupo” |

### Contrato aprovado da jornada Meu Convite → RSVP

**1. Exibir convite:** após acesso autorizado por link/código de **grupo**, apresentar convite decorativo semelhante a impresso em papel especial, com nome correto do grupo, nomes dos noivos, data, horário, local/endereço **do evento configurado**, sem inventar dados que estejam vazios. Deve suportar foto/florais apropriados a mobile e desktop. Não tornar dados de convite privados visíveis sem autorização real.

**2. Convite não finalizado e prazo aberto:** exibir CTA único **“Confirme sua presença”**, levando a página distinta de RSVP técnico, que mantém o desenho de lista de participantes nominais e acompanhantes da v0.1, status e edição conforme vagas autorizadas.

**3. Convite finalizado, prazo ainda aberto:** exibir mensagem de acolhimento **“Obrigado por confirmar a presença”** e ação secundária **“Ver ou alterar confirmações”**. Alterações obedecem às regras existentes de prazo e auditoria; a ação não significa confirmação de todos os convidados, pois respostas são individuais.

**4. Prazo encerrado:** exibir **“Obrigado por confirmar a presença”** e ação **“Ver confirmações”**, levando à mesma visão técnica em **somente leitura**, com aviso do prazo encerrado. Não liberar mutações pelo layout nem por endpoint; fechamento sem finalização prévia requer cuidado de redação e validação na homologação.

**5. Retorno:** da página RSVP técnica, disponibilizar **“Voltar ao Meu Convite”** sem perder sessão; diferenciação de layout entre o convite acolhedor e formulário funcional.

**6. Segurança:** `/convite` atual é ponto de entrada anônimo; a renderização do conteúdo do grupo exige sessão de convite válida. A nova rota técnica proposta deve ser protegida com o mesmo mecanismo. Antes de alterar roteamento em código, decidir preservação de destino após login e acessibilidade por URLs diretas.

### Galeria — parâmetros a preservar

- O **livro** é metáfora de apresentação, não divisão de dados. Cada página representa um álbum autorizado; não vazar álbuns privados. Imagens aprovadas apenas.
- Fotos dominam área; nome do álbum manuscrito no topo, abas discretas opcionais; **mosaico responsivo** com diferentes proporções; sem esticar foto original. O scroll vertical carrega mais do mesmo álbum.
- Troca de álbum por **setas**, seletor nominal e **swipe**, sem converter scroll vertical acidental em troca; respeitar `prefers-reduced-motion`, foco, teclado e controles acessíveis. Não depender apenas da animação 3D.
- Evitar pré-carregar todas as fotos, usar carregamento progressivo de thumbnails, preservando performance e memória no mobile. A implementação final deve aplicar as regras de visibilidade e publicação do álbum existentes.
- A nova rota de **Envio de fotos** deve continuar acessível somente por convite, com máximo 10 por lote, 15.000.000 bytes/original, 50 por convite, consentimento, moderação e **comprovante individual por foto**. Retirada em Privacidade.
- **Imagens do protótipo v0.2 são recortes das referências anexadas pelo usuário**, apenas ilustrativos para composição; não reutilizar como acervo de produção sem licenciamento/autorização e substituição por fotos próprias.

### Gestão da foto de capa em Conteúdo do site

UX exige editor dedicado à **foto de hero** com seleção, prévia fiel no contexto real da home, ajuste de enquadramento/crop para breakpoints, texto alternativo ou indicação decorativa, sinalização “alterações locais/rascunho salvo/versão publicada” e controle explícito de publicação. Imagem precisa ser armazenada e entregue com segurança, versionada e sujeita às políticas de privacidade/visibilidade. O UX-002D v0.2 inclui **um HTML demonstrativo administrativo** somente para avaliação. Upload e aprovação real de mídia requerem SDD e backend futuros.

### Arquivos demonstrativos UX-002D v0.2

O ZIP `Prototipo-UX-002-publico-v02.zip` foi produzido na conversa e contém:
- `Prototipo-Publico-UX-002D-v02.html`: páginas públicas, convite floral e RSVP separável, galeria em livro, envio independente, outras jornadas.
- `Prototipo-Admin-Capa-Home-v01.html`: demonstração isolada do editor administrativo da foto de fundo, incluindo enquadramento e prévia.
- `assets/`: ilustrações derivadas das imagens de referência do usuário, somente para testar layout.
- `LEIA-ME.txt`: instruções para abrir offline.

**As duas peças são protótipos HTML locais sem integração Cloudflare, D1, R2, pagamentos, dados reais, publicação, autenticação ou envio de conteúdo**. A navegação interna usa identificadores `#` para simular páginas; rotas propostas `/enviar-fotos` e `/convite/presenca` precisam ser decididas formalmente antes de codificar.

### Cenários de aceite desta rodada

1. Home: visualizar hero desktop e mobile; editar imagem no mock administrativo, alterar recorte, salvar rascunho e publicar **apenas simuladamente**.
2. Evento: confirmar que hospedagem virou **card interno** e não há item Hospedagem no menu.
3. Meu Convite: simular acesso; observar convite floral com nome de grupo e informações do evento, e testar estados “aberto”, “finalizado” e “prazo encerrado”.
4. RSVP: entrar por CTA e voltar ao convite; confirmar que edição está indisponível após prazo e que status são individuais.
5. Galeria: verificar álbum “Cerimônia”, rolar para carregar mais fotos, virar para “Família” com botão/aba/gesto; avaliar se a metáfora visual funciona em mobile.
6. Envio: validar que formulário aparece somente na página separada, consentimento e comprovante **por foto**.
7. Percorrer Presentes, Mural, História e Privacidade para garantir continuidade e clareza de nomenclatura.

**Validação executada:** verificação `node --check` do JavaScript embutido nos dois HTMLs e `unzip -t` do pacote. Tentativas de abrir o HTML via `file://` e servidor local usando Playwright/Chromium retornaram **`ERR_BLOCKED_BY_ADMINISTRATOR`**; portanto **não houve teste automatizado em navegador nem homologação visual real**. Tarefas de desenho e regras legais/persistência continuam em aberto.

**Governança:** esta atualização é documental, na branch UX-002. O SDD, `main`, Workers, D1/R2 e deploy permanecem inalterados. Nenhum PR, merge ou implementação funcional está autorizado.
