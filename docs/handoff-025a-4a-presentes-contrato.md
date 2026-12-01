# HANDOFF-025A.4A — Contrato da página Presentes

Base SRC `08ce18a2f75e6a30074687ab1bf0e7a7e730b13a`. SDD `main` em `880ddc537c3bbec2d0840740423fe6bfb96bceeb`. Referência P do inventário, seção `#presentes` e janela acionada por “Ver presente”. Aplicam-se RNF-004/011, CA-062–066, CA-080–083 e as regras de privacidade, consentimento e Pix das SPEC-001 e SPEC-003.

## Ordem e ações

| Local | Ação e origem | Efeito e retorno |
| --- | --- | --- |
| Abertura editorial | A sessão de convite é validada antes de carregar catálogo e imagens | Título, introdução, grade e aviso. Preservar carregamento, acesso restrito, erro e catálogo vazio. |
| Grade | `GET /api/gifts/catalog` e mídia autorizada, em ordem definida pelo catálogo | Título, valor e foto. Presentes simbólicos podem ser escolhidos por várias pessoas. Anterior/Próxima avançam de 24 em 24 e aparecem quando aplicáveis. |
| Cartão | “Ver presente” consulta detalhe e configuração de proteção | Abre janela com o título, foto, descrição, valor simbólico, Pix e formulário. Fechar ou pressionar Escape retorna o foco ao cartão. |
| Janela, antes do formulário | Exibir Pix do presente retornado pelo backend | Se indisponível, informar. Se simulação, identificar como não pagável. QR e copia e cola representam o mesmo conteúdo. Copiar usa a área de transferência e permite seleção manual em caso de falha. |
| Formulário | “Usar meu convite” carrega integrantes do grupo sob proteção contra abuso. “Informar meu nome” aceita identificação livre | Selecionar o remetente nominal ou preencher o nome antes da declaração. Preservar o isolamento de grupos. |
| Formulário | Escrever recado ou solicitar sugestão opcional de IA | Sugestão fica local até revisão e envio. Consentimento fica desmarcado por padrão e exige escolha explícita. |
| Final da janela | Registrar declaração ou anexar mensagem depois a uma declaração existente | Mantém idempotência, validação e proteção contra abuso. Informa registro da declaração e, quando enviada, da mensagem. Recebimento do Pix não é confirmado. |
| Confirmação | Copiar e guardar comprovante privado quando houver consentimento. O link existente leva à retirada de autorização | O comprovante fica visível ao remetente no fluxo existente. O mural continua exigindo consentimento e moderação. |

## Diagnóstico antes da alteração

O catálogo usava a abertura e os painéis genéricos do site. A grade tinha uma coluna no celular e duas no desktop, com proporções de foto diferentes da referência. O detalhe substituía a grade no fluxo da página e deixava o Pix depois do formulário. O HTML usa abertura editorial, cartões com imagens em faixa, três colunas no desktop e duas abaixo da faixa desktop, aviso final e janela sobre o catálogo com valor, Pix e recado em sequência.

O HTML mostra emojis como mídia, um Pix simulado sem QR e um formulário demonstrativo de nome livre. Fotos vêm do catálogo e a descrição fica no detalhe. Tanto os dados financeiros e de declaração quanto os demais estados funcionais sem equivalente visual ficam **BLOCKED — REFERÊNCIA AUSENTE** para homologação visual específica. Isso inclui QR/cópia, remetente de grupo, IA, alertas operacionais, confirmação com comprovante e a paginação. A janela continua incluindo esses controles.

No React a janela é centralizada dentro da largura da tela. O botão de fechar tem área de toque de 44 px. O HTML usa uma largura que, somada ao recuo do overlay, pode recortar o lado direito em telas pequenas. A navegação e o rodapé das capturas também têm diferenças esperadas, entre elas o aviso de ambiente local, a navegação com sessão real e o contador autorizado.
