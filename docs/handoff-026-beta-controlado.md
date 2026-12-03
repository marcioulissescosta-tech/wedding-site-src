# HANDOFF-026 — Provisionamento do beta controlado

**02/12/2026 (America/Sao_Paulo). D1 e R2 provisionados. Publicação bloqueada.** Nenhum dos dois Workers foi publicado e nenhuma URL de beta está verificada. O beta é a primeira fase do único ambiente remoto de produção, conforme a DEC-009.

- SRC `main` na base `b2157a57fd38114364ef910b6369784f77207295`. Preparação na branch `feature/handoff-026-beta-controlado`.
- SDD `main` verificada no GitHub em `880ddc537c3bbec2d0840740423fe6bfb96bceeb`. Consultados requisitos, critérios, decisões, especificações 001 a 004, domínio, topologia, ameaças e Definition of Done. A DEC-010 segue pendente. Para visibilidade da galeria, prevalecem os CA-085 e CA-086 revisados sobre a redação anterior da topologia. [Referência do SDD](https://github.com/marcioulissescosta-tech/wedding-site-sdd/tree/880ddc537c3bbec2d0840740423fe6bfb96bceeb)

## Inventário e URLs

| Item | Resultado observado |
| --- | --- |
| Conta | Wrangler `4.165.0`, `whoami` autenticado por OAuth em uma única conta. O escopo exibido inclui D1, Workers e Turnstile. Um token dedicado fornecido por arquivo protegido permitiu a consulta somente leitura do Access. |
| D1 `wedding-site` | Criado na região ENAM, ID `ee5b0bc0-5cf7-435b-a0af-f9119ad9b9b1`. `0001`–`0012` aplicadas e verificadas anteriormente. A migration aditiva `0013_turnstile_redemptions.sql` foi preparada localmente e está pendente de aplicação remota antes do deploy do Worker público. |
| R2 | Depois da ativação pelo responsável, `r2 bucket list` consultou a conta com sucesso e não retornou buckets. Foram criados `wedding-site-gifts` e `wedding-site-gallery`, ambos em ENAM, classe Standard, com zero objetos. `r2 bucket dev-url get` confirmou `r2.dev` desabilitado e `r2 bucket domain list` confirmou ausência de domínios personalizados nos dois. |
| `wedding-site-public` e `wedding-site-admin` | A consulta de deploys retornou `10007` para ambos. Sem versões publicadas ou versões anteriores para rollback. |
| `https://luziaemarcio.com.br/` | Delegação pública confirmada com dois servidores NS Cloudflare. A consulta A ficou sem endereço e o HTTPS falhou na resolução do hostname (`curl` 6). |
| `https://admin.luziaemarcio.com.br/` | Consultas A e CNAME retornaram NXDOMAIN. As sondagens HTTPS da raiz, da API e de um caminho de assets falharam na resolução (`curl` 6). |
| JWKS do Access | `https://marcio-costa.cloudflareaccess.com/cdn-cgi/access/certs` respondeu por HTTPS com duas chaves RSA compatíveis com RS256. |
| Aplicação Access | A API confirmou `Wedding Site - Administração` como Self-hosted no hostname inteiro, sem overrides públicos ou outro app com caminho no mesmo hostname. O único IdP retornado é Google. A política Allow tem exatamente duas identidades individuais, sem políticas Bypass ou Service Auth. O MFA efetivo exige TOTP. As sessões de aplicação e MFA estão configuradas em 24 h. |

## Configuração preparada

`wrangler.beta.jsonc` e `admin/wrangler.beta.jsonc` compartilham o ID real do D1 e apontam para os mesmos buckets R2 privados. Os dois desativam `workers.dev`, URLs de versão e observabilidade do Worker. O Worker processa primeiro todas as requisições de assets. O beta administrativo declara `ADMIN_ORIGIN=https://admin.luziaemarcio.com.br`, `PUBLIC_ORIGIN=https://luziaemarcio.com.br`, `ACCESS_ISSUER=https://marcio-costa.cloudflareaccess.com` e `ACCESS_JWKS_URL=https://marcio-costa.cloudflareaccess.com/cdn-cgi/access/certs`. Os nomes `ACCESS_AUDIENCE`, `ACCESS_ALLOWLIST` e `INVITE_CODE_PEPPER` estão em `secrets.required`. Pix real e Workers AI estão desabilitados. Nenhuma credencial, convite, foto ou dado bancário real foi usado no smoke.

| Binding | Bucket R2 nos dois Workers |
| --- | --- |
| `GIFT_MEDIA` | `wedding-site-gifts` |
| `GALLERY_MEDIA` | `wedding-site-gallery` |

O inventário confirma a configuração privada na conta, conforme RNF-003 e o controle de armazenamento de CA-050 e CA-086. A entrega de mídia via Worker e as recusas de acesso ainda dependem do smoke remoto. [Acesso público do R2](https://developers.cloudflare.com/r2/buckets/public-buckets/)

O AUD e a allowlist foram obtidos pela API e guardados com `INVITE_CODE_PEPPER` em um arquivo criptografado com DPAPI, fora do repositório e vinculado à conta Windows. A releitura confirmou em memória que o AUD e as duas identidades coincidem com a política atual e que o pepper é hexadecimal de 32 bytes. Os secrets serão injetados no primeiro deploy autorizado. Nenhum valor foi incluído em logs ou no relatório.

`vite.config.ts` e `vite.admin.config.ts` selecionam esses arquivos com `--mode beta` e emitem artefatos em `.wrangler/beta-dist` e `admin/.wrangler/beta-dist`. Esse modo desabilita conexões remotas no desenvolvimento pelo Vite. Os arquivos `wrangler.jsonc` de desenvolvimento preservam os bindings de emulação. Use o `--config` explícito para operações Wrangler. O plugin Vite registra a configuração do último build para uso implícito.

O público prepara `INVITE_CODE_EDGE_LIMIT` com 5 tentativas por 60 segundos e `GIFT_RATE_LIMIT` com 20 por 60 segundos. São valores iniciais por localidade, com chaves definidas no código. Conferir os IDs `2601` e `2602` na conta e calibrar os limites com o smoke. O código curto mantém os limites globais em D1. A sessão de convite usa cookie `Secure`, `HttpOnly` e `SameSite=Strict` em HTTPS. O painel valida o JWT de aplicação, o hostname e a lista de exatamente dois operadores antes de servir HTML, assets ou API. As respostas privadas e administrativas usam `private, no-store`. [Rate Limiting da Cloudflare](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) · [Versões de Workers](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/)

## Turnstile no beta público

A API da Cloudflare confirmou que o widget aceita `luziaemarcio.com.br` e que a Site Key e a Secret Key correspondem ao mesmo widget. Os bindings públicos `INVITE_CODE_TURNSTILE_SITE_KEY` e `GIFT_TURNSTILE_SITE_KEY` usam a mesma Site Key em `wrangler.beta.jsonc`. O frontend recebe a chave pelos endpoints de proteção existentes. A Secret Key foi preparada em um arquivo DPAPI fora do repositório, junto com o pepper compartilhado. A Secret Key será injetada exclusivamente no Worker público. O painel tem seu próprio conjunto de secrets, com o mesmo pepper.

| Fluxo | Proteção aplicada |
| --- | --- |
| Entrada ou troca de sessão por código curto | `invite_code`, limite de borda, limite global e bloqueio progressivo em D1. |
| Link longo, troca de sessão por link, leitura, logout e RSVP | Mantêm os contratos de credencial forte ou sessão ativa e validação de origem nas mutações. |
| Seleção de remetente e envio de presente ou recado | `gift_sender` e `gift_submit`. `gift_ai` continua protegido para quando a IA for habilitada. |
| Envio de fotos | `gallery_batch` protege a abertura do lote. O envio de cada arquivo continua sujeito à sessão, à autorização do lote e aos limites existentes. |
| Solicitações de privacidade | `gift_revoke` e `gallery_withdraw` exigem desafio e comprovante. A leitura do aviso e o acesso aos formulários permanecem públicos. |
| Curtidas do Mural | Mantêm a sessão de convite e os limites existentes, conforme RF-030. |

O Worker usa o `POST` oficial Siteverify e exige sucesso, hostname e ação exatos e timestamp dentro dos cinco minutos. A `0013` registra somente hash e expiração, com inserção única no D1 para rejeitar reuso simultâneo inclusive entre ações. Registros expirados são removidos nas validações seguintes. Falhas do provedor ou do D1 conservam a recusa. O fluxo local usa o modo de demo e mocks controlados. A verificação com um token real de navegador depende do hostname publicado sob controle de acesso. [Validação do Turnstile](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)

Rastreabilidade do incremento no SDD `880ddc5` em RF-005/006, RF-016/018/019, RF-023/024, RF-035 e RNF-003/006/010, com destaque para CA-027, CA-033/034, CA-056, CA-070/071 e CA-103/104.

## Verificações executadas

| Verificação | Resultado |
| --- | --- |
| `npm run lint`, `npm run typecheck`, `git diff --check` | Passaram. |
| `npm run build`, `npm run build:admin` | Passaram com a configuração local. |
| `npm run build -- --mode beta`, `npm run build:admin -- --mode beta` | Compilaram, com avisos sobre secrets pendentes. Os Wrangler gerados apontam ao D1 real e aos dois buckets R2 verificados, com assets disponíveis, Pix real desabilitado e sem rotas, `workers.dev` ou URLs de versão. |
| `npm test`, `npm run test:admin` | 209 testes públicos e 91 administrativos passaram, com emulação móvel e navegadores desktop. |
| Revalidação R2 após o provisionamento | Lint, typecheck e os dois builds de beta passaram. Conferência dos manifests compilados confirmou o mesmo mapeamento de R2 e ausência de rotas nos dois artefatos. Passaram 10 testes públicos de presentes, galeria e envio de fotos, e 8 administrativos de presentes e galeria, com D1/R2 emulados. Os dois `wrangler.jsonc` locais são idênticos à base. |
| Revalidação administrativa de Access | Lint, typecheck, build de beta e 26 testes de API administrativa passaram. O manifest confirma as quatro variáveis, os três secrets obrigatórios por nome, Pix desabilitado, `run_worker_first: true`, `workers_dev: false`, `preview_urls: false` e ausência de rotas. A conta confirmou o D1 e os dois buckets, com zero migrations pendentes. |
| Revalidação Turnstile | Lint, typecheck, builds locais e build público de beta passaram. `npm test` teve 210 testes públicos aprovados e `npm run test:admin` teve 91 administrativos aprovados. Os mocks cobrem token válido, ausente, inválido, expirado e reutilizado, hostname e ação incorretos, indisponibilidade de Siteverify, reuso entre ações e resgate simultâneo. O D1 remoto lista somente `0013` como pendente. |
| `npm run demo:smoke` | 21 etapas passaram em Chromium headless com fixtures sintéticas, D1 e R2 emulados e Access sintético. O smoke verificou o upgrade de `0007` até `0013`, com preservação do CMS, seleção, auditoria e histórico. O Pix exercitado foi simulado. |

## Condições para publicar

1. Obter autorização explícita para vincular os hostnames. A zona está delegada à Cloudflare. Falta verificar certificados e HTTPS dos dois hostnames. Configurar a política de borda do hostname público para o grupo aprovado do beta, mantendo a exigência de convite da aplicação para as áreas restritas.
2. Validar a política em sessões reais e a janela de 24 h observada para aplicação e MFA diante da exigência de sessões curtas do SDD. Testar a negativa de uma terceira identidade e a ausência de acesso a HTML, API e assets sem autenticação. [Hierarquia de Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) · [MFA independente](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/independent-mfa/) · [Contrato do painel](admin-access.md)
3. Antes da publicação, confirmar que `0013_turnstile_redemptions.sql` é a única migration pendente, registrar um bookmark atual e aplicá-la com autorização. Injetar os secrets preparados com `--secrets-file` na publicação autorizada, usando arquivos protegidos fora do repositório. A verificação real do Siteverify com tokens gerados no hostname fica para o smoke controlado. O Worker administrativo ainda não existe na conta (`10007`). Usar `secret put` ou `secret bulk` em um Worker inexistente pode criar um script inicial. [Secrets no Wrangler](https://developers.cloudflare.com/workers/wrangler/configuration/#secrets-configuration-property)
4. Verificar redirecionamento HTTP/HTTPS, headers, HSTS quando aprovado para o domínio, cache privado sem override de borda e `X-Robots-Tag` no beta. Revisar logs e retenção de Access, borda e auditoria, incluindo exclusão de tokens, conteúdo de requisições, dados bancários e dados pessoais da telemetria. Registrar prazo de expurgo do smoke. Para dados de produção, vincular o encerramento e o teto de três meses de calendário à data aprovada na DEC-010 e incluir D1, R2, logs, cópias e exports controlados, conforme DEC-011.
5. Antes do deploy, confirmar com cada operador a disponibilidade dos autenticadores permitidos e colher evidência de conclusão do MFA, sem coletar OTP, credenciais ou tokens de sessão. Validar no Access a negativa de uma terceira identidade e a política de expiração, revogação e logout. A verificação de MFA real continua **BLOCKED**. Depois da publicação controlada, um testador admitido ao beta, com sessão de aplicação anônima, deve exercitar as exceções públicas e receber bloqueio nas áreas restritas. Usar convite sintético para confirmar e reler RSVP, verificar leitura após o prazo, revogar e testar a negação da leitura. Exercitar Galeria e mídia R2 por Worker, Mural publicado e oculto, Pix indisponível mesmo com presente sintético, e ausência da API admin no público. Remover registros e objetos descartáveis do smoke ao terminar.

## Comandos da primeira publicação controlada

Executar somente após concluir os controles acima e receber autorização para a mudança remota e o vínculo dos hostnames. Usar a raiz da branch revisada. `WEDDING_ADMIN_SECRETS_FILE` e `WEDDING_PUBLIC_SECRETS_FILE` devem indicar arquivos JSON temporários com acesso restrito, materializados a partir dos arquivos DPAPI no momento do deploy e excluídos ao terminar. Os nomes exigidos constam em `secrets.required` nos respectivos Wrangler. A política de borda precede a vinculação dos Workers.

```powershell
npm.cmd exec -- wrangler d1 migrations list DB --config wrangler.beta.jsonc --remote
npm.cmd exec -- wrangler d1 time-travel info wedding-site --config wrangler.beta.jsonc
npm.cmd exec -- wrangler d1 migrations apply DB --config wrangler.beta.jsonc --remote
npm.cmd exec -- wrangler d1 migrations list DB --config wrangler.beta.jsonc --remote
npm.cmd run build:admin -- --mode beta
npm.cmd run build -- --mode beta
npm.cmd exec -- wrangler deploy --config admin/.wrangler/beta-dist/wedding_site_admin/wrangler.json --domain admin.luziaemarcio.com.br --secrets-file "$env:WEDDING_ADMIN_SECRETS_FILE"
npm.cmd exec -- wrangler deploy --config .wrangler/beta-dist/wedding_site_public/wrangler.json --domain luziaemarcio.com.br --secrets-file "$env:WEDDING_PUBLIC_SECRETS_FILE"
npm.cmd exec -- wrangler deployments list --config admin/wrangler.beta.jsonc
npm.cmd exec -- wrangler deployments list --config wrangler.beta.jsonc
```

## Rollback e monitoramento

Na primeira publicação, registrar os IDs dos dois deploys. Se um controle falhar, retirar as rotas da aplicação de forma coordenada mantendo o bloqueio de borda, interromper escritas e preservar o estado para diagnóstico. A primeira publicação não tem build anterior. Em releases posteriores, só restaurar versão compatível com o D1. Para restauração do D1, reconciliar escritas desde o ponto escolhido e validar a integridade antes de atender tráfego. Time Travel é recuperação do D1, sem abranger objetos R2. [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)

O bookmark D1 anterior às migrations foi obtido via `d1 time-travel info` e refere-se ao banco vazio. Não houve exportação porque o D1 era recém-criado e estava sem dados. Bookmark `00000001-00000000-00005135-9b34c9944c5e436e0e49031fbb04b758`, sujeito à janela de retenção do plano. A restauração não foi exercitada.

Para aplicar `0013`, registrar um novo bookmark antes da mudança. A migration só acrescenta uma tabela e um índice, e pode permanecer em um rollback de código. O Worker público com a integração precisa dessa tabela para aceitar desafios.

Após liberar rotas, acompanhar disponibilidade, `5xx`, `429`, falhas de Turnstile/Access e tentativas de acesso negado. Conferir consumo de Workers, D1 e R2 no painel de métricas, retenção dos registros e a janela disponível de Time Travel. A ativação de alertas e a verificação de custos permanecem pendentes. Os limiares iniciais dos bindings e a janela real de sessões precisam ser confirmados no beta.

## Rastreabilidade

Escopo funcional RF-001 a RF-022 e adendos aplicáveis, com destaque para RF-009 e RF-010. Controles de publicação e operação RNF-001 a RNF-011, especialmente RNF-001 a RNF-003 e RNF-006 a RNF-010. CA-008/009, CA-038 a CA-042, CA-047 a CA-061, CA-067 a CA-071, CA-081 a CA-083 e CA-085/086 são centrais para este handoff. A verificação local cobre isolamento em emulação (CA-056) e exercita cenários de convite, RSVP, autorização, mídia privada e Mural. A confirmação em produção de CA-009, CA-041, CA-055 e CA-057 depende da conta, das rotas e das políticas reais.

A issue #46 foi consultada e está aberta. O deslocamento mobile e a divergência tipográfica do rodapé público conservam o estado **FAIL**. Permanecem os estados **BLOCKED** do HANDOFF-025C. [Issue #46](https://github.com/marcioulissescosta-tech/wedding-site-src/issues/46) · [Relatório HANDOFF-025C](handoff-025c-relatorio.md)

Os arquivos de preparação estão na branch de trabalho local. Revisão, aprovação e PR para `main` seguem pendentes.
