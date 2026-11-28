# Site de casamento de Luzia e Marcio

O site usa React, TypeScript, Vite, Tailwind CSS e Cloudflare Workers com Static Assets. O painel administrativo roda em um Worker separado. Os dois Workers usam D1 local para convites, RSVP e presentes e R2 local privado para imagens do catálogo.

Referência do HANDOFF-010 no SDD `main` em [`7477e9664e8341da4d144f8cb25110122cc9a55b`](https://github.com/marcioulissescosta-tech/wedding-site-sdd/commit/7477e9664e8341da4d144f8cb25110122cc9a55b).

## Experimentar o site completo localmente

```powershell
npm.cmd run demo:setup
npm.cmd run demo:start
```

O terminal informa as URLs em `127.0.0.1`. O Chromium abre o roteiro com links e códigos fictícios, o site e duas janelas administrativas. Use um link ou digite o código na página **Meu convite** para acessar evento, hospedagem e presentes. O mapa, o Pix, a IA e o desafio de código são simulações. Em outro terminal, use `npm.cmd run demo:status` para verificar e `npm.cmd run demo:stop` para encerrar preservando as alterações.

[Guia da demonstração](docs/homologacao-local.md) · [Checklist para Luzia e Marcio](docs/homologacao-checklist.md) · [Acesso por convite](docs/acesso-convites.md) · [Meu Convite e acompanhantes](docs/rsvp-lista-acompanhantes.md) · [Administração de convites](docs/admin-convites-ux.md) · [Páginas do painel](docs/admin-paginas.md) · [Mural de votos](docs/mural.md)

## Executar no Windows

Use Node.js 24 LTS (24.13.1 ou superior dentro da linha 24), npm 11 ou superior e PowerShell. `npm.cmd` funciona também em terminais que bloqueiam scripts `.ps1`.

```powershell
npm.cmd ci
npm.cmd run dev
```

Abra `http://127.0.0.1:5173` com o servidor em execução. O plugin Cloudflare para Vite executa o Worker localmente. Em outro terminal, consulte a API:

```powershell
Invoke-RestMethod http://127.0.0.1:5173/api/health
```

`GET /api/health` retorna HTTP 200 com `{"status":"ok","service":"wedding-site"}`. Caminhos de API desconhecidos retornam HTTP 404 em JSON. Métodos diferentes de `GET` na rota de health retornam HTTP 405.

## Páginas do site para convidados

| URL | Conteúdo desta entrega |
| --- | --- |
| `/` | Apresentação dos noivos, boas-vindas provisórias e atalhos |
| `/nossa-historia` | Espaço editorial provisório para a história dos noivos |
| `/evento` | Data, horário e local com «A definir». O mapa depende do endereço aprovado (DEC-010) |
| `/hospedagem` | Hospedagem, transporte e FAQ publicados no CMS, com fallback provisório |
| `/galeria` | Álbuns e fotos publicados conforme a visibilidade da sessão |
| `/presentes` | Catálogo simbólico, declaração identificada e Pix individual de valor fixo quando aprovado |
| `/privacidade` | Informações provisórias sobre o aviso e o encerramento do site (DEC-011) |
| `/convite` | Orientação de acesso ou RSVP para a sessão ativa daquela aba |
| `/convite/:token` | Entrada por link direto válido no formato da rota. O navegador limpa o caminho assim que o app inicia |

As páginas têm URLs próprias e navegáveis por links nativos. A home é pública. Meu convite e Privacidade são exceções funcionais. O Worker valida a sessão no D1 para servir as demais páginas e as APIs exigem o contexto da aba. Álbum ou foto PUBLIC legado requer convite válido do mesmo evento. Caminhos desconhecidos inclusive sob `/api` retornam `404` em JSON.

## Convites e D1 local

```powershell
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run dev
```

O binding `DB` usa o identificador explícito `rsvp-local-only` e estado persistido em `.wrangler/state`. A migration é versionada e reaplicá-la no mesmo banco é seguro. O seed imprime cinco links **fictícios** no terminal local para testar convite aberto, somente leitura, revogado, expirado e grupo independente. Para limpar a massa e recomeçar, execute `npm.cmd run db:reset` e depois `npm.cmd run db:seed`. O reset remove somente eventos marcados como fixtures e seus registros dependentes. Os testes aplicam a migration a um banco isolado em `.wrangler/rsvp-test-*` por execução.

### Contrato HTTP do RSVP

Todos os caminhos abaixo ficam sob `/api/invitations` e retornam respostas com `Cache-Control: no-store` e `Referrer-Policy: no-referrer`. Operações de escrita exigem `Origin` igual à origem do Worker e os payloads aceitos como JSON têm limite de 2048 bytes.

| Método e caminho | Entrada e resposta |
| --- | --- |
| `POST /session` | `Authorization: Bearer` com o token de 256 bits, sem corpo. Retorna `200` e `{context}` com cookie de sessão |
| `GET /current` | Cookie e cabeçalho `X-RSVP-Context`. Retorna `200` com grupo, cotas, vagas disponíveis, estado de leitura e participantes ativos com versão |
| `POST /guests` | Cookie, contexto e `{name}`. Cria `ADDITIONAL` pendente e retorna `201` |
| `PATCH /guests/:id` | Cookie, contexto, `version` e `action`. `respond` exige `status` (`PENDING`, `CONFIRMED`, `DECLINED`). `rename` e `replace` exigem `name`. `remove` exige apenas a ação e a versão. Retorna `204` |
| `DELETE /session` | Cookie e contexto. Revoga a sessão e retorna `204` |

`400` indica entrada inválida, `403` origem recusada e `405` método incorreto. `404` é genérico para convites indisponíveis e para participantes fora do escopo autorizado. `409` distingue prazo encerrado, cota atingida ou versão antiga para orientar a interface. Os nomes são normalizados em NFC e limitados a 120 caracteres Unicode. A versão impede que uma tela antiga altere a resposta de um acompanhante recém-substituído.

### Sessão, concorrência e prazo

- Emita preferencialmente links no formato `/convite#<token>`. O fragmento fica no navegador. A rota `/convite/<token>` também funciona, mas o token chega à infraestrutura que recebe a requisição inicial antes de o navegador limpar o histórico. Antes de habilitar essa forma em produção, revisar qualquer registro de URL ou cabeçalho na infraestrutura, inclusive proxies, logs de borda e relatórios de erro. Os links são credenciais que devem ser compartilhadas somente com o grupo.
- O app troca o token por sessão de até 30 minutos. O cookie é `HttpOnly`, `SameSite=Strict`, restrito ao caminho da API e `Secure` em HTTPS. HTTP é aceito apenas em loopback para desenvolvimento. Apenas o identificador de contexto, que não autoriza acesso sem o cookie, fica no `sessionStorage` da aba para permitir recarga. Abrir um novo convite pode invalidar a sessão visual da aba anterior porque o navegador mantém um cookie por origem. Se a sessão terminar, reabra o link original.
- D1 guarda somente hashes SHA-256 dos tokens e credenciais de sessão. Cada operação revalida o convite, o evento, a expiração e o vínculo com o hash vigente. As escritas combinam autorização, prazo, tipo de participante e versão no próprio SQL. Triggers verificam as duas cotas e gravam o histórico na mesma instrução. Se a cota falhar, D1 desfaz a alteração e a auditoria daquele comando. O histórico registra referências, ação, estado anterior/novo e instante, sem nomes. Remover um adicional apaga seu nome do registro ativo e reutiliza somente a sua vaga adicional.
- Datas de prazo, expiração e retenção são instantes Unix em milissegundos UTC. O evento guarda também o fuso IANA. A entrada administrativa futura deve resolver o horário civil nesse fuso, com offset explícito. A API usa o instante de recebimento no Worker. Em `agora >= prazo`, o convite válido permanece somente para leitura. As datas reais continuam pendentes pela DEC-010.

Antes da publicação, configurar rate limiting de borda para troca de sessão e mutações, inclusive tentativas inválidas, com limites por origem e por convite/sessão sem expor o token. Avaliar Turnstile server-side para abuso de sessão, configurar redação de logs e verificar as proteções em produção mediante aprovação. A integração real do Worker administrativo com Google/Access/MFA, o aviso definitivo de privacidade e a operação de expurgo da DEC-011 seguem pendentes.

## Painel administrativo local

```powershell
npm.cmd exec -- playwright install chromium firefox webkit
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run dev:admin
```

`dev:admin` compila os bundles separados em `admin/dist`, inicia o Worker em `127.0.0.1:5174` e abre um Chromium isolado. O processo auxiliar gera uma chave RSA efêmera, publica só o JWKS no loopback e injeta o JWT sintético apenas nas requisições desse contexto de navegador para o Worker. Feche o Chromium para encerrar a sessão local. A opção `npm.cmd run dev:admin -- --smoke` valida o painel em modo headless e termina automaticamente. Uma aba comum sem JWT recebe `403`.

O painel usa o mesmo D1 local do site público. Para usar um link fictício emitido pelo painel, inicie `npm.cmd run dev` em outro terminal e abra o link no navegador de teste. `db:migrate` aplica as migrations `0001` a `0009` ou só as pendentes. Use `npm.cmd run build:admin` para compilar isoladamente e `npm.cmd run test:admin` para testar API, assinaturas, dados e UI. Os testes do painel usam um banco descartável independente.

O runbook descreve os bindings de Access, o contrato administrativo, a ordem da migration e as verificações que ainda exigem autorização em produção. [Runbook administrativo](docs/admin-access.md)

Use `npm.cmd run demo:setup` e `npm.cmd run demo:start` para revisar o Pix de cada presente com duas identidades sintéticas. Os QR da demonstração contêm somente texto fictício. [Pix individual por presente](docs/pix-por-presente.md)

O HANDOFF-006 usa `npm.cmd run dev:messages` para experimentar mensagens e sugestões simuladas. A moderação usa o painel administrativo local existente. [Mensagens, consentimento e IA](docs/mensagens-votos-ia.md)

O HANDOFF-007 usa os mesmos Workers e um bucket R2 local exclusivo para a galeria. O painel gerencia fotos, álbuns, visibilidade e apresentação. [Operação local da galeria](docs/galeria.md)

O HANDOFF-008 adiciona um CMS para início, história, evento, hospedagem, transporte e FAQ. [Operação local do CMS](docs/conteudo-site.md)

## Proposta visual para revisão

A proposta usa fundo marfim, verde oliva, Georgia nos títulos e a fonte do sistema no texto. As cores e regras de composição ficam em `src/styles.css`, e os textos em `src/PublicPages.tsx`. A ilustração decorativa de abertura foi criada com ImageGen e está em `public/visual/`, em duas resoluções WebP servidas localmente.

<details>
<summary>Prompt da ilustração provisória</summary>

Photorealistic editorial still life for a provisional Brazilian wedding website hero, portrait 4:5 frame. A single wispy branch of white cosmos blossoms and petite buds with deep olive and muted sage leaves drapes diagonally from upper right across warm ivory handmade cotton paper. Airy arrangement, singular art-directed arrangement, generous clean paper negative space, lightly wrinkled natural linen and a soft oblique late-afternoon shadow. Tactile fine grain, warm ivory and olive tones, quiet romantic stationery editorial, naturalistic and refined. A thin unlettered ivory envelope just peeking into the lower corner is acceptable. The whole frame is a decorative still life. No people, hands, rings, wedding location, actual event objects, graphic frames, lettering, typography, dates, logos or watermarks. Avoid overly saturated greens, harsh shadows and clutter.

</details>

Paleta, fontes, imagem, textos finais, data, horário, endereço, mapa, sugestões de hospedagem e aviso de privacidade aguardam revisão ou aprovação.

## Verificar e compilar

```powershell
npm.cmd exec -- playwright install chromium firefox webkit
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test
npm.cmd run build
```

O `test` compila a aplicação e executa um preview local em `127.0.0.1:4173`. A suíte cobre contrato HTTP, D1 emulado, concorrência de escritas, regressão das páginas públicas e RSVP por toque e teclado em Chromium, Firefox e WebKit. Use `npm.cmd run test -- --project=api` para executar API e integração D1 sem instalar navegadores. Os perfis Android e iOS usam emulação. A verificação em aparelhos físicos continua pendente. O build gera os assets e o Worker em `dist/`.

Execute `npm.cmd run preview` depois do build para abrir uma prévia local do bundle. Execute `npm.cmd run cf-typegen` ao precisar regenerar `worker-configuration.d.ts` a partir do `wrangler.jsonc`.

## Estrutura

| Caminho | Responsabilidade |
| --- | --- |
| `index.html`, `src/` | Entrada, componentes e estilos do frontend público |
| `public/_headers` | Cabeçalhos dos assets estáticos |
| `public/visual/` | Ilustração provisória da abertura |
| `worker/public/` | Entrada e rotas HTTP do Worker público |
| `admin/`, `worker/admin/` | Frontend, configuração e rotas do Worker administrativo |
| `migrations/`, `scripts/` | Esquema do D1 e ferramentas de massa fictícia local |
| `shared/` | Contratos compartilhados por frontend e Worker |
| `tests/` | Testes HTTP, de layout e de interação no navegador |
| `vite.config.ts`, `wrangler.jsonc` | Integração do build e do runtime local |

## Configuração e limites

A execução local dispensa contas, bindings e segredos. Mantenha configurações locais sensíveis em arquivos ignorados pelo Git, como `.dev.vars` ou `.env`, e fora de variáveis `VITE_*` expostas ao navegador.

A DEC-009 reserva produção como único ambiente remoto. Publicação, migrações em produção, alterações de domínio e ativação de serviços com custo dependem de aprovação explícita.

As alterações locais podem ser revertidas no Git antes da publicação. O plano de reversão de produção será validado no handoff de infraestrutura.
