# Worker administrativo e Cloudflare Access

A base do HANDOFF-004 segue SPEC-004, SPEC-002 e DEC-007. O Worker em `admin/wrangler.jsonc` tem entrada, compilação e assets próprios. `run_worker_first: true` exige JWT antes do HTML, JavaScript, CSS, API e CSV. Workers compartilham somente o D1 de RSVP intencionalmente. O deploy do site público usa a configuração da raiz e seu build fica em `dist/`.

## Configuração protegida

Forneça estes valores ao Worker administrativo pelo ambiente. Omitir ou invalidar um deles resulta em acesso negado. Configure a allowlist com exatamente os dois e-mails, após normalização para minúsculas. Um token de tipo global ou de serviço não representa uma das duas identidades humanas.

| Binding | Valor esperado em produção |
| --- | --- |
| `ADMIN_ORIGIN` | Origem HTTPS exata `https://admin.luziaemarcio.com.br` |
| `PUBLIC_ORIGIN` | Origem HTTPS aprovada para os links dos convidados, sem caminho, consulta ou fragmento |
| `ACCESS_ISSUER` | Origem HTTPS do tenant `<slug>.cloudflareaccess.com` |
| `ACCESS_JWKS_URL` | `ACCESS_ISSUER` seguido de `/cdn-cgi/access/certs` |
| `ACCESS_AUDIENCE` | AUD da aplicação self-hosted de administração |
| `ACCESS_ALLOWLIST` | Array JSON dos dois endereços exatos em binding privado |

O backend usa JOSE para verificar `Cf-Access-Jwt-Assertion` com `RS256` e o JWKS do emissor configurado. A identidade é o `sub` do JWT de aplicação, associado ao e-mail de usuário verificado pelo IdP e assinado pelo Access. Tokens Access podem omitir a claim opcional `email_verified`. Se o emissor a incluiu, ela precisa ser verdadeira. A autenticação pelo Google e o segundo fator são propriedades das políticas do IdP/Access, que exigem evidência à parte. O JWT não é propagado para o binding de assets. [JWTs de aplicação do Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/application-token/) · [Validação de JWT](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)

## Contrato local da API

Todos os endpoints estão sob `/api/admin`, exigem JWT e respondem com `Cache-Control: private, no-store`. `POST` e `PATCH` exigem `Origin` igual à origem configurada e JSON de até 32 KiB. As listas aceitam `limit` de 1 a 50 e `offset` de 0 a 10.000, com padrão de 25 registros.

| Método e caminho relativo | Operação |
| --- | --- |
| `GET /session`, `GET /summary`, `GET /events` | Indicador de sessão, totais e eventos provisionados |
| `GET /invitations` | Convites paginados, com filtros `q` e `state` (`ACTIVE`, `EXPIRED`, `REVOKED`) |
| `POST /invitations` | `eventId`, `groupName`, `maxAttendees`, `maxAdditionalGuests`, `expiresAt` e `registered` com até 50 nomes na emissão |
| `GET /invitations/:id` | Nome, cotas, estado, expiração, contagens e versão, sem credencial |
| `PATCH /invitations/:id` | `version`, `groupName`, `maxAttendees`, `maxAdditionalGuests` e `expiresAt` |
| `POST /invitations/:id/rotate` | `version` e `expiresAt` (`null` mantém a expiração atual se ainda estiver no futuro) |
| `POST /invitations/:id/revoke` | `version`, com revogação definitiva do convite |
| `GET /invitations/:id/guests` | Participantes, com paginação e filtro `status` |
| `POST /invitations/:id/guests` | `name` e `type` (`REGISTERED` ou `ADDITIONAL`) |
| `PATCH /invitations/:id/guests/:guestId` | `version` e `action`. `update` e `replace` também recebem `name` e `status`. `replace` só serve a adicionais e inicia em `PENDING`. `remove` retira a pessoa da lista ativa |
| `PATCH /events/:id/deadline` | `version` e `deadline` |
| `GET /audit` | Eventos administrativos e histórico de RSVP paginados, com filtro `invitationId` |
| `POST /export` | CSV UTF-8 até 2.000 linhas, com `q`, `invitationId` e `status`. Use `null` para os dois últimos filtros quando não forem necessários |

Datas são instantes ISO com offset explícito convertidos para UTC. A configuração da data real do casamento permanece pendente pela DEC-010. Alterações administrativas podem ocorrer após o prazo de RSVP enquanto o evento estiver em operação. Desligamento configurado bloqueia novas escritas de convites e participantes. Dados de eventos após o teto configurado de retenção ficam fora das consultas. A exclusão física continua sendo uma operação de encerramento distinta.

A criação e a rotação retornam o link `/convite#<token>` na resposta daquela operação. D1 retém somente o hash. Sessões antigas deixam de funcionar no primeiro acesso após revogação, expiração ou rotação. Reabrir um convite expirado exige uma rotação com nova expiração. A interface fecha e descarta o link ao sair da janela. O histórico registra apenas referências, ação, instante, resultado e o hash de emissor e sujeito para o ator administrativo. A mutação e o sucesso na auditoria pertencem à mesma transação, reaproveitando os gatilhos de cotas de `0001`. O CSV é escapado e neutraliza prefixos de fórmulas com apóstrofo. Só é entregue após gravar a auditoria da exportação.

## Rastreabilidade da validação local

| Cenários | Testes |
| --- | --- |
| RF-009, CA-006, CA-038, CA-039 e CA-040 | `tests/admin/api.spec.ts` verifica JWTs de verdade no emulador, incluindo assinatura, claims, ausência de configuração, host alternativo e separação do Worker público |
| RF-010, CA-018, CA-019, CA-020 e CA-042 | A mesma suíte verifica histórico, pós-prazo, concorrência, rotação, expiração, revogação, exportação e ator verificado |
| RNF-004, RNF-011, CA-062, CA-065 e CA-066 | `tests/admin/browser.spec.ts` verifica os fluxos de convites e RSVP com tamanhos representativos, teclado, toque e downloads |
| RNF-002, RNF-003, RNF-006, RNF-010 e CA-056 | Migrations incrementais, fixture sintética em D1 isolado, verificação de dados minimizados e regressão do Worker público |

O CA-041 depende do Google e do Access reais. O inventário remoto do CA-055 depende de inspeção após provisionamento autorizado. A cobertura de CA-042 e CA-066 aqui se limita às operações de convidados e RSVP.

## Provisionamento futuro mediante autorização

1. Confirmar a origem pública e a data/horário aprovados, configurar os dois Workers com o mesmo D1 de produção e manter o identificador sintético `rsvp-local-only` somente em desenvolvimento. Fazer backup verificável, aplicar `0002` antes de publicar qualquer build que consulta `guests.admin_removed` e conferir os gatilhos em dados fictícios. A migration é aditiva e `0001` permanece como base.
2. Configurar Access no hostname administrativo inteiro com Google como único IdP e regra de permissão limitada às duas contas. Verificar que as duas contas têm MFA exigido pela política do Google. Configurar o período aprovado das sessões global, de aplicação e de MFA. Guardar configuração e evidências no ambiente autorizado. [Sessões e revogação no Access](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/)
3. Configurar os bindings protegidos e manter `workers_dev` e `preview_urls` desativados. Conferir que não existem DNS/rotas alternativos nem aplicações Access com regras permissivas. O hostname esperado e o JWT são exigidos no origin Worker mesmo com proteção de borda. Conferir que HTML, assets, API e CSV têm política de cache e que logs de borda, Access e Worker aplicam minimização e nunca registram JWT nem links.
4. Sob autorização, testar com os dois administradores e uma identidade fora da lista. Em sessões novas, observar que o segundo fator é efetivamente exigido. Verificar logout pelo caminho `/cdn-cgi/access/logout`, expiração e revogação no Access com a janela de propagação documentada. Ao remover uma identidade, revogar sessões e atualizar configurações de Access e Worker de forma coordenada. Com uma allowlist incompleta o Worker recusa todos os acessos até a lista voltar a ter duas identidades autorizadas. Registrar o resultado sem copiar credenciais ou dados reais dos convidados. [Sessões e logout](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/)
5. Confirmar que acesso anônimo e host alternativo recusam acesso e que o site público segue sem endpoints administrativos. Executar smoke tests com dados fictícios aprovados e verificar Safari iOS, Chrome Android e navegadores desktop. MFA real, revogação Access e operação remota continuam em aberto até essa validação. A DEC-009 prevê somente produção como ambiente remoto.
6. Para rollback, interromper escritas administrativas primeiro e preservar a migration aditiva. A versão pública de retorno precisa continuar filtrando `admin_removed`. Se o único build anterior não o fizer, manter as rotas de convite bloqueadas até disponibilizar um build compatível. Uma restauração de backup exige reconciliar alterações e auditorias ocorridas após a cópia. No encerramento da DEC-011, expurgar também o histórico, a auditoria global sem vínculo a evento, os CSVs próprios, as sessões e backups controlados.
