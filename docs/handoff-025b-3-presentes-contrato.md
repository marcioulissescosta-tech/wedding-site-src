# HANDOFF-025B.3 — Contrato de Presentes e Pix

Base SRC `1e9e4e4544c5e75de737ffd759ad91f6c8e2fc51`, integração do PR #41. SDD `main` em `880ddc537c3bbec2d0840740423fe6bfb96bceeb`. Referência C `03-Presentes-e-Mural-v03.html`, SHA-256 `846cf46708ecc7ca25bfb2432000fb526fcb0ccbb8708cbe8d49bba9f3c30510`. Aplicam-se RF-010/017, RNF-004/011, SPEC-003/004, CA-024, CA-062–066 e CA-080–084. Este contrato complementa o [024D](handoff-024d-contrato-presentes.md).

| Onde e ação | Origem, escopo e dependências | Confirmação, resultado e foco |
| --- | --- | --- |
| Catálogo ↔ Recados | `/presentes` e `/presentes?tab=recados`. Consultas administrativas independentes. Ambas exigem Access. | Navegação por links, histórico do navegador. Os filtros permanecem durante a edição dentro da aba. |
| Métricas, busca, situação e paginação | `GET /gifts/catalog` pesquisa título/descrição e aplica situação antes da paginação de nove. Métricas do catálogo e contagens agregadas independem da página. Carregamento, vazio e falha preservam os controles. | Apenas leitura. Alterar pesquisa e situação reinicia paginação. |
| Catálogo → Novo presente | Drawer de dados, com evento autorizado, título, descrição e valor. Escrita em `POST /gifts`. | Criar salva um rascunho. Após persistir, o mesmo drawer libera imagem e configuração Pix. Fechar devolve foco a Novo presente. |
| Linha → Editar e salvar dados | Drawer do item, versão de `GET /gifts/:id`. `PATCH /gifts/:id` salva dados e o servidor aplica consequências da alteração de valor ao Pix. | Salvar registra a alteração. Fechar com alterações locais pede confirmação. Fechar sem remover a linha devolve foco a Editar. |
| Ordem → arraste / seletor | Arraste de linha com Todos e sem busca. Seletor Antes de/Depois de no drawer, limitado ao evento do item. `PATCH /gifts/:id/position` valida as duas versões. | Atualiza a ordem ou informa conflito. O seletor oferece o mesmo efeito com teclado e toque. |
| Editor → Imagem | Prévia privada, upload/substituição, texto alternativo e remoção em `/gifts/:id/image`, com versão e R2 protegido. | Salvar cada alteração separadamente. Remoção confirmada. O feedback fica disponível no drawer. |
| Editor → Propor Pix | `GET /gifts/:id/pix` lê a configuração e eventual proposta. `POST …/proposal` recebe material, confirmação textual e versão. | Cria proposta pendente distinta da configuração vigente. Material de teste usa apenas simulação local. |
| Editor → Aprovar Pix | `POST …/approval` exige presente publicado, outra identidade autorizada, redigitação e versão. | Confirmação textual e retorno de sucesso ou erro do servidor. A proposta não é exibida como QR vigente. |
| Editor → Revogar Pix | `POST …/revoke` com versão. Efeitos atingem a configuração e eventual proposta do item. | Confirmação explícita. O histórico permanece na auditoria. |
| Editor → Publicar, despublicar, excluir | `POST …/publication` ou `…/archive` com versão. Arquivamento preserva declarações. A publicação do presente é independente da aprovação financeira. | Diálogo de confirmação. Ao excluir, a linha sai do catálogo. O foco volta à busca quando a origem deixa de existir. |
| Recados → busca, filtros, revisão e ações | `GET /gifts/messages?view=reports` pesquisa mensagem, remetente ou presente. Fila aplica elegibilidade por consentimento. Paginação de nove. Drawer de revisão mantém o contexto da linha. | Publicar, rejeitar e despublicar pedem confirmação e enviam versão ao endpoint de moderação. Fechar devolve foco à ação ou à busca se a linha sair do filtro. |
| Recados → Contribuições identificadas | Drawer consulta `GET /gifts/contributions`, inclusive registros sem mensagem. Filtros por código de presente e tipo de identificação são independentes dos recados. | Leitura privada. Declarações não confirmam recebimento. Fechar devolve foco ao botão do cabeçalho. |
| Catálogo → Auditoria | Drawer carrega `GET /gifts/audit` sob demanda. Repetir limpeza usa o endpoint existente de mídia. | Auditoria é leitura paginada. Limpeza retorna o resultado da operação. Fechar devolve foco a Auditoria. |

## Inventário anterior

| Elemento | Protótipo C | React na base | Correção ou exceção |
| --- | --- | --- | --- |
| Abas, busca e situação | Duas abas, busca acima dos filtros, fila horizontal em mobile | Mesma ordem e filtros que podem ficar recortados; tabela depende do viewport e pode rolar mesmo quando o conteúdo está estreito em desktop | Permitir quebra de linha e aplicar o modo de linhas rotuladas pela largura útil. |
| Colunas, métricas e estados | Métricas antes da tabela, seis colunas no catálogo, cinco em Recados, selos contextuais | Mesma hierarquia, com totais reais e coluna de ações sensíveis | Preservar a composição e dar espaço a estados, ações e textos longos sem cortar rótulos. |
| Editor | Drawer de 500 px, blocos com borda e 15 px de preenchimento, aviso editorial e publicação após separação | Mesmo drawer, com salvamentos isolados e publicação em outro cartão | Preservar os três cartões como moldura e separar visualmente publicação, despublicação e exclusão. |
| Imagem | Seleção fictícia, prévia local e alt no segundo cartão | Imagem persistida privada e atualizações independentes | Comparar a moldura e manter controles reais de mídia. |
| Pix | Formulário simula código e imagem QR em um salvamento geral | Estado atual, formulário de proposta, e revisão abaixo | Separar estado vigente, proposta pendente e nova proposta. QR, aprovação e conflitos reais são **BLOCKED — REFERÊNCIA AUSENTE**. |
| Revisão e contribuições | Drawer de recado e comandos simulados; sem listagem de declarações avulsas | Moderação real, consentimento revogado e relatório privado | Comparar moldura e revisão equivalentes. Declarações, fluxos de versão e confirmações reais são evidências funcionais. |
