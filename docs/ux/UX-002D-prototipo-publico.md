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
