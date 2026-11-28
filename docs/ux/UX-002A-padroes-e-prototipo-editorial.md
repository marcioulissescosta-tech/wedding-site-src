# UX-002A — Padrões de interação e protótipo editorial navegável (versão 0.1)

**Status: proposta para avaliação, NÃO aprovada.** Base SRC `main` em `9cb39a9edd012d1b2e0ba9db0ce52ea570ff245d`. Fundamento: UX-001 na branch `ux-001-auditoria-jornadas`, commit `d323c5e0c0bd0f41b04fdf9ad3bd0bf999d38876`. **Não há mudança de código, SDD, API ou banco** nesta etapa.

## Objetivo e demonstração

Validar **navegabilidade, posição de elementos, hierarquia de ações e padrão de edição** na administração com dois catálogos diferentes: Playlist e Dress-code. Um protótipo HTML/CSS/JS **standalone** foi criado como artefato de revisão da conversa, com **120 músicas sintéticas**, 4 seções e 20 cores sintéticas. Não usa Workers, Access, D1 ou R2; os dados existem apenas na memória da página e são descartados ao fechar/recarregar. O protótipo **não está neste commit do GitHub**: deverá ser preservado/versionado no repositório junto com os demais protótipos **após avaliação inicial**, antes de passar ao SDD.

**Decisões ainda abertas:** catálogo de centenas de músicas (limites atuais: 8 seções x 8 itens), semântica de importação em lote, padrão final de navegação lateral no mobile, editor contextual em drawer versus página, disposição das ações destrutivas, nome e agrupamento das subáreas. Não presumir aprovação implícita desses padrões.

## 1. Mapa de navegação proposto — administração

```text
ADMIN
├─ Resumo
├─ Conteúdo do site
│  ├─ Visão editorial / status por seção
│  ├─ Páginas informativas: Início, História, Evento, Hospedagem, FAQ
│  ├─ Playlist da festa  ← lista compacta / editor contextual / prévia / publicação
│  └─ Dress-code         ← lista compacta / editor contextual / prévia / publicação
├─ Convidados
│  ├─ Grupos e convites
│  ├─ Detalhes de grupo / participantes / RSVP
│  └─ Criação, exportação e auditoria (a definir)
├─ Presentes
│  ├─ Catálogo
│  ├─ Configuração PIX
│  └─ Relatórios
├─ Mural
│  └─ Moderação
└─ Galeria
   ├─ Álbuns e fotos
   ├─ Envios recebidos (moderação)
   └─ Apresentação / configurações
```

**Público, a validar em UX-002B:** Início, Nosso convite (código/RSVP), O evento (detalhes/playlist/dress-code), Nossa história, Hospedagem, Presentes/PIX, Galeria (Ver/Enviar), Mural, Privacidade (retiradas). Manter restrição por convite em todas as rotas atuais e preservar a exceção pública de retirada.

## 2. Wireframe descritivo — editor de catálogos em desktop

```text
┌────────────┬────────────────────────────────────────────────────────────┐
│ Menu admin │ Breadcrumb: Administração / Conteúdo do site / Playlist   │
│            │                                                            │
│ Conteúdo ● │ TÍTULO DA PÁGINA                 [Prévia] [Publicar versão] │
│ Convidados │ Evento selecionado  [Rascunho salvo] [Publicada: v3]       │
│ Presentes  │ [Playlist] [Dress-code]                                   │
│ Galeria    │ [4 seções]  [120 músicas]  [0 alterações não salvas]       │
│            │                                                            │
│            │ Músicas da playlist                    [+ Adicionar música]│
│            │ [Buscar música/artista] [Filtrar seção]                    │
│            │ #  Música                 Artista          Ações           │
│            │ 1  Música fictícia 001    Artista 1        Editar ↑ ↓     │
│            │ 2  Música fictícia 002    Artista 2        Editar ↑ ↓     │
│            │ ... 12 linhas / página  [Anterior] [Próxima]              │
│            │                                                            │
│            │          [Despublicar] [Descartar] [Salvar rascunho]       │
└────────────┴────────────────────────────────────────────────────────────┘

Ao editar/adicionar:
┌──────────────────── LISTA ──────────────────────┬──────────────────────┐
│ A lista e os filtros permanecem ao fundo        │ EDITAR MÚSICA        │
│                                                  │ Título               │
│                                                  │ Artista              │
│                                                  │ Seção                │
│                                                  │ [Cancelar] [Aplicar] │
└──────────────────────────────────────────────────┴──────────────────────┘
```

**Tablet:** menu adaptado ao espaço, lista com rolagem horizontal mínima quando necessário, barra de ação visível, drawer com largura limitada.

**Mobile (320–390px):** navegação principal compacta, título e contexto acima da coleção, barra de ferramentas empilhada, ações rotuladas com alvos de toque adequados; drawer passa a ocupar a largura disponível. Não depender apenas de hover ou drag & drop. O protótipo contém CSS responsivo, mas a validação visual real ainda é pendente.

## 3. Contrato de posição e comportamento — proposta inicial

| Elemento/ação | Local padrão | Resultado no protótipo | Contrato de produto a especificar no SDD |
|---|---|---|---|
| Navegação | lateral desktop; topo compactado mobile | identifica área atual e contexto | gestão de foco, retorno e autorização |
| Seleção da área | abas Playlist / Dress-code abaixo do cabeçalho | alterna catálogos, protege mudanças locais por confirmação | navegação por URL/subrota versus estado local |
| Buscar e filtrar | acima da tabela | filtra por texto e seção, pagina resultados | persistência ao voltar; busca eficiente >100 itens |
| Adicionar | extremo direito do cabeçalho da coleção | abre drawer com novo objeto | campos obrigatórios, cancelamento e erro de API |
| Editar | ação rotulada na linha | drawer somente do item selecionado | controle de revisão e alterações concorrentes |
| Ordenar | junto ao item | botões ↑/↓ movem dentro da seção | mover entre seções, teclado e inserção em qualquer posição |
| Aplicar edição | rodapé do drawer | atualiza rascunho local, sem publicar | validação da UI e backend |
| Salvar rascunho | rodapé da página/editor | persiste **na memória da simulação** | PATCH versionado, sinalização de revisão |
| Pré-visualizar | topo, junto ao título | diálogo de visualização resumida da simulação | preview de revisão exata, não publicar |
| Publicar | topo, ação primária separada | confirmação e mudança de contador de versão **somente simulada** | revisão atual + confirmação explícita, auditoria, autorização |
| Despublicar | rodapé da área | confirmação e mudança de status **somente simulada** | sem apagar rascunho e sem tornar dados anônimos |
| Descartar | próximo do salvar | confirmação de perda local | preservar último rascunho persistido |
| Alterações pendentes | faixa de status e métricas | indicador visível, alerta de saída | distinguir alterações locais, draft e publicação efetiva |

**Importante:** a posição de botões e o modo de edição ainda são hipóteses. O exemplo usa dialog para prévia e drawer para edição. No produto real, modais exigirão foco preso e restauração, Escape, descrição e bloqueios corretos; o HTML de protótipo **não garante conformidade completa com acessibilidade**.

## 4. Estados a demonstrar no próximo ciclo

- Catálogo vazio, 20, 100 e 300 itens; resultados de busca vazios; filtros e múltiplas páginas.
- Edição de item, troca de seção, reordenação, descarte, rascunho salvo, publicação anterior intacta.
- Preview, confirmar publicar, despublicar, conflito 409, falha de rede, sem autorização, perda de sessão.
- Mudança de área com dados não salvos; volta à lista e foco correto; navegação por teclado e mobile.
- Dress-code com notas longas e grupos muitos itens; locais de texto alternativo e informações adicionais.
- Jornadas do administrador na Galeria, Convidados e Presentes, e depois as nove rotas públicas; esta versão demonstra **somente o editor editorial**.

## 5. Roteiro de avaliação com o usuário (sem backend)

1. Encontrar Playlist e buscar “Música fictícia 064”; observar clareza do filtro e paginação.
2. Editar o artista, mudar a seção e perceber que existe alteração **não salva**.
3. Aplicar, salvar o rascunho e visualizar a prévia; distinguir salvar de publicar.
4. Publicar, confirmar a ação e reconhecer o estado publicado.
5. Mudar para Dress-code, editar uma cor/observação e retornar sem perder contexto.
6. Repetir os passos no celular; verificar legibilidade, acesso ao menu, rolagem e disposição dos botões.
7. Registrar o que ficou confuso, controles ausentes, preferências de layout e correções antes da aprovação.

## 6. Aprovação, implementação e próximos entregáveis

**Gate UX-002A:** revisar o modelo de navegação e as regras de posição/edição. **Gate UX-002B:** apresentar wireframes navegáveis também para Convidados, Galeria, Presentes, Mural e jornadas públicas; comparar modelos desktop/mobile; revisar até haver aceitação explícita. Depois, versionar protótipos finais junto ao SDD, publicar decisões aprovadas e critérios de aceite. **Só então criar handoff de implementação** que referencie commits imutáveis e inclua evidências visuais obrigatórias.

**Não alterar ou aprovar automaticamente limites de catálogo**: antes de implementar suporte a 100+ músicas, revisar validação server-side, payload, dados, conflitos, persistência, custo e migrações; o cenário de 120 músicas no protótipo é puramente ilustrativo e **excede o modelo vigente do SDD/SRC**.

**Restrições:** branch só documental; nenhuma alteração no SDD, código do produto, `main`, PR, merge, deploy ou Cloudflare remota. Nenhuma tela está aprovada até avaliação do usuário.


## 7. Revisão UX-002A v0.2 — feedback direto do usuário (28/11/2026)

**Aprovado conceitualmente:** manter **menu lateral administrativo**, por ser mais claro que a navegação em links no cabeçalho. Isso **não aprova** automaticamente a versão final de cada tela nem libera implementação.

**Alterações solicitadas e incorporadas ao protótipo HTML de revisão:**

| Observação | Decisão para o modelo de referência | Como validar |
|---|---|---|
| Card “Não · Alterações locais” ambíguo | Mostrar **Estado do rascunho: Salvo / Não salvo**; status textual do rascunho logo abaixo do cabeçalho. Nenhum “Não” sem contexto. | Editar uma música, conferir status “Não salvo”, salvar e confirmar retorno a “Salvo”. |
| Não havia cadastro de seções | Incluir **+ Nova seção** próximo ao cabeçalho de seções; permitir **Editar seção** e **Excluir seção vazia** na seção selecionada; usar drawer com nome obrigatório e proteção de descarte, sem publicação automática. | Criar uma seção “Primeira dança”, observar nova aba, renomear, adicionar música e salvar o rascunho. |
| Filtro em dropdown prejudica orientação | Substituir seletor “Filtrar por seção” por **abas horizontais** (Todas, Cerimônia, Recepção...) com contagem; cada nova seção gera nova aba na sequência. Busca textual permanece acima da lista e atua sobre a aba selecionada. Para centenas de seções, testar rolagem horizontal e alternativa acessível. | Trocar entre abas, pesquisar música, criar nova seção e encontrar a aba imediatamente. |
| Pré-visualização era lista técnica desconectada do site | Abrir **prévia visual da página pública /evento**: marca/navegação ilustrativas, título “O nosso evento”, bloco expansível Playlist ou Dress-code e conteúdo agrupado tal como um convidado verá. Prévia lê **rascunho salvo**, não alterações locais nem versão publicada. | Salvar, abrir prévia, expandir/recolher o bloco, alternar Playlist/Dress-code e verificar agrupamento das seções. |

**Limitação de fidelidade ainda explícita:** a prévia v0.2 é uma **maquete visual da página /evento**, construída no HTML standalone do protótipo, e **não é ainda uma renderização pelo componente React público real**. No produto final o contrato será prévia “WYSIWYG” reutilizando componentes públicos, design tokens e estados reais, sem vazamento de rascunho via rota de convidados. A fidelidade visual deverá ser validada no UX-002B e na homologação com capturas comparativas.

**Sem mudanças no modelo de dados:** a simulação de 120 músicas excede o limite atual de 8×8; não autoriza alterar esse teto sem decisão no SDD e testes de APIs/back-end.

**Ações ainda não aprovadas:** menu lateral está aceito como direção arquitetural, mas navegação final e comportamento mobile; título exato dos botões; deleção de seção com itens (proposta inicial bloqueia até esvaziá-la); organização de grandes quantidades de seções; prévia responsiva e fidelidade dos dados reais; requisitos de importação em lote. Rever com o usuário antes de especificar ou codificar.


## 8. UX-002B — Proposta navegável para Convidados e Galeria (v0.1)

**Status:** protótipo exploratório para revisão; **não homologado**. Artefato HTML standalone disponibilizado na conversa junto ao UX-002A v0.2 em ZIP; nenhum deploy ou banco conectado. O arquivo não é parte do código funcional ou deste commit. A verificação sintática do script do HTML passou; a automação de navegador no ambiente atual foi bloqueada administrativamente, portanto **não alegar inspeção visual automatizada**.

**Âmbito e continuidade do padrão:** manter menu lateral da administração (direção aceita pelo usuário), área atual em destaque, cabeçalho contextual, subnavegação horizontal, métricas compactas, ferramentas de busca/filtro acima da coleção, lista compacta com ação contextual, drawer para edição/detalhe e diálogo de confirmação para ações que publicam ou rejeitam. Todas as ações do HTML são simuladas com dados fictícios em memória.

### Convidados — fluxo demonstrado

- Subáreas propostas: **Grupos e convites**, **RSVP e participantes**, **Auditoria** (esta última ainda somente conceitual).
- Busca por nome do grupo, filtros por estado, paginação e contadores acima da lista.
- **Abrir grupo** mostra detalhes, número de participantes/confirmados/pendentes sem despejar todos os formulários.
- **Editar grupo** entra em edição contextual. **Novo convite** abre formulário separado, sem confundir criação e consulta.
- Conteúdo fictício: 42 grupos. **Ainda não reproduz** todos os contratos reais de RSVP, expiração, link rotacionado, anonimização, CSV ou auditoria. São próximos itens a prototipar.

### Galeria — fluxo demonstrado

- Subáreas propostas: **Envios recebidos**, **Álbuns e fotos**, **Apresentação** (esta última somente conceitual).
- **Envios recebidos** inicia como fila compacta, com filtros de estado; cada item abre drawer para prévia fictícia, alt/legenda e ações explícitas.
- **Aprovar e publicar**, **Rejeitar** e **Despublicar** exigem uma confirmação textual antes de alterar **estado simulado**; não retornam dados para convidados.
- **Álbuns e fotos** tem lista separada, com status e contagem; abre detalhe contextual. O álbum sistêmico **Fotos Enviadas** é identificado.
- Conteúdo fictício: 36 fotos e 13 álbuns. As operações ainda **não são o contrato final** de autorização, moderação, retenção ou privacidade; as garantias definidas em HANDOFF-020 continuam intocáveis.

### Critérios de avaliação antes do próximo protótipo

1. Convidados: o usuário consegue encontrar um grupo, compreender a diferença entre RSVP e status de convite, abrir detalhe, editar e retornar preservando a busca?
2. Galeria: o usuário compreende imediatamente a diferença entre álbuns publicados e fotos ainda **pendentes** de moderação? A ação de publicar está claramente diferenciada de revisar uma foto?
3. Navegação lateral: fica clara a relação entre área, subárea e objeto? Como deve ser a expansão no mobile, sem rolagem horizontal excessiva?
4. Posicionamento: botão principal de página, busca, filtros, ações de linha, confirmações e rodapé do editor seguem o padrão aceito no UX-002A?
5. Anotar falhas de uso, dúvidas e alterações solicitadas; só depois incorporar novos contratos ao SDD. O protótipo **não prova** acessibilidade, fidelidade visual real, conformidade jurídica ou compatibilidade com dados reais.

**Próximos blocos:** detalhar RSVP/participantes e geração segura de convites; fluxo completo de foto, publicação, retirada e álbuns; Presentes/PIX; Mural; interfaces públicas. Aprovação e implementação continuam em gates distintos.


## 9. UX-002B v0.2 — RSVP por participante, sem duplicar gestão de grupos

**Feedback expresso do usuário:** as abas **Grupos e convites** e **RSVP e participantes** estavam redundantes. A distinção por propósito abaixo passa a nortear a revisão dos protótipos; **não é autorização de desenvolvimento nem mudança do SDD**.

| Aba | Unidade principal | Finalidade | Interações |
|---|---|---|---|
| **Grupos e convites** | Grupo/convite | Identificar grupos com respostas incompletas, expedir ou compartilhar convites, criar/editar grupos, revisar vagas e manter informações coletivas. | Busca e filtro por grupo/estado, painel do grupo, criar/editar convite, acesso aos participantes contextualmente. Mantém a abordagem da versão anterior. |
| **RSVP e participantes** | Pessoa individual | Acompanhar todas as pessoas vinculadas aos convites, independentemente do status do grupo, permitindo visualizar cada resposta e abordar indivíduos. | **Tabela individual** com **Nome do convidado**, **Grupo do convite**, **Tipo (Nominal / Acompanhante)**, **Estado (Pendente / Confirmado / Não irá)** e **Ações: Enviar convite**. Busca por pessoa ou grupo, filtro por status, paginação e contadores individuais. |

### Wireframe orientador — RSVP e participantes

```text
ADMIN / Convidados  >  [Grupos e convites] [RSVP e participantes] [Auditoria]
--------------------------------------------------------------------------------
RSVP individual — participantes
[Participantes: N] [Confirmados: N] [Pendentes: N] [Não irão: N]
[Buscar nome ou grupo...]           [Todos os estados v]
--------------------------------------------------------------------------------
Nome do convidado | Grupo do convite | Tipo         | Estado       | Ações
Ana Silva         | Família Costa    | Nominal      | Pendente     | Enviar convite
Bruno Oliveira    | Amigos faculdade | Acompanhante | Confirmado   | Enviar convite
Clara Almeida     | Padrinhos        | Nominal      | Não irá      | Enviar convite
--------------------------------------------------------------------------------
Exibindo 1–8 de N                                      [Anterior] [Próxima]
```

Na simulação HTML v0.2, a ação **Enviar convite** abre painel contextual com destinatário, grupo, tipo, estado e **mensagem personalizada copiável**, sem envio externo. Esse comportamento é provisório, visando testar posição/descoberta da ação sem criar credenciais falsas.

**Decisão funcional a especificar antes do Codex:** a arquitetura vigente utiliza **credencial e link associados ao grupo do convite** (ver `shared/admin.ts`, `IssuedInvitation` e o modal em `admin/src/AdminApp.tsx`: “Compartilhe o link ou o código somente com o grupo”). Não há emissão nem armazenamento de credenciais individuais nesta implementação. Distinguir:

- **Opção A — Envio individualizado de comunicação, acesso compartilhado de grupo:** mensagem endereçada a uma pessoa, contendo o **link válido do grupo** (obtido de modo autorizado), sem nova credencial por pessoa. Mais alinhada ao modelo vigente, mas implica que o destinatário pode acessar o grupo segundo as permissões atuais. Considerar segurança de reexposição/rotação de credenciais; o protótipo **não produz link válido**.
- **Opção B — Link/credencial exclusiva por participante:** demanda atualização da arquitetura de convite, vínculo de credenciais, autorização, modelo de companheiros, revogação, expiração, auditoria e testes de privacidade; não se deve implementá-la implicitamente só porque o botão diz “Enviar convite individualmente”.

**Pendente de decisão explícita:** optar por A ou B e definir canal de envio (copiar mensagem, WhatsApp, email, integração), possibilidade de contato do convidado e registro de envio, sem presumir que existam telefones/e-mails no D1. A ação “Enviar convite” **não significa que uma mensagem foi enviada** sem confirmação real do serviço. Permitir o envio a “Não irá” pode ser indesejado: definir política de repetição/confirmação antes da implementação.

**Estado da revisão:** código funcional, SDD, autenticação, RSVP e Cloudflare inalterados. O protótipo HTML da conversa contém dados sintéticos; alteração documentada para avaliação do usuário, não aceite final de UX-002.


## 10. Decisão de UX aprovada — envio individualizado com acesso compartilhado do grupo

**Decisão do usuário:** aprovada a **Opção A**: na visão **RSVP e participantes**, cada linha de pessoa disponibiliza a ação **Enviar convite**, gerando **mensagem personalizada destinada àquela pessoa**, mas usando **o link de convite compartilhado do respectivo grupo**. Nenhuma credencial individual por convidado será criada. Esta decisão aprova o **modelo de interação e de acesso**, não a versão final de layout, o canal de envio, nem a implementação.

### Regras vinculantes para o UX-002B e futura formalização no SDD

1. **Identidade e grupo:** a linha exibe nome do convidado, grupo do convite, tipo (Nominal/Acompanhante), status (Pendente/Confirmado/Não irá) e ação contextual **Enviar convite**. Os dados e o grupo são obtidos da fonte autorizada, sem inferência pelo nome.
2. **Mensagem:** gerar texto endereçado à pessoa selecionada (nome correto) e associado ao grupo. O texto contém **somente a credencial/link autorizado para aquele grupo**, jamais credencial de outro grupo. Quem abre o link ainda acessa o grupo segundo a autorização atual.
3. **Fluxo de ação:** clicar em **Enviar convite** abre prévia de mensagem com destinatário, nome do grupo e canal de compartilhamento selecionável. Oferecer pelo menos **Copiar mensagem**, com retorno “Copiado”; não mostrar “Enviado” sem confirmação verdadeira de envio. O botão não efetua comunicação externa automaticamente.
4. **Credencial:** a arquitetura atual apresenta link/código de grupo quando é emitido/rotacionado, mas é preciso verificar se o segredo pode ser recuperado com segurança numa visita posterior. **Não** implementar leitura inversa de hash, reexposição irrestrita do segredo ou rotação automática só para copiar uma mensagem. Se o link não estiver acessível de modo seguro, informar indisponibilidade e oferecer **fluxo explícito e auditado de reemissão/rotação do grupo**, com aviso de que o link antigo deixará de funcionar; respeitar permissões e expiração do convite.
5. **Privacidade:** não pressupor que há email/telefone cadastrado. Não incluir identificadores pessoais em URL ou logs indevidos; preservar Authentik/Access, D1/session/RSVP e auditoria. A personalização não altera permissões ou associa a credencial a uma identidade individual.
6. **Status individual:** diferenciar convites ainda pendentes, confirmados e “Não irá”; a ação de reenviar para alguém que recusou precisa de confirmação contextual para prevenir contato indevido, a definir na revisão do fluxo.
7. **Canal:** permanece **em aberto** a escolha final entre copiar texto, abrir WhatsApp, email e/ou integração efetiva. Não presumir automação, armazenamento de números, entrega ou leitura.
8. **Protótipo:** simular abertura do painel “Enviar convite para [nome]”, mensagem personalizada e aviso claro “Link compartilhado com o grupo”. Em protótipo sem credencial real, mostrar token **fictício, não utilizável**, nunca gerar URL com aparência de link real nem sugerir envio efetivo. Considerar estado de link indisponível e confirmação de reemissão.
9. **Gate:** converter as regras aprovadas em critérios de aceite explícitos no SDD **somente após aprovação dos protótipos completos**. Qualquer mudança na política de emissão/rotatividade deverá ser formalmente aprovada no SDD antes de código.

**Estado:** Opção A aprovada; UX-002B permanece em revisão. Nenhum merge, deploy, alteração de API, UI produtiva ou SDD foi autorizado por esta decisão.


## 11. UX-002B v0.3 — Abas horizontais para filtros de estado em toda a administração

**Feedback e diretriz aprovada pelo usuário:** corrigir a divergência entre o exemplo interativo do chat (opções horizontais) e o HTML (combobox). **Filtros primários de estado devem usar abas/opções horizontais lado a lado**, assim como a navegação por seções de Playlist e Dress-code; aplicar o mesmo padrão às demais telas administrativas.

### Hierarquia de navegação e filtros (não confundir)

1. **Menu lateral:** módulos principais (Conteúdo, Convidados, Presentes, Mural, Galeria).
2. **Abas de subárea:** vistas funcionais de um módulo (Grupos e convites / RSVP e participantes; Envios recebidos / Álbuns e fotos).
3. **Abas de filtro de status:** uma faixa horizontal **dentro da lista**, abaixo da busca, com **Todos + estados relevantes**, exibindo quantidade por estado e seleção destacada. **Essas abas filtram registros; não navegam de página nem alteram o objeto.**

Cada nível terá aparência/hierarquia própria: navegação principal não deve competir visualmente com filtros de status. Em telas estreitas, permitir **rolagem horizontal visível** dos filtros, sem reduzir alvos de toque ou esconder o filtro selecionado. Possível mecanismo de overflow deve ser validado com teclado/leitores de tela e teste real em 320px.

### Aplicação por área

| Área/lista | Filtros horizontais iniciais (proposta; nomes de backend precisam ser mapeados) |
|---|---|
| Convidados → Grupos e convites | Todos · Ativos · Pendentes · Finalizados · Revogados (revisar se “Pendente” é status de convite ou de resposta e evitar ambiguidade) |
| Convidados → RSVP e participantes | Todos · Pendentes · Confirmados · Não irão |
| Galeria → Envios recebidos | Todos · Pendentes · Aprovados · Rejeitados · Despublicados (considerar retirados e excluídos conforme moderação real) |
| Galeria → Álbuns e fotos | Todos · Publicados · Rascunhos (mais visibilidade quando útil) |
| Presentes → Catálogo | Todos · Publicados · Não publicados; incluir regras de edição/exclusão conforme contratos existentes |
| Mural → Moderação | Todos · Pendentes · Aprovados · Rejeitados/retirados, com nomenclatura precisa do domínio |
| Conteúdo → Unidades editoriais | Todos · Publicados · Rascunhos · Despublicados, quando houver listagem de unidades |
| Playlist / Dress-code | Abas das **seções cadastradas**, sem combinar status de item e seção no mesmo nível |

**Regras de funcionamento:** filtro único por faixa; `Todos` padrão; estados exibidos com contagens; troca de filtro reinicia paginação, preserva busca digitada, retorna foco/contexto apropriadamente; busca textual e filtro compõem condição AND; item recém editado que deixa de corresponder ao filtro deve gerar feedback e não desaparecer silenciosamente; filtros relevantes devem persistir ao entrar/sair do detalhe quando a implementação permitir. Quando uma dimensão possuir categorias demais, projetar comportamento responsivo específico sem voltar automaticamente ao combobox.

### Artefato entregue

Protótipo independente **Convidados/Galeria v0.3** atualizado com navegação por abas horizontais de estado, contadores, busca e paginação. Disponível junto ao editorial v0.2 em um ZIP na conversa. Os protótipos são locais com dados fictícios; nenhuma API real, autorização ou deploy envolvido. **A sintaxe JavaScript foi validada com Node `--check`; não há homologação visual em navegador nesta revisão.**

**Aviso de UX/produto:** filtros por estado são uma **diretriz de design aprovada**, mas rótulos, estados disponíveis, contagens server-side, semântica e resultados por módulo ainda precisam de aprovação de telas e formalização no SDD antes do Codex.


## 12. UX-002C v0.1 — Protótipos de Presentes/PIX e Mural

**Status:** modelo exploratório para revisão do usuário, **não aprovado como UI final**. Documento baseado na inspeção da `main`: `shared/gifts.ts`, `shared/messages.ts`, `admin/src/GiftsAdmin.tsx`, `admin/src/MessagesAdmin.tsx` e `admin/src/MuralPresentationAdmin.tsx`. Artefato HTML standalone `03-Presentes-e-Mural-v01.html` disponibilizado na conversa em pacote ZIP com os protótipos UX-002 anteriores. **Artefato não incorporado a este commit**; versionar protótipos finais antes do SDD.

### Padrões mantidos

- **Menu lateral** para módulo; **abas horizontais de subárea**; **abas horizontais de estado** com contagem na listagem; busca independente, paginação, informações em lista compacta, detalhamento/edição em drawer e ações com rótulos.
- Conteúdo demonstrativo local e fictício. Ações de criar, editar, arquivar, publicar ou moderar apenas mutam dados em memória — não enviam solicitações, não geram cobrança, não acessam credenciais, não persistem em D1/R2 e não exigem login.
- Visualização dos status sempre contextual, operações sensíveis exigem confirmação; incluir acessibilidade de teclado/foco e tratamento de conflitos na versão de implementação. Drawer do protótipo ainda é ilustrativo, **não** valida foco preso/ARIA completo.

### Presentes — propostas de subáreas e estados

| Subárea | Padrão de lista | Ação principal | Segurança/semântica a preservar |
|---|---|---|---|
| **Catálogo de presentes** | Nome, valor simbólico, publicado/não publicado, número de declarações. Abas `Todos / Publicados / Não publicados`. | `+ Novo presente` abre drawer; `Abrir / Editar` por linha. | Criar como rascunho; salvar sem publicar; publicação explícita; mudar valor **suspende configuração Pix** e requer novo fluxo; arquivamento preserva declarações. |
| **Configuração Pix** | Um registro por presente com valor, estado Pix, publicação e ação `Detalhes Pix`. Abas `Todos / Configurado / Pendente / Não configurado` são nomenclatura **de UX proposta**, não correspondência completa de estados reais. | Preparar proposta de Pix em contexto do presente. | API real mantém estados `PROPOSED, PUBLISHED, REVOKED, SUSPENDED, SUPERSEDED`, modalidade EMV/link bancário/simulação; aprovação real por **segunda identidade administrativa**, confirmação de material e versionamento. Protótipo **não aceita Pix real** nem simula aprovação por um só usuário. |
| **Declarações e relatórios** | Participante declarado, presente, modalidade da identidade, data e estado **Declarado**. Abas `Todos / Convite / Nome informado` filtram **modalidade**, não comprovantes bancários. | Consulta e auditoria; não há ação `confirmar pagamento`. | **Declaração não significa Pix pago/recebido**; não usar termos como “Pago/Comprado” para dinheiro efetivamente confirmado. |

### Mural — propostas de subáreas e estados

| Subárea | Padrão | Ações | Semântica |
|---|---|---|---|
| **Moderação** | Lista de mensagens com remetente, presente associado, trecho, status e `Revisar`; faixa `Fila de moderação / Todos / Pendente / Aprovada / Rejeitada / Privada / Despublicada`. | Abrir drawer e conferir o corpo/consentimento antes de `Aprovar`, `Rejeitar` ou `Despublicar`. | Não permitir publicação de mensagem **PRIVATE**, consentimento ausente ou autorização retirada; auditoria/versionamento no backend permanecem exigidos. Contagens devem ser obtidas de fonte correta sem revelar conteúdo privado para não autorizados. |
| **Apresentação do mural** | Rascunho versus versão publicada; estilos reais `CARDS / COMIC_BUBBLES / QUOTES` (rótulos Cards/Balões/Quotes). | Salvar rascunho, pré-visualizar no contexto público e publicar explicitamente. | Preview ilustrativo do site público. **Implementação final deve compartilhar componentes com o frontend real**, sob Access, sem expor rascunho. |

### Diferenças / pendências antes da especificação

1. **Subáreas de Pix**: são proposta de organização visual, não indicação de que há uma configuração Pix global. A arquitetura atual vincula Pix a **cada presente**; o painel deve comunicar isso claramente.
2. **Rótulos de estado**: filtros do Pix no protótipo são simplificados; precisam contemplar revogado, suspenso e substituído, como definido no domínio. No Mural, `Fila de moderação` é filtro operacional e `Privada` não é elegível para aprovação. Decidir contadores e a ordem das abas.
3. **Detalhe de presente**: imagem, descrição, ordenação, versão, Pix e publicação atualmente coexistem no editor. Validar como oferecer contexto sem virar uma grande sequência de formulários novamente.
4. **Conflitos e revisão**: protótipo local não modela versionamento otimista, concorrência ou falha real da API. Adicionar estados de erro/retry e comportamento de perda de contexto na homologação.
5. **Pré-visualização pública**: verificar fidelidade com `MuralEntries` e com o design aprovado; a atual é uma maquete visual, não WYSIWYG.
6. **Testes e responsividade**: HTML passou em `node --check`, mas Chromium recusou abrir o arquivo com `ERR_BLOCKED_BY_ADMINISTRATOR`. **Não alegar teste de navegador nem fidelidade mobile validada**. Validar com o usuário e depois com testes visuais reais.
7. **Regras pré-beta**: aprovação Pix por segunda identidade, privacidade, consentimento, retirada, auditoria e retenção não podem ser alterados por simplificação de UX.
8. **Integração de protótipos**: esta rodada mantém HTMLs separados para avaliação; arquitetura final deve estabelecer navegação única entre áreas, sem duplicação de menus ou perda de estado.

### Roteiro de avaliação UX-002C

- Encontrar um presente, filtrar `Não publicados`, abrir edição, alterar valor e perceber o aviso sobre Pix, salvar sem publicar.
- Criar um presente fictício e encontrar a nova linha no catálogo; publicar apenas após confirmação.
- Abrir **Configuração Pix**, reconhecer seu vínculo a cada presente e diferenciar proposta de publicação/recebimento. O HTML apenas muda status simulado.
- Abrir **Declarações** e verificar se é impossível interpretar “Declarado” como “Pix pago”.
- Ir ao **Mural**, filtrar fila e revisar mensagem pendente, conferir o texto e a autorização, aprovar/rejeitar com confirmação.
- Trocar o estilo do mural, salvar, pré-visualizar uma maquete pública e publicar separadamente.
- Conferir a experiência em telas estreitas e desktop; registrar observações antes da aprovação e antes de atualizar o SDD.

**Governança:** apenas a branch documental `ux-002-prototipos-admin` é alterada. Não há autorização para implementar UI produtiva, mudar SDD, criar PR/merge/deploy ou acessar Cloudflare. Convidados/Galeria e Playlist/Dress-code permanecem em revisão visual.


## 13. UX-002C v0.2 — Cadastro único do presente, Pix, imagem e ordenação visual

**Feedback do usuário registrado:** o protótipo v0.1 da área Presentes duplicava o botão **+ Novo presente** e dividia desnecessariamente criação/edição do presente e configuração Pix em duas subáreas. A ordenação manual por número também não é aceitável para o fluxo desejado. Estas decisões substituem as propostas contraditórias da seção 12 acima.

### Padrões funcionais de interface aceitos como direção

- **Um único CTA “+ Novo presente”**, localizado no cabeçalho **interno** da lista “Catálogo de presentes”; **não** repetir no cabeçalho da página.
- **Uma jornada única de cadastro e edição**: ao abrir o drawer do presente, apresentar na mesma tela **(1) Dados do presente**: nome, descrição, valor; **(2) Imagem representativa**: upload/alt; **(3) Configuração Pix**: material criado pelo banco e QR Code; **(4) Posicionamento no catálogo**. As seções visuais podem ser progressivas, mas não exigem trocar de menu para concluir o cadastro.
- **Cadastro parcial**: dados básicos são suficientes para **salvar rascunho**, mesmo sem imagem ou dados Pix. Na edição posterior, o mesmo editor permite completar qualquer seção. **Salvar rascunho nunca publica presente nem Pix.** Antes de publicação, validar requisitos do produto e informar pendências sem confundir com falha de salvamento.
- **Aprovação Pix mantida**: dados gerados no banco podem ser informados no mesmo editor, mas a proposta precisa obedecer ao fluxo vigente de validação/aprovação por segunda identidade, revisão de valor/recebedor e auditoria. O UX não elimina o maker-checker e não habilita pagamento automaticamente. Alteração do valor pode suspender Pix vigente.
- **Ordenação sem valores numéricos expostos ao administrador**: na criação, oferecer `Posicionar: Antes de / Depois de` + `Presente de referência` (e opção inicial/final ou primeiro item quando aplicável); o sistema calcula a posição. No catálogo, oferecer **arrastar e soltar** para ordenar visualmente, além de mecanismo acessível por teclado/toque (ex.: comandos “Mover antes/depois”, que ainda precisam de wireframe). Reordenação deve preservar todas as posições, ser determinística, versionada/auditável e tratar conflitos, não depender de o usuário memorizar números. Ao filtrar ou pesquisar, o protótipo restringe o drag para evitar ambiguidade de destino.
- **Pix no catálogo**: a subárea independente “Configuração Pix” **não é mais uma etapa de cadastro**. O estado Pix pode ser exibido como coluna/badge e gerenciado no editor de cada presente. “Declarações e relatórios” continua subárea própria.
- **Prototipagem**: UX-002C v0.2 incorpora um editor integrado, upload **somente local** de arquivo com prévia, campos Pix **fictícios**, posicionamento antes/depois e drag de linhas para reordenar. **Nenhum dado bancário real deve ser digitado** nesse HTML independente; não há transmissão, aprovação real, persistência ou publicação.

### Jornada de teste

1. Entrar em Presentes > Catálogo e identificar **apenas um botão Novo presente**, no cabeçalho da lista.
2. Criar um presente fictício: nome, descrição, valor; deixar **imagem e Pix vazios**; posicionar **antes/depois de um presente existente**; salvar.
3. Localizar o presente criado; abrir **Editar**; escolher imagem fictícia, preencher texto alternativo, informar proposta Pix fictícia e arquivo de QR; salvar sem publicar. Verificar status “proposta pendente”, não “Pix aprovado”.
4. Arrastar um presente para antes de outro na lista sem mudar manualmente um campo “Ordem”. Verificar resultado na lista e avisos de reordenação.
5. Alterar valor de um presente já com Pix ativo e avaliar aviso de suspensão/reaprovação; aprovar Pix não deve acontecer no mesmo clique.
6. Verificar aparência e alternativa de ordenação acessível em mobile (a definir na versão seguinte).

### Lacunas a resolver antes do SDD/Codex

- O backend atual guarda `sortOrder` e recebe ordenação numérica no formulário; definir API de **reordenação atômica**, escopo por evento e estratégia de concorrência/renumeração, sem desrespeitar IDs, integridade e auditoria.
- Dados Pix reais exigem verificações atuais (EMV/link e QR verificável, vínculo exato com valor/recebedor, aprovação por segundo administrador). Não aceitar QR arbitrário sem validação nem prometer “gerar Pix” no site: a geração informada pelo usuário ocorre no **banco**.
- Analisar contrato de rascunho parcial versus critérios de publicação, imagem e Pix. Não modificar validações financeiras nem regras do Worker por decisão visual implícita.
- Imagem e QR no HTML são prévias locais; implementar upload seguro, formato/tamanho, correção de erros e persistência somente após SDD.
- No editor final, confirmar navegação com alterações não salvas e retorno de foco, estados de API e comportamento de rascunho/publicação para presentes existentes.

**Limites de aprovação:** este feedback aprova a **direção da jornada e posição dos controles**, não aprova a aparência final, APIs de reordenação, mudanças em Pix ou autorização de código. A implementação real permanece bloqueada até protótipos completos e revisão do SDD. Sem PR/merge/deploy.


## 14. UX-002C v0.3 — Recados aos noivos: conteúdo e moderação no centro

**Feedback explícito do usuário:** substituir definitivamente a terminologia administrativa **“Declarações”** por **“Recados”** ou preferencialmente **“Recados aos noivos”** nas áreas e componentes editoriais. A antiga seção “Declarações e relatórios” estava centrada no registro/identificação de contribuição, mas a principal tarefa do administrador é **ler e moderar o recado deixado pela pessoa**.

**Regra de conteúdo e hierarquia visual aprovada:** apresentar nesta ordem:
1. **Recado**: texto completo, em destaque, ocupando a maior largura; não começar por pessoa, presente nem metadados.
2. **Identificação da pessoa**: remetente associado ao registro, sem presumir identidade verificada quando for texto livre.
3. **Data** do registro.
4. **Presente** associado.
5. **Ações de moderação** em coluna/rodapé contextual adjacente: Publicar, Rejeitar, Despublicar e Revisar conforme permissões e estado.

**Modelo proposto:**
```text
Administração > Presentes > [Catálogo de presentes] [Recados aos noivos]
Recados aos noivos
[Buscar recado, pessoa ou presente...]
[Fila de moderação] [Todos] [Pendentes] [Aprovados] [Rejeitados] [Privados] [Despublicados]

RECADO                                 IDENTIFICAÇÃO  DATA        PRESENTE       AÇÕES
“Que esta nova etapa seja ...”         Ana S.         14/10/26    Jantar...      [Publicar] [Rejeitar] [Revisar]
Aguardando moderação
“Desejamos muitas felicidades ...”     Bruno O.       15/10/26    Passeio...     [Despublicar] [Revisar]
Aprovado
```

**Comportamento de moderação vinculado ao domínio existente:** o usuário pode moderar na tela Recados aos noivos, mas isso deve agir **sobre o mesmo objeto de mensagem e o mesmo estado** que a atual moderação do Mural, não em um segundo conjunto de dados nem em um registro de pagamento. O modelo vigente em `shared/messages.ts` usa `PRIVATE`, `PENDING_REVIEW`, `APPROVED`, `REJECTED` e `UNPUBLISHED`, com consentimento e possibilidade de revogação. Só permitir aprovação de conteúdo `PENDING_REVIEW` com consentimento válido e sem retirada; o conteúdo `PRIVATE` nunca deve ser publicado por decisão unilateral. Aprovar ou despublicar exige confirmação e auditoria no produto real. Ações visualmente disponíveis dependem do estado.

**Diferenciar semântica:** `GiftContributionRow` em `shared/gifts.ts` descreve a **declaração de contribuição** e não necessariamente contém o texto do recado; `AdminMessage` em `shared/messages.ts` descreve a **mensagem moderável**, com `body`, `sender`, `createdAt`, `status` e `consent`. **Não renomear o dado contábil de contribuição na API nem criar uma relação implícita.** Se for necessário mostrar o presente associado ao recado na mesma listagem, verificar qual relacionamento ou endpoint já existe e especificar qualquer extensão no SDD. No protótipo, esses campos são **dados sintéticos associados apenas para demonstrar layout**.

**Navegação ainda a harmonizar:** a moderação continua também visível no protótipo de Mural para preservar as jornadas pré-existentes. Antes de finalizar a arquitetura da informação, decidir se a moderação de mensagens deve ficar **exclusivamente** em Presentes > Recados aos noivos, ser um único painel compartilhado alcançável por dois caminhos ou permanecer em Mural. Não criar dois processos divergentes.

**Alteração entregue no HTML local v0.3:** subárea renomeada, painel prioriza texto, identificação, data, presente e ações; filtros de status horizontais com contagem; botões para moderação condicional na lista, com confirmação simulada. A base local de mensagens é compartilhada entre Recados e Mural; nenhuma ação real é executada. O HTML passou em `node --check`, **sem validação visual automatizada**. Prototipagem ainda em revisão, sem alteração de SDD, código produtivo, PR, merge ou deploy.
