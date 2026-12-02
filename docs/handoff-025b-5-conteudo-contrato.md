# HANDOFF-025B.5 — Conteúdo do site administrativo

Base SRC `6fb962eec52d1a9cb138b2703e53c5280d16b3c9` (PR #43), SDD `880ddc537c3bbec2d0840740423fe6bfb96bceeb`. Referências A `01-Playlist-e-Dress-code-v02.html` (SHA-256 `ee07221330d56c1e3fc6b32bfe13b41894f31612376630b8cb394cfed49d2490`) e Capa `Prototipo-Admin-Capa-Home-v01.html` (SHA-256 `a634ec8dd31065b508acb6a3466d4bdcfbca62b4e00c9f7d8feea3809dcb22f3`). Histórico na [matriz 024B](handoff-024-matriz-visual.md#evidências-e-limites-do-024b). Aplicam-se RF-010/012/033/034, RNF-004/011, CA-062–066/084/095–098 e UX-CA-010–012.

## Ações e dados

| Onde e ação | Dependência e escopo | Efeito e retorno |
| --- | --- | --- |
| Topo, evento e seção | Eventos autorizados e revisão do CMS por evento/seção. A troca em edição local exige confirmação de descarte. | A publicação continua associada a evento e seção. Selecionar o evento público é uma ação administrativa independente. |
| Playlist e Dress-code, pesquisa e lista | Filtram itens do rascunho em memória por texto e seção. A paginação e os indicadores operam no catálogo exibido. | Busca ou filtro retorna à primeira página. Editar, mover e excluir atualizam apenas o rascunho local. Exclusão exige confirmação. |
| Item ou seção → drawer | Abre a partir da ação correspondente, com campos estruturados e limites vigentes. | Aplicar só altera o rascunho local. Cancelar ou Escape descartam a edição daquele drawer e devolvem foco à origem. A confirmação de descarte do rascunho completo é independente. |
| Salvar rascunho | PATCH versionado para o evento e a seção, com validação e auditoria. | Atualiza a revisão de rascunho. Conflito mantém a alteração local visível e requer revisão. |
| Pré-visualizar e publicar | GET da prévia da revisão persistida pelo endpoint protegido. Publicar exige prévia daquela revisão, confirmação explícita e autorização. | A revisão pública muda somente na confirmação bem-sucedida. Despublicar preserva rascunho. Retirar conteúdo tem confirmação própria. |
| Capa → imagem, alt e autorização | Imagem normalizada e armazenada como privada. Alt e autorização integram o rascunho. Prévia usa a mídia protegida. | Salvar, revisar e confirmar para exibir ao público. Retirar a imagem do rascunho só passa à versão pública após publicação da revisão correspondente. |

## Matriz anterior

| Elemento | Referência | React integrado | Divergência | Risco | Correção ou exceção |
| --- | --- | --- | --- | --- | --- |
| Lista e busca | A, tabela de quatro colunas, lista empilhada até 620 px | Mesma estrutura, com estados e revisões reais | Tabela depende da janela em vez da largura útil | Ações ficam atrás de rolagem em painel estreito | Aplicar layout empilhado pela largura da área editorial. |
| Drawer de música e cor | A, 510 px, cabeçalho com 18 px no mobile | Mesma moldura. Linha divisória em cerca de 101 px contra 91 px no HTML a 390 px | Aviso e campo inicial deslocados em cerca de 10 px | Menos área útil para campos | Compactar o cabeçalho no mobile e manter o alvo de fechamento acessível. |
| Drawer de seção | A contém referências JS a IDs ausentes | Operações reais com título, notas e ordem | Sem estado normativo completo | Inventar uma interface aprovada | **BLOCKED — REFERÊNCIA AUSENTE**. Manter fluxo e registrar evidência funcional. |
| Capa | Capa usa painéis de 340 px e prévia de 430/500 px, com recorte simulado | Proporções equivalentes, ações em coluna no celular e posição fixa 44% | A Home pública efetiva usa 54%. Controles adicionais derivam de revisão e autorização | Prévia pode enquadrar de forma diferente | Alinhar a posição fixa da prévia a 54% e permitir quebra de linha das ações. Crop editável **BLOCKED — REFERÊNCIA AUSENTE** para a operação real. |
| Prévia, confirmações e estados de operação | A mostra prévia de bloco de O evento e confirmação ilustrativa | Prévia real vinculada à versão salva | Auditoria, concorrência e falhas extrapolam a simulação | Aprovação da revisão incorreta | Comparar moldura e confirmação onde há equivalente. Rascunho, consentimento, conflito e falha têm evidências funcionais. |
| Home textual, História, Evento, Hospedagem/Transporte/FAQ | HTML normativo administrativo ausente | Formulários funcionais do CMS | Referência ausente | Alteração fora do escopo | **BLOCKED — REFERÊNCIA AUSENTE**. |

## Diagnóstico da reabertura da Playlist

A ocorrência histórica corresponde a `tests/content.browser.spec.ts`, teste `loads only the opened event catalog, then clears and rechecks it on reopen`. A etapa que falhava era a espera por “Conteúdo ainda não publicado.” após reabrir o expansor da Playlist em **O evento**. O drawer administrativo é outro componente.

Na base integrada, o cenário isolado em Chromium, com um worker e sem retry, falhou 5 vezes em 10. Uma segunda rodada instrumentada falhou 2 vezes em 6. Nos casos bem-sucedidos, os eventos foram `closed→open`, `open→closed`, `closed→open` e houve três consultas (abertura, retry explícito, reabertura). Nos casos falhos, a remoção e a reintrodução de `open` foram observadas, mas o navegador entregou `open→open` após o primeiro evento. Houve duas consultas e a faixa anterior continuou no DOM.

O teste original aguardava ausência de itens acessíveis. O fechamento nativo pode ocultá-los antes de o React desmontar a consulta. O evento agrupado manteve o estado booleano `true`, sem desmontar ou revalidar. A correção vincula uma nova montagem a cada notificação de abertura, inclusive a agrupada. O cleanup existente cancela a consulta anterior. O teste de fechamento normal aguarda a remoção do conteúdo do DOM. Um caso explícito altera as duas posições do expansor na mesma tarefa e verifica nova resposta e mensagem de acesso. Não depende de pausa, animação ou retry automático.

O drawer administrativo usa outro acionador, registro de foco e ciclo de montagem. Um teste dedicado fecha por Escape, Cancelar e Fechar edição, reabre com os valores anteriores, verifica foco e aplica alterações somente ao rascunho local.

Na repetição isolada pós-correção, Chromium passou 10/10 sem retry, incluindo a reabertura agrupada e uma nova resposta de acesso. Comando: `npm.cmd run test -- --project=chromium --no-deps --grep "loads only the opened event catalog" --repeat-each=10 --workers=1`.
