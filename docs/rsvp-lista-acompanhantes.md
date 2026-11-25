# Meu Convite e acompanhantes progressivos

O HANDOFF-011 implementa a DEC-021 e o RF-025, com os critérios CA-072 a CA-076. A referência consultada foi o SDD `main` em `7477e9664e8341da4d144f8cb25110122cc9a55b`. Sessão, convite por código ou link, acesso por evento e prazo de RSVP seguem as regras de acesso existentes.

## Resposta dos convidados nominais

```text
Pendente (neutro) ↔ Confirmado (verde)
         ↕                   ↕
              Recusado (vermelho)
```

Escolha a posição da chave por toque, mouse ou setas do teclado. A resposta é salva automaticamente e a posição selecionada mostra o valor persistido. Após o prazo, o estado aparece como texto. Ao mudar a resposta em outra aba ou atingir a capacidade, confira o aviso e o estado recarregado. A posição central permite voltar a **Pendente**. Os nomes nominais são somente leitura e a recusa de um nominal não aumenta a cota adicional.

## Acompanhantes

Informe o nome completo e selecione **Confirmar** na próxima vaga. O nome passa a ser exibido como texto e a presença já fica confirmada. Use **Remover** e confirme a remoção para liberar a vaga. Para corrigir um nome, remova o nome anterior e confirme o cadastro com o nome correto.

| Cota adicional | Vagas exibidas inicialmente | Após uma inclusão ou remoção |
|---|---|---|
| 0 | Aviso de que o convite não possui vagas | Qualquer inclusão é recusada pelo servidor |
| 1 | Caixa 1 disponível | Caixa 1 vira nome confirmado. Ao remover, a caixa 1 volta |
| 2 | Caixa 1 disponível e caixa 2 bloqueada | Com A confirmado, a caixa 2 é liberada. Com A e B confirmados, remover A desloca B para a vaga 1 e libera a caixa 2. Remover A quando só A estiver cadastrado volta ao estado inicial |

O servidor exige duas partes separadas por espaços, cada uma com pelo menos uma letra. A validação aceita letras e marcas Unicode, sobrenomes compostos, hífens, apóstrofos e pontos usados em iniciais. O nome é normalizado para NFC e os espaços entre partes são reduzidos a um. Se o nome válido da pessoa não se encaixar nessa regra do formulário, solicite o cadastro administrativo.

O limite de presenças confirmadas soma nominais e acompanhantes. Uma caixa adicional pode estar livre com capacidade total já atingida. O sistema mantém o texto digitado e informa a capacidade. Quando o prazo termina, o convite ativo mostra nomes, respostas e vagas apenas para consulta.

Registros legados `PENDING` e `DECLINED` aparecem como **Registro anterior**, com o estado real. Continuam ocupando a cota adicional e usam capacidade total apenas se estiverem `CONFIRMED`. Até o prazo, o grupo pode removê-los para liberar a vaga. A reconciliação administrativa continua disponível e auditada.

## API e persistência

- `GET /api/invitations/current` devolve os participantes ativos. A projeção usa `created_at, id`, com vaga calculada pela posição da linha. A remoção preserva identidade, versão e estado dos acompanhantes seguintes.
- `POST /api/invitations/guests` cria `ADDITIONAL CONFIRMED` em uma única instrução. A interface envia `{ name, operationId, occupied }` para deduplicar tentativas da mesma inclusão e recusar outra escrita sobre a mesma posição observada. O corpo legado `{ name }` permanece aceito e sujeito às duas cotas, com um identificador atribuído pelo servidor. Os triggers D1 validam cota e capacidade na escrita e auditam apenas a inclusão efetiva.
- `PATCH /api/invitations/guests/:id` aplica `respond` a nominais e `remove` a acompanhantes com a versão atual. Tentativas de responder, renomear ou substituir acompanhantes pelo fluxo do convidado são recusadas. Remover marca `removed_at`, limpa o nome e registra `ADDITIONAL_REMOVED` com os estados envolvidos, sem nomes no histórico.
- Os erros `attendee_limit`, `additional_limit`, `stale_slots`, `stale_participant`, `invalid_full_name` e `rsvp_closed` distinguem situações que exigem ações diferentes. Cada mutação exige sessão válida e prazo aberto no servidor. As migrations `0001` a `0007` atendem o fluxo. A atualização dispensa alteração de esquema ou conversão de registros existentes.

## Homologar localmente

1. Abra **Grupo fictício com duas vagas livres** e percorra os três estados dos nominais. Escolha um estado, aguarde o salvamento automático e recarregue. Adicione dois acompanhantes fictícios, remova o primeiro e confirme que o segundo passou à vaga 1.
2. Compare com **Grupo fictício sem vagas adicionais**, **Aurora** com uma vaga e **Grupo fictício com capacidade total atingida**. Abra o mesmo grupo em duas abas para observar a atualização da lista e a validação de vagas no servidor.
3. Abra os convites de registros legados e de RSVP encerrado. Confirme que nenhum registro muda sozinho. Teste o código e o link do convite e os atalhos revogado, expirado e rotacionado. Registre o aceite no checklist. [Guia local](homologacao-local.md) · [Checklist](homologacao-checklist.md).
