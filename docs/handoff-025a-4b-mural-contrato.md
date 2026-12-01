# HANDOFF-025A.4B — Contrato do Mural

Base SRC `085f267128dcb6c8ad3251261bcfcd32f62833ff`. SDD `main` em `880ddc537c3bbec2d0840740423fe6bfb96bceeb`. Aplicam-se RF-029–031, RNF-004/011, CA-085 e CA-088–092, DEC-017/019/025–027 e UX-002D-02. A referência é o protótipo público P do inventário com SHA-256 `7a95bb3ef2a3f6d8989fece5127b52fb4ca4b0095577611bce2100f670bba05b`, seção `#mural`.

| Ordem | Dados e ação | Referência e diferença inicial |
| --- | --- | --- |
| Acesso e abertura | Sessão de convite válida do evento. O Worker protege rota e API. Sem sessão, entrada do convite com retorno interno a `/mural`. Abertura com título, subtítulo editorial e navegação compartilhada. | HTML centraliza “Mural de carinho” em Georgia de 42 a 76 px e área de até 1130 px. A base tem título à esquerda, painel interno e heading duplicado. |
| Lista | GET `/api/gifts/mural` retorna só recados elegíveis, layout publicado, inicial e estado das reações. A ordem e o recorte são do servidor. Carregamento, vazio e falha com retry ficam no lugar da lista. | HTML renderiza Cards em 3 colunas, 2 até 980 px e 1 até 760 px, com intervalo de 22 px. A base usa auto-fit no painel interno. |
| Cartão | “Com carinho”, corpo literal, assinatura e coração abaixo com contador. Só a inicial consentida pode ser renderizada. | Cartão branco, borda `#e5e4dc`, padding de 26 px e citação Georgia itálica de 21 px/1,5. Na base há fundo creme, raios e borda marrom, fonte corrente e assinatura descritiva. A maquete mostra um nome completo. |
| Curtida | Coração por cartão com contador de convites. POST/DELETE idempotentes, reação compartilhada e botão com estado pressionado. Em falha, mantém a reação anterior, informa o erro e permite tentar novamente. A lista revalida periodicamente e na retomada da aba. | A maquete representa a reação com coração e legenda estáticos. O controle real ocupa a mesma posição, com alvo de 44 px e foco visível. |
| Paginação | Abaixo dos recados, links para anterior, próxima ou início conforme estado. O cursor opaco vem do backend e requisita uma única página. Voltar/Avançar revalida a página e restaura foco no título. | Sem controles equivalentes no HTML. Manter histórico e foco existentes. |
| Deixar um recado | CTA central após lista e paginação. Abre o catálogo existente de Presentes. A escrita continua no detalhe de um presente. | CTA do protótipo ausente na base. |
| Presets | O CMS determina o preset do evento. Cards, Balões e Quotes mantêm o mesmo conjunto elegível e as mesmas reações. | O HTML público tem apenas Cards. O HTML administrativo `03-Presentes-e-Mural-v03.html` tem demonstração conceitual dos presets na área de prévia, sem a tela pública equivalente integral. Preservar os renderizadores atuais de Balões e Quotes. |

## Classificação e exceções

- Abertura, Cards, posição da reação e CTA serão confrontados com P. Os dois lados usam os mesmos recados e a mesma inicial fictícia autorizada. Por DEC-025/026 e SPEC-005, o nome completo da maquete não deve ser reproduzido. Mantém-se uma indicação acessível de que a assinatura é uma inicial.
- Estados reais pressionado, falha de reação, carregamento, vazio, erro, paginação e os presets Balões/Quotes ficam **BLOCKED — REFERÊNCIA AUSENTE** para homologação visual específica. Capturas do React comprovam a execução desses estados.
- O aviso de demonstração e a navegação com sessão são próprios da aplicação. Não se usa a data ilustrativa da maquete. Os identificadores opacos necessários à API de reação permanecem no contrato, sem exibição na página nem exposição de identidade ou recibo.
