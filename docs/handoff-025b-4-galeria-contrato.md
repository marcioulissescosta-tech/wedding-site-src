# HANDOFF-025B.4 — Contrato da Galeria administrativa

Base SRC `2aac40d5fa417791624f99e30d62d803372a0ef8` (PR #42). SDD `880ddc537c3bbec2d0840740423fe6bfb96bceeb`. Referência B v0.3, `02-Convidados-e-Galeria-v03.html`, SHA-256 `d189ac024bca43c0a46c0316bf7403ec276b1b619fe8363100ee74f57faf6115`. Aplicam-se RF-004/010/035/036, CA-043–054, CA-062–066, CA-084 e CA-099–105. Complementa o [contrato 024F](handoff-024f-contrato-galeria.md).

## Ações e dados

| Local e ação | Dependências e escopo | Resultado |
| --- | --- | --- |
| Topo, evento, abas | Evento autorizado em todas as consultas. Envios na rota padrão, álbuns em `?tab=albuns` e apresentação em `?tab=ajustes`. Os indicadores consultam o resumo do evento. | Abas no histórico e com estado ativo. Trocar aba ou evento reinicia os controles da lista. |
| Envios → buscar, filtrar e paginar | `GET /gallery/submissions` consulta o evento por título e estado, oito por página, com ordem por data decrescente e identificador. | Leitura preservada durante a revisão. Seleção de filtro ou nova busca retorna à página inicial. |
| Envios → Revisar | Abre drawer com prévia por `/gallery/media/:id` sob Access, metadados, origem e ações elegíveis. Ampliar abre prévia protegida e devolve foco à miniatura. | Aprovar valida título, alt, visibilidade e versão. Aprovar, rejeitar, despublicar e excluir exigem confirmação e geram auditoria. Ao fechar, volta à linha; quando a moderação tira a linha do filtro, volta à busca. |
| Álbuns → buscar, filtrar, paginar, abrir | Leitura por evento, título e publicação. Oito por página, em ordem editorial. Abrir carrega resumo e fotos associadas. | Retorno à lista com contexto. Novo álbum abre cadastro e cria rascunho privado. |
| Álbum e foto → editar, ordenar, publicar e arquivar | Formulários e controles do drawer usam versão. Fotos novas começam privadas e despublicadas; vincular imagem no R2 privado não publica. Mudança de visibilidade, publicação, substituição, remoção e arquivamento passam pelas confirmações existentes. | Publicação é explícita. O backend aplica as permissões combinadas de álbum e foto e o evento da sessão. O álbum Fotos Enviadas encaminha a moderação para a fila, com os controles sistêmicos existentes. |
| Apresentação → escolher, pré-visualizar, salvar | Preset Grade, Mosaico ou Carrossel e opção de rótulos por evento. Prévia só consulta fotos elegíveis pela rota protegida `/gallery/settings/:event/preview`. | A escolha é local até Salvar layout. Ampliar e virar fotos na prévia não salvam. A escrita explícita usa versão. |
| Auditorias e retirada | Trilha sob demanda, separada entre envios e galeria. Retirada do titular segue o fluxo público de comprovante. | Registros de moderação e trilha são privados. A retirada interrompe a entrega, e a interface de revisão não exibe o comprovante. |

## Matriz anterior à implementação

| Elemento | Protótipo B | React na base | Divergência | Risco | Correção ou exceção |
| --- | --- | --- | --- | --- | --- |
| Topo, contexto, abas e métricas | Três abas, contexto e quatro indicadores antes das listas | Mesma ordem, com seletor real de evento e mais estados de moderação | Referência tem contexto fictício e pode cortar abas em largura estreita | Seleção e busca difíceis em tablet estreito | Preservar a navegação e fazer abas e chips quebrarem linha na largura útil. |
| Tabelas e pager | Colunas e linhas com rótulos no mobile | A Galeria reutiliza a tabela de Convidados. A lista interna de fotos está fora da superfície responsiva | Largura insuficiente no drawer e quebra de palavras em títulos longos | Ação encoberta ou rolagem horizontal | Ajustar apenas os contêineres da Galeria, inclusive tabela de fotos do álbum. |
| Revisar envio | Drawer de 540 px, imagem, metadados separados e ações no rodapé | Prévia real pequena, metadados e campos numericamente equivalentes e ações adicionais | Miniatura e hierarquia distintas; foco pode se perder quando a linha sai da fila filtrada | Perda de contexto em moderação | Dar espaço à prévia protegida e aos metadados, com foco na busca quando a linha deixa o filtro. |
| Novo álbum e detalhe | Cadastro e resumo, sem gerenciamento completo | Mesmo drawer, com edição e operações reais | Referência parcial para operações com versão e confirmação | Publicação implícita ou confusão de estado | Preservar o fluxo real. Comparar moldura e resumo; estados sem equivalente completo ficam **BLOCKED — REFERÊNCIA AUSENTE**. |
| Apresentação e prévia | Moldura e texto conceitual | Presets reais dentro da prévia privada, que é descendente do formulário de configuração | Botões de navegação do carrossel podem enviar o formulário invisível atrás do diálogo | Gravação involuntária de layout | Tirar a prévia do formulário, preservar o renderizador existente e testar que navegar não grava. Aparência dos presets **BLOCKED — REFERÊNCIA AUSENTE**. |
