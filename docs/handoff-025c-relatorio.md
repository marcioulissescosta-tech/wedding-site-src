# HANDOFF-025C — Relatório de homologação integrada

**Base** `0ab3e578dc5572562bab8ca21151b6f90478323c`, `origin/main`, merge do PR #45. **SDD** `880ddc537c3bbec2d0840740423fe6bfb96bceeb`, `origin/main`. A primeira linhagem de `origin/main` confirma #18–22, #25 (integração de 022/023), #26–38 e #39–45. A árvore inicial estava limpa. O ZIP versionado identifica o HEAD final e registra os resultados dessa revisão. [Evidências integradas](https://github.com/marcioulissescosta-tech/wedding-site-src/blob/handoff-025c-integrado-v1/HANDOFF-025C-Evidencias.zip)

**TECH-ACCEPTED** pendente de avaliação formal. **VISUAL-ACCEPTED** pendente de avaliação formal. **BETA-APPROVED** sem autorização. A classificação técnica da tabela é sobre evidência automatizada; a decisão formal cabe ao responsável. As evidências dos PRs anteriores são histórico. Use os pares integrados para o aceite atual.

## Baseline e execução

- Workers público e administrativo separados, catálogo e mídia por evento, Access no servidor do painel, sessões de convite no Worker público. Contratos ativos em `shared/{rsvp,admin,siteContent,gifts,messages,gallery,guestPhotos}.ts` e nos Workers correspondentes.
- D1 usa 0001 RSVP, 0002 Admin, 0003 presentes, 0004 mensagens, 0005 galeria, 0006 CMS, 0007 código curto, 0008 Pix por presente, 0009 Mural, 0010 seções editoriais, 0011 envios e 0012 capa. O smoke valida upgrade de fixture 0007 até 0012 e usa uma cópia descartável para reinício e reset.
- A fixture usa dois operadores fictícios, dois grupos do mesmo evento e um evento distinto, convites expirados/revogados, prazo fechado, registros legados, mídia geométrica e Pix de simulação. D1 e R2 ficam em diretórios isolados. As sugestões usam IA fake. O roteiro local pode ser seguido separadamente em uma demonstração persistente.
- O pacote inclui índice por área, referências SHA-256, viewport, data, HEAD, PNGs originais e React, montagens, checklist, matriz de segurança e saídas de validação sem valores de credenciais ou dados de cenário.
- Reproduza com os comandos de [homologação local](homologacao-local.md#reproduzir-o-handoff-025c). Consulte o [inventário integrado](handoff-025-inventario.md) e a [matriz administrativa](handoff-025b-matriz-auditoria.md) para componentes, contratos e desvios anteriores.

## Matriz UX-CA-001–012

| Critério | Evidência técnica | Evidência visual no índice do ZIP | Aceite visual e desvio |
| --- | --- | --- | --- |
| 001 · Home e CMS de capa | `content.api`, `content.browser`, `admin/content.api`, smoke da foto | `home`, `admin-conteudo`, `moldura-publica` | **PENDING-REVIEW** com foto. Fallback, falha de mídia e consentimento operacional **BLOCKED**. |
| 002 · Navegação e hospedagem integrada | `public-shell.browser`, `health`, `content.browser`, smoke Evento | `moldura-publica`, `historia`, `evento` | **PENDING-REVIEW**. Alias validado como redirecionamento protegido, jornada sem página própria. |
| 003 · Papelaria e dados aprovados no convite | `rsvp.browser`, `content.api`, smoke papelaria | `convite-rsvp`, `moldura-publica` | **PENDING-REVIEW** na composição autorizada; aprovação de fatos definitivos depende de DEC-010. |
| 004 · RSVP separado e isolamento | `rsvp.browser`, `rsvp.api`, smoke com segundo grupo | `convite-rsvp` | **PENDING-REVIEW**. Triestado e cotas reais seguem o contrato RSVP. |
| 005 · CTA aberto/incompleto | `rsvp.browser`, smoke papelaria | `convite-rsvp` | **PENDING-REVIEW**. Conferir CTA, foco e retorno. |
| 006 · CTA concluído e alteração | `rsvp.browser`, `rsvp.api`, smoke triestado | `convite-rsvp` e roteiro local | **PENDING-REVIEW** para a moldura. Conferir o estado concluído na jornada real com o checklist. |
| 007 · Prazo, expiração e revogação | `rsvp.api`, `invite-code.api`, `admin/api`, smoke convites | `convite-rsvp`, roteiro local | **BLOCKED — REFERÊNCIA AUSENTE** para negações e transições reais de sessão; consulta após prazo exercitada. |
| 008 · Álbum/mosaico e envio separado | `gallery.browser`, `gallery.api`, smoke galeria | `galeria-envio` | **PENDING-REVIEW** para livro e mosaico. Ampliação e outros presets completos **BLOCKED**. |
| 009 · Cotas, consentimento e moderação | `guest-photos.api`, `admin/gallery.api`, `gallery.browser` e smoke de upload/retirada | `galeria-envio`, `admin-galeria`, `privacidade` | **PENDING-REVIEW** para formulário/seleção. Erros, armazenamento e efeitos reais de moderação seguem evidência funcional. |
| 010 · Catálogos recolhidos e independentes | `content.browser` verifica alternância agrupada; `admin/content.api` e smoke repetem publicação/despublicação | `evento`, `admin-conteudo` | **PENDING-REVIEW** para os cartões fechados; estados públicos completos abertos **BLOCKED**. |
| 011 · Rascunho, prévia e publicação | `admin/content.api`, `admin/content.browser`, `admin/navigation.browser`, smoke | `admin-conteudo`, `admin-moldura-resumo` | **PENDING-REVIEW** para o que possui par. Editores textuais, conflitos e recuperação **BLOCKED**. |
| 012 · Autorização e regressão transversal | `health`, suítes públicas e administrativas, smoke | Todos os grupos do índice; negações e estados operacionais conforme inventário | **PENDING-REVIEW** para molduras e interações comparáveis; autorização real e ausência de referência **BLOCKED** para aceite visual desses estados. |

## Segurança e privacidade

| Contrato observado | Evidência técnica a localizar nos logs e no SRC | Limite ou efeito |
| --- | --- | --- |
| Rota protegida, HTML/metadados e cache | `health.spec`, `rsvp.api`, `admin/api`, `public-shell.browser` | Home, entrada mínima e Privacidade; nenhuma sessão válida a partir de HTML/cookie sozinho. |
| Isolamento de RSVP, cota, expiração, revogação e prazo | `rsvp.api`, `invite-code.api`, `rsvp.browser`, smoke com segundo grupo e PATCH negado | Participante alheio fica fora da consulta; prazo expirado bloqueia escrita de convidado; convite expirado/revogado bloqueia leitura. |
| Retenção e escopo | `admin/api` (retainedEvent, ocultação após retenção, totais e exportação), `admin/content.api` | Exclusão final e execução programada em produção exigem validação própria. |
| Pix protegido e versão | `admin/gifts.api`, `gifts.api`, smoke de aprovação e suspensão | Duas identidades, confirmação textual, versão e revogação. Declaração serve como registro simbólico; confirmação bancária é externa. |
| IA, mensagens e Likes | `messages.api`, `mural.api`, `admin/messages.api`, smoke | Consentimento, revogação, moderação e Likes por convite. Provedor fake e limites locais; não há persistência automática de sugestões. |
| Escopo combinado da galeria e retirada | `gallery.api`, `guest-photos.api`, `admin/gallery.api`, smoke com GET direto da mídia | Pending 404, publicada 200 com no-store, outro evento 404 e retirada 404. |
| Access, logout, arquivos e retorno | `admin/api`, `admin/navigation.browser`, smoke | JWT local assinado e verificado, mesmo destino de logout, retorno sem credencial recebe 403. Sessão real no provedor depende de validação autorizada. |
| Exportação/admin e auditoria | `admin/api`, `admin/navigation.browser`, `admin/browser` | Ausência de tokens no HTML exportado, escopo completo e operação auditada conforme adendo 024C. |

## Estados sem referência completa

Toda linha abaixo é **BLOCKED — REFERÊNCIA AUSENTE** quanto à aparência. O responsável pelo aceite visual é o casal, com suporte técnico do mantenedor. A equipe jurídica decide o texto e o fluxo de direitos quando indicado. O índice do ZIP remete a capturas funcionais onde disponíveis, e os testes de segurança são independentes.

| Tela e estados | Referência ou decisão necessária | Contrato e evidência funcional | Risco |
| --- | --- | --- | --- |
| Todas as rotas públicas, negação, espera e falha. Rodapé com contador e saída real. | Maquete de sessão e estados do rodapé. | `moldura-publica`; proteção, logout e contador em `health`, `countdown.browser` e smoke. | Expor informações temporais ou privadas. |
| Home sem foto/falha; História vazia/indisponível | Aprovar fallback e tratamento editorial. | `home`, `historia`, `content.browser` e provas de publicação D1. | Confundir arte alternativa com foto ou publicar sem consentimento. |
| Evento, mapa/local/data definitivos, hospedagem e transporte reais, FAQ, catálogos abertos e falhas | DEC-010 e estados operacionais aprovados. | `evento`, `content.browser` e smoke. | Dado fictício tratado como oficial ou informação privada antecipada. |
| Convite/RSVP, entrada recusada, revogação/expiração, cotas, concorrência e legado | Maquetes do comportamento vinculado à credencial e aos limites. | `convite-rsvp`, `rsvp.browser`, suítes de API e smoke. | Vazamento e resposta incorreta após prazo. |
| Presentes, Pix real, ausente/revogado, IA, declaração com remetente de grupo, comprovante, falha e paginação | Maquetes de cada etapa real e aprovação financeira separada. | `presentes`, `gifts.api`, `messages.api`, smoke. | Confundir declaração e recebimento. |
| Mural público, Balões/Quotes, like real, vazio, espera, erro e cursor | Aprovar os presets e os estados de sessão e lista reais. | `mural`, `mural.api`, `messages.browser`, smoke. | Aprovar aparência fora do contexto de consentimento. |
| Galeria/upload, ampliação, grade/carrossel, progresso, falha parcial, limite, retry e negação | Maquetes dos presets e estados de envio/moderação reais. | `galeria-envio`, `gallery.browser`, `guest-photos.api`, smoke. | Exposição de imagem ou comunicação insuficiente sobre consentimento. |
| Privacidade, recibo inválido, resultado genérico, proteção de abuso, erro, retenção | Maquete compatível com resposta genérica; revisão jurídica do aviso e atendimento. | `privacidade`, `privacy.browser`, `guest-photos.api`, `messages.api`. | Revelar existência de comprovante ou prometer atendimento não definido. |
| Alias /hospedagem, /nossa-historia, links de convite, 404 e endpoints | Aprovar abordagem apenas se uma tela própria for necessária. | `health`, `rsvp.api`, `content.browser` e smoke. | Acesso indevido no redirecionamento. |
| Admin, Access/saída, confirmação de descarte e Resumo completo | Aprovar referência para sessão e cinco indicadores/estados. | `admin-moldura-resumo`, `admin/navigation.browser`, `admin/api`. | Retorno com conteúdo privado ou leitura incorreta de vagas. |
| Admin Conteúdo, editores textuais, seção/filtro completo, conflitos, upload/consentimento de Capa, crop operacional | Design aprovado para fluxos reais; decisão específica antes de oferecer crop. | `admin-conteudo`, `admin/content.api`, `admin/content.browser`. | Sobrescrever publicação, descartar edição ou aprovar recorte errado. |
| Admin Convidados, edição/exclusão, exportação impressa/CSV, prazo, credenciais, auditoria e falhas | Referências compatíveis com o adendo 024C e dados sensíveis ocultos. | `admin-convidados`, `admin/api`, `admin/navigation.browser`, smoke. | Vazar credenciais, escopo indevido ou perder rastreabilidade. |
| Admin Presentes, Pix segunda identidade, rejeição/revogação, QR protegido, suspensão, conflito, auditoria, contribuições avulsas | Aprovar os estados de risco e seus respectivos avisos. | `admin-presentes`, `admin/gifts.api`, `admin/gifts.browser`, smoke. | Permitir leitura incorreta da proposta ou material suspenso. |
| Admin Mural, retirada, acesso negado, erro/conflito, presets reais Balões e Quotes | Referência completa para prévias e estados operacionais. | `admin-mural`, `admin/messages.api`, `admin/messages.browser`. | Divergência entre prévia e publicação ou consentimento indevido. |
| Admin Galeria, mídia ampliada/privada, upload, visibilidade, ordenação, arquivamento, retirada, auditoria, presets e falhas | Referências de mídia efetiva e regras de moderação nos drawers. | `admin-galeria`, `admin/gallery.api`, `admin/gallery.browser`, smoke. | Publicar mídia inelegível ou perder contexto de moderação. |

## Checklist integrado de telas comparáveis

Os estados abaixo ficam **PENDING-REVIEW** quando o índice registra um par. A equipe compara estrutura, tipografia, proporções, imagens, espaçamento, foco, rolagem, navegação, formulários e ausência de overflow nos quatro viewports. Estados sem par ou falhas de geração constam no manifesto.

| Rota e estado | Referência | Pasta no ZIP | Diferença residual a revisar |
| --- | --- | --- | --- |
| Público / com foto, navegação e rodapé | P | home, moldura-publica | Aviso fictício e textos vindos de publicação. |
| /historia com capítulo e foto | P | historia | Textos editoriais e fallback seguem o CMS. |
| /evento, abertura/cartões e janela Hospedagem | P | evento | Conteúdo real de hospedagem e expansores é tratado nos estados bloqueados. |
| /presentes, catálogo e janela de detalhe | P | presentes | Dados simbólicos e Pix simulado. |
| /mural, Cards e CTA | P | mural | Reação real e inicial consentida. |
| /galeria, livro e mosaico | P | galeria-envio | Desenho fotográfico com mídia autorizada. |
| /enviar-fotos, inicial, seleção e confirmação visual | P | galeria-envio | Resultado de operação real com comprovante oculto. |
| /convite e /rsvp, papelaria e formulário separado | P | convite-rsvp | Estado de CTA e controles reais seguem regras por participante. |
| /privacidade, cartões, orientações e formulários | P | privacidade | Texto provisório e mensagens genéricas reais. |
| Admin / e /resumo, trilha e moldura | B | admin-moldura-resumo | Redirecionamento e indicadores reais. |
| Admin /conteudo, Capa, Playlist e Dress-code | A, D | admin-conteudo | Capa fixa, autorização e controles de revisão. |
| Admin /convidados, Grupos, RSVP e Auditoria | B, adendo 024C | admin-convidados | Botões Editar/Excluir e Exportar no topo seguem adendo. |
| Admin /presentes, catálogo, edição e recados | C | admin-presentes | Aprovação Pix e estados reais fora da maquete. |
| Admin /mural, fila, revisão e apresentação Cards | C, P | admin-mural | Prévia privada reaproveita Cards publicados. |
| Admin /galeria, Envios, Álbuns/Fotos e Apresentação | B | admin-galeria | Autorização, presets e operações protegidas. |

## Roteiro de aceite e portão beta

Os noivos podem revisar cada par pelo índice, abrir o roteiro local e preencher o checklist com tela, estado, navegador, largura e decisão. Priorize convite até retirada de foto, depois Pix, privacidade e conteúdo editorial. Para cada **BLOCKED**, registre uma referência oficial ou decisão específica. Conserve o parecer técnico separado do visual. Encaminhe divergências de produto para HANDOFF/PR corretivo independente.

Antes do beta, obter os aceites formais, as referências faltantes e as informações definitivas aprovadas (DEC-010), revisar avisos e direitos com o jurídico, validar acesso e logout no provedor autorizado, comprovar retenção e limpeza operacional, conferir limites de Workers/R2/IA/Turnstile e aprovação financeira. Publicação beta e produção exigem autorização específica.

## Divergências na baseline integrada

Na primeira rodada estrita, a Home divergiu na pilha de fontes computada do rodapé. História, Evento, Presentes, Mural e Privacidade ultrapassaram a tolerância vertical histórica de 2 px. Os pares apontam deslocamento uniforme de 3 px em 320 px e cerca de 4,81 px em 390 px. A severidade é visual, sem evidência de impacto de autorização ou de fluxo por essa medição. A auditoria mantém os limites originais e grava as falhas por viewport em `divergencias.md`, junto aos pares e às medidas completas. O resultado visual dessa verificação permanece **FAIL** até revisão. [Handoff corretivo #46](https://github.com/marcioulissescosta-tech/wedding-site-src/issues/46)

A primeira execução administrativa, no commit preliminar e sem retries, teve um timeout em WebKit no teste de Convidados ao trocar a busca depois de rotacionar um convite. O estado observado ainda mostrava a busca anterior. O registro não atribui causa ao navegador ou ao produto. O pacote relaciona essa ocorrência à regressão sem retries no HEAD final.
