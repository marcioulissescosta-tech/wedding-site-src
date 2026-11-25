# HANDOFF-011 — Meu Convite: lista triestado e acompanhantes progressivos

**Status:** PRONTO PARA EXECUÇÃO PELO CODEX.
**SRC:** `marcioulissescosta-tech/wedding-site-src`
**Branch obrigatória:** `feature-rsvp-ux` (criada de `main` **após** merge do PR #11 / HANDOFF-010).
**SDD:** `marcioulissescosta-tech/wedding-site-sdd`, branch `main`. Registrar SHA consultado no relatório.
**Rastreabilidade:** DEC-001, DEC-002, DEC-003, DEC-012, **DEC-021**, DEC-024; RF-005 a RF-008, **RF-025**; CA-001–005, CA-010–021, **CA-072–076**, CA-063, CA-065 e CA-083.
**Modo de execução:** desenvolvimento, D1/R2 emulados, testes e homologação local. **Sem deploy, uso/provisionamento Cloudflare remoto, PR, merge ou alterações em `main`**; nenhuma informação real de convidados.

## Objetivo

Redesenhar somente a experiência de **Meu Convite** para:
1. Exibir convidados nominais em **lista compacta**, sem cards individuais, e seus estados RSVP em controle acessível de três posições: `PENDING` neutro/não selecionado, `CONFIRMED` verde/ativado, `DECLINED` vermelho/desativado.
2. Tornar o cadastro de acompanhantes adicionais **linear e inequívoco**: uma caixa de nome por vaga autorizada; só a próxima vaga livre fica habilitada; preencher nome completo + clicar confirmar = **criar imediatamente ADDITIONAL CONFIRMED**. Depois do sucesso, o nome torna-se texto/label não editável com opção Remover; a caixa seguinte é habilitada. Não exigir confirmação de presença em outra etapa.
3. Remover acompanhante libera vaga, compacta a exibição pela ordem estável dos acompanhantes sobreviventes, e abre o próximo campo. Corrigir nome = remover + incluir novamente (auditado). Vagas nominais não são transferíveis.
4. Manter contratos de segurança e autorização do HANDOFF-010, incluindo código curto `XXXX-XXXX`, link longo, sessão por aba, conteúdo restrito por convite e prazo RSVP (somente leitura quando encerrado).

## Referências obrigatórias

Ler antes de implementar:
- SDD `main`: `docs/decisions/ADENDO-2026-11-homologacao.md`, `docs/specs/SPEC-002-convites-rsvp.md`, `docs/02-modelo-dominio.md`, `docs/03-criterios-aceitacao.md`, `docs/planning/ajustes-pos-homologacao-2026-11.md`, `docs/security/modelo-ameacas.md`, DEC-003 e DEC-012 no registro de decisões.
- SRC: `AGENTS.md`, handoffs 003, 009, 010 e guias `docs/acesso-convites.md`, `docs/homologacao-local.md`, `docs/homologacao-checklist.md`; `shared/rsvp.ts`, `src/rsvp/RsvpPanel.tsx`, `src/rsvp/client.ts`, estilos RSVP em `src/styles.css`, `worker/public/rsvp/api.ts`, `repository.ts`, `validation.ts`, `migrations/0001_rsvp.sql` a `0007_invitation_short_codes.sql`, `tests/rsvp.api.spec.ts`, `tests/rsvp.browser.spec.ts`, `scripts/demo/fixtures.ts`, `scripts/demo/smoke.ts`.
- Preservar `worker/public/index.ts`, `worker/gifts/*`, `worker/gallery/*`, `worker/content/*` e rotas/admin existentes, com testes de regressão.

## Entrega A — Semântica de domínio e API: acompanhante já CONFIRMED

1. Atualmente o endpoint `POST /api/invitations/guests` insere ADDITIONAL em `PENDING`. Alterar a transação para inserir `guest_type='ADDITIONAL'`, `rsvp_status='CONFIRMED'` e nome completo validado **na mesma escrita**, com `last_action='ADDITIONAL_ADDED'`. **Não** inserir pendente e confirmar numa segunda requisição; atomicidade evita estados intermediários e conflitos de capacidade.
2. Respeitar **ambos** os limites: `max_additional_guests` (número de registros ADDITIONAL ativos) e `max_attendees` (total de respostas CONFIRMED em nominais + adicionais). Reutilizar triggers existentes de D1 (`guests_insert_rsvp`, `guests_update_rsvp`) e transações que já fazem rollback atômico; preservar respostas HTTP distintas `additional_limit` e `attendee_limit`. Se o limite total for atingido mesmo havendo vagas extras visuais, informar claramente que não se pode confirmar novo acompanhante. Concorrência entre abas/clientes deve falhar sem duplicação.
3. Os convidados `REGISTERED` continuam podendo mudar entre `PENDING`, `CONFIRMED`, `DECLINED` até o prazo. A recusa nominal não libera nenhuma vaga EXTRA. Nome de nominal só pode ser alterado pelo administrador; garantir também no backend.
4. **Bloquear no endpoint PATCH de convidado** sobre ADDITIONAL CONFIRMED ações `rename`, `replace` e `respond` (tanto confirmando, recusando quanto retornando a pendente). O único comando de mutação disponível para acompanhantes confirmados no fluxo do convidado é `remove`. Não bastam esconder controles da UI. A administração possui endpoints e auditabilidade próprios, que não devem ser restringidos por essa nova regra.
5. Remover por `PATCH action:'remove'` deve continuar marcando `removed_at`, limpar dado pessoal antigo conforme política já existente, registrar `ADDITIONAL_REMOVED` no `rsvp_history` e preservar `Guest.id` e estado dos demais. Uma exclusão **nunca** renomeia, regrava ID, reordena ou modifica respostas de outros acompanhantes; apenas a projeção visual da lista é compactada. Correção é remoção auditada seguida de novo cadastro; o histórico não deve conter nomes anteriores em claro.
6. Manter respostas de `GET /api/invitations/current` **ordenadas de modo estável por criação** para ADDITIONAL (critério `created_at, id` já observado) e distinguir nominais. Se uma ordenação explícita adicional for indispensável, migration `0008` **apenas aditiva** e com rollback descrito; preferir não migrar banco quando a ordem estável já existir.
7. Nome completo: validar caracteres Unicode/acentuação, espaços, comprimento e entrada não vazia; preservar o validador `guestName` e acrescentar checagem sensata de nome completo segundo o SDD (pelo menos duas partes significativas, sem impedir sobrenomes compostos/hífens legítimos). Mensagem de erro acessível; não impor padrões que rejeitem nomes reais válidos em razão de origem cultural; se a regra mínima for incerta, documentar e permitir que os administradores ajustem nomes.
8. **Legados:** ADDITIONAL pré-existentes `PENDING` ou `DECLINED` não são convertidos para CONFIRMED automaticamente e não são apagados no setup/migration. Definir estratégia explícita, segura e testável: exibi-los identificados como registros anteriores com seu estado real e ação de remoção (até o prazo), sem lhes dar controle de responder/renomear. Eles continuam contando como registros ativos para cota adicional até remoção; `remainingAttendees` considera apenas CONFIRMED. Documentar como um novo cadastro só é habilitado depois de liberar a cota pela remoção. O administrador mantém capacidade de reconciliação auditada.
9. Sem alterar contratos de login por código curto, HMAC, `HttpOnly`/cookie, `X-RSVP-Context`, sessão por aba, expiração, revogação nem autorizações de outros endpoints. Não transformar uma simples alteração visual em novo esquema de autenticação.

## Entrega B — UI da lista de convidados nominais

1. Substituir o componente `GuestCard` com form `select` + botão salvar por **linhas de lista** (nome, status textual e controle triestado), adaptáveis ao mobile. O controle apresenta os três estados **Pendente / Confirmado / Recusado**, com correspondência visual neutro / verde / vermelho; não usar uma chave binária real que perca o estado pendente.
2. Implementação acessível como `radiogroup` com três opções ou controle segmentado equivalente (não um select disfarçado): semântica correta `aria-checked`, rotação por teclado, foco, `label` por participante, mensagens de sucesso/erro e não depender somente da cor. O estado **PENDING** é uma escolha válida e pode ser restaurado; não transformar ausência de clique em CONFIRMED.
3. Persistir em `PATCH /api/invitations/guests/:id` com versão otimista e feedback de conflito; escolher se persistir imediatamente após clique/seleção ou com confirmação explícita por linha, mantendo baixa fricção e prevenção de toques acidentais. Recomendação: controle triestado com confirmação por ação e feedback de salvamento, sem duplicar formulários por participante. Em falha, não deixar UI exibir status não salvo como definitivo; atualizar somente após releitura do D1.
4. Como são nominais, nomes sempre são somente leitura. Para grupo de 0 nominais, exibir estado vazio claro.

## Entrega C — UI progressiva dos acompanhantes

1. Calcular em frontend a lista de ADDITIONAL ativos na **ordem fornecida pelo backend**; criar representação de `maxAdditionalGuests` posições virtuais. Posição preenchida mostra **label/texto não editável** + botão Remover; posição vazia apresenta textbox com label "Nome completo do acompanhante N" e botão lateral Confirmar, mas somente **a primeira posição vazia** habilitada; demais campos devem existir na tela, bloqueados e identificados.
2. Exemplo vinculante para duas vagas: inicialmente campo 1 habilitado, campo 2 desabilitado; ao salvar nome 1, linha 1 vira label com Remover e campo 2 habilita; ao salvar nome 2, ambas viram labels; ao remover nome 1, nome 2 passa a ser a primeira label e campo 2 reaparece habilitado; se apenas nome 1 existia, remoção restaura campo 1 habilitado e campo 2 desabilitado. Com 0 vagas, mostrar orientação, sem campos; com 1, apenas um.
3. Campo vazio **não cria linha no banco** nem ocupa cota. Não exigir botão confirmar RSVP separadamente; a gravação direta é CONFIRMED. Depois do sucesso, limpar input e atualizar dados antes de renderizar como label; ao falhar (limite, rede, versão), preservar texto digitado para correção e dar feedback sem duplicar cadastros.
4. Pedir confirmação simples antes de remover (ou oferecer confirmação explícita no próprio fluxo) para reduzir exclusão acidental; avisar que o nome não poderá ser editado: para corrigir, remover e cadastrar outra vez. A exclusão não poderá modificar outros convidados, nem criar RSVP pendente de forma indireta.
5. Se houver legados PENDING/DECLINED, mostrar cada registro existente em linha identificada "Registro anterior — pendente/recusado", com texto de estado real e Remover (quando gravável), sem convertê-los em labels CONFIRMED falsas; não duplicar a posição ocupada com textbox vazio. A ordem permanece estável.
6. Quando `readOnly` for true, listar pessoas e vagas sem habilitar mudança, inclusão ou exclusão; mensagens informam que é preciso procurar os noivos. Expiração/revogação continua impedindo leitura.
7. Teclado mobile `autoComplete='name'` e labels apropriados, foco ao liberar próximo campo, preservação de foco após remoção, mensagens em `aria-live`, espaçamento para toque. Não alterar a identidade visual final do site além de adaptar a lista aos componentes/cores provisórios.

## Entrega D — Demo integrada, testes e guia

1. Atualizar `scripts/demo/fixtures.ts` com **dados sintéticos** para grupos com 0, 1 e 2 vagas, 2 confirmados e exclusão compactadora, todos pendentes/recusados nominais, capacidade total já alcançada, registro legado ADDITIONAL PENDING e DECLINED, prazo RSVP encerrado, convite rotacionado/revogado/expirado e dois eventos. Nunca usar nomes de convidados reais.
2. Atualizar `scripts/demo/smoke.ts` para a nova UI e semântica: deixar de esperar `POST` em PENDING; exigir ADDITIONAL CONFIRMED imediatamente e exibir label com botão Remover. Testar remoção/compactação, preservação após reinício e compatibilidade com credenciais do HANDOFF-010. Não depender de labels ou botões que serão removidos.
3. Incluir cobertura automatizada CA-072–076 e casos:
   - Nominais em estados neutro/verde/vermelho com foco/teclado/toque; PENDING permanece neutro; edição só de status e reconsulta após falha.
   - 2 vagas inicialmente, após primeira inclusão, após segunda, remoção da primeira (B move para 1), remoção da última, campos desbloqueados corretamente; 0 e 1 vaga.
   - Incluir ADDITIONAL já CONFIRMED no D1; DELETE/remoção apenas marca removido e libera cota; tentativas diretas de `respond`, `rename` e `replace` em ADDITIONAL CONFIRMED falham, mantendo estado e histórico corretos.
   - Capacity `max_attendees` distinta de `max_additional_guests`, concorrência entre abas/solicitações, sem atualização parcial ou dois campos desbloqueados simultaneamente.
   - Legacy PENDING/DECLINED preservado, exibido com rótulo fiel e sem confirmação automática; não apagar no upgrade.
   - RSVP fechado só leitura, token revogado/expirado bloqueia, troca de código curto ou link longo preserva isolamento por aba e grupo.
   - Regressão de conteúdo restrito (evento, hospedagem, presentes), galeria PUBLIC/INVITED, Pix fake, IA fake, mensagens e administração.
4. Testar `GET /api/invitations/current` consistente após navegador voltar de bfcache, reload, troca de aba e logout; testar Safari iOS emulado/Firefox/WebKit/Chromium/Edge quando disponível e widths 320/375/390/768/1280 px, portrait/landscape, teclado e acessibilidade.
5. Atualizar `docs/homologacao-local.md`, `docs/homologacao-checklist.md`, README se necessário, e criar `docs/rsvp-lista-acompanhantes.md` com diagrama textual dos estados, contrato de API, tratamento de legado, capacidade e roteiro manual para os noivos.
6. Comandos mínimos a executar e relatar **com resultados reais**: `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run build:admin`, `npm run test`, `npm run test:admin`, `npm run demo:smoke`, `git diff --check`; preparar/iniciar/parar demo em loopback, reiniciar e verificar persistência do RSVP. Se precisar migration nova, testar upgrade incremental preservando dados.
7. A demo mantém D1/R2 **locais e persistentes**, mas smoke/regressão usam dados descartáveis separados; `demo:setup` não pode substituir alterações realizadas pelos noivos; `demo:reset -- --confirm` continua explícito e limitado aos cenários de demonstração.

## Fora do escopo / aprovações

- Não implementar ainda lista expansível, modal, date-picker ou auditoria lazy do admin: **HANDOFF-012**.
- Não migrar Pix global para pagamento bancário individual por presente: **HANDOFF-013**.
- Não mudar arquitetura Cloudflare, chaves reais, DNS, Google/Access real, Turnstile real ou deploy.
- Não alterar data/local definitivos do casamento, que permanecem dependentes da DEC-010. Não mudar o conjunto de regras de privacidade, publicação ou uso de IA.
- Não reabrir regras já aprovadas: `REGISTERED` não é transferível; `ADDITIONAL` ocupa somente vagas autorizadas; prazo RSVP mantém leitura; qualquer grupo válido pode acessar galeria INVITED de seu evento.

## Relatório esperado

SHA do SDD, arquivos modificados, endpoints e migrations usados, como o controle triestado funciona (inclusive PENDING), tabela de exemplos de 0/1/2 vagas, auditoria/removal/legados, testes executados e totais reais, comandos e portas **efetivamente** observados na demo, limitações e blockers, evidências de ausência de alterações remotas. Concluir **somente na `feature-rsvp-ux`**, sem PR, merge, deploy ou mudanças na `main`.
