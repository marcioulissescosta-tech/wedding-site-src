# Administração de convites

O HANDOFF-012 aplica DEC-022, RF-026 e CA-077 a CA-079 da SPEC-004. Referência consultada no SDD `main` em `5c0b757247d370f6897b07bb696444e7990e885d`.

## Consultar e editar

1. Em **Convites e grupos**, filtre pelo nome ou estado. Abaixo do nome, o cabeçalho segue **Estado - Convidados - Confirmados - Acompanhantes**. Convidados inclui nominais e acompanhantes ativos. Um convite válido fica **Ativo** enquanto houver pendências e **Finalizado** quando não houver. **Expirado** e **Revogado** têm precedência. A classificação administrativa preserva o acesso e o prazo de RSVP.
2. Expanda um grupo para ver todos os participantes ativos em linhas com nome, resposta e botões **Editar** e **Excluir**. A resposta **Rejeitado** corresponde a `DECLINED`.
3. Use **Editar grupo** no fim da expansão para alterar os dados ou incluir um participante. O modal consulta a versão atual, permite Escape ou cancelar e devolve o foco ao botão. Em caso de conflito, use **Carregar versão atual** e revise o rascunho preservado. A rotação de convite expirado pede nova expiração antes de gerar link e código.
4. Abra **Auditoria** para consultar as primeiras 25 linhas. Filtre pela origem do registro ou apenas pelo grupo aberto. **Próxima** carrega outra página no Worker. Fechar a seção aborta a leitura em andamento. Ao reabrir, a consulta começa na primeira página.

## Expiração e fusos

O formulário usa calendário, horas e minutos e um fuso IANA explícito. O fuso cadastrado no evento é o padrão para criar e exibir a expiração. O navegador usa `Intl.DateTimeFormat` no fuso selecionado para identificar os offsets próximos da data e verificar cada instante por conversão de volta à hora civil. A API recebe ISO com `Z`; as regras de expiração e de rotação são validadas no Worker. O fuso usado na entrada é uma forma de escolher o instante. Ao reabrir, a exibição usa o fuso do evento.

Horários inexistentes ou duplicados em transições de horário de verão são rejeitados. Escolha outro horário ou selecione UTC. Ao editar outros campos sem tocar na expiração, o modal mantém o instante exato, inclusive segundos e milissegundos legados. A expiração do convite e o prazo de RSVP são controles distintos.

## API, segurança e operação local

- `GET /api/admin/invitations` continua filtrado e paginado. Cada resumo inclui o estado derivado e o fuso do evento. Ao expandir, a interface consulta todas as páginas de `GET /api/admin/invitations/:id/guests` para aquele grupo. Colapsar ou trocar de grupo aborta a consulta anterior. A edição lê o detalhe atual e usa `PATCH` com a versão.
- `GET /api/admin/audit` mantém consultas por `limit` e `offset` e aceita `source=ADMIN|RSVP` e `invitationId`. A interface usa `before` para continuar do último registro, ordenado por instante, origem e identificador, inclusive além de 10 mil registros. A API segue verificando Access, validade do evento e retenção.
- A etapa usa o esquema D1 existente e as migrations `0001`–`0007`. Um rollback de código no ambiente local pode voltar o painel e a API à versão anterior, preservando o banco e as edições já gravadas.
- O roteiro inclui grupos de São Paulo, UTC, Nova York e Lisboa e histórico fictício com mais de uma página. `npm.cmd run demo:setup` acrescenta os cenários sem sobrescrever mudanças manuais. Access e recursos são emulados em loopback. A validação em dispositivos físicos, Google/MFA e produção depende de outra etapa. [Guia de homologação](homologacao-local.md) · [Checklist](homologacao-checklist.md).
