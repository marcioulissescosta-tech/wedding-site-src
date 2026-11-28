# Home, navegação e Evento

HANDOFF-021. SDD `e4235e4cb3d2d429471bd0f463f63f506ef3dfa3`, UX-002D-01/02/10, UX-CA-001/002/010/012 e RNF-004/011. A Home é a única página editorial aberta a visitantes. **Privacidade** continua no rodapé. O menu usa `/historia` para **Nossa história**. O Worker redireciona `/nossa-historia` e `/hospedagem` sem corpo, com `private, no-store`. Sem sessão válida, solicita o convite e mantém somente o destino interno permitido. Com sessão, o endereço legado de hospedagem leva a `/evento#hospedagem`.

**O evento** reúne hospedagem, transporte e FAQ. As unidades editoriais existentes mantêm suas publicações independentes. Playlist e Dress-code mantêm os endpoints protegidos e a consulta sob demanda. O bloco de hospedagem recebe o foco quando aberto pelo link legado.

## Foto principal

No painel **Conteúdo do site → Página inicial**, escolha uma imagem autorizada para a Home, preencha um texto alternativo que descreva a foto e confirme a autorização das pessoas retratadas. Use **Salvar rascunho**, **Pré-visualizar rascunho** e **Aprovar e publicar**. A prévia é protegida pelo Access. Retirar a foto do rascunho só muda a Home após nova publicação.

O painel converte JPEG, PNG ou WebP para PNG. O Worker valida o PNG, remove metadados e mantém um derivado de até 4 MiB e 1.600 pixels no lado maior em uma chave exclusiva no bucket R2 privado da galeria. A Home usa recorte por CSS e arte floral de reserva. Uma nova publicação não exige build. Os navegadores recebem um único derivado por foto.

| Contrato | Comportamento |
|---|---|
| `PUT /api/admin/content/:eventId/home/media` | Envia PNG privado, com Access e checagem de origem. Retorna um ID opaco para o rascunho |
| `GET /api/admin/content/:eventId/home/media/:id` | Prévia protegida, restrita ao evento da foto |
| `GET /api/content/site` | Pode incluir `home.hero` com ID, texto alternativo e dimensões da foto aprovada |
| `GET /api/content/home-media/:id` | Entrega apenas a foto da publicação atual da Home do evento selecionado e ativo, com `no-store` |

A migration aditiva `0012_home_editorial_media.sql` guarda os metadados da foto. Rascunhos antigos continuam válidos. O Worker verifica a associação da mídia ao evento, o consentimento e a revisão publicada. O envio privado não altera nenhuma revisão. Novos envios reconciliam arquivos sem referência com mais de 24 horas, até oito por vez. O reset explícito da demo remove objetos fictícios da Home do próprio cenário.

Para homologar com dados fictícios, execute `npm.cmd run demo:smoke` ou use `npm.cmd run demo:setup` e `npm.cmd run demo:start`. Nenhuma foto real vem publicada por padrão.
