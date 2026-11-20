# Site de casamento de Luzia e Marcio

O HANDOFF-001 estabelece a base local do site público com React, TypeScript, Vite, Tailwind CSS e Cloudflare Workers com Static Assets. A página inicial identifica o site como em desenvolvimento e exibe data, horário e local como «A definir», conforme a DEC-010.

Baseline consultada em `wedding-site-sdd/main`: [`82525faa53451912e3e64caeb6dbb3a21e9e9f3d`](https://github.com/marcioulissescosta-tech/wedding-site-sdd/commit/82525faa53451912e3e64caeb6dbb3a21e9e9f3d).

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

## Verificar e compilar

```powershell
npm.cmd exec -- playwright install chromium firefox webkit
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test
npm.cmd run build
```

O `test` compila a aplicação e executa um preview local em `127.0.0.1:4173`. A suíte cobre o contrato HTTP da API, os casos 404 e 405, a tela inicial de 320 a 1280 px, teclado e toque em navegadores do Playwright. Use `npm.cmd run test -- --project=api` para executar apenas os casos HTTP, sem instalar navegadores. Os perfis Android e iOS usam emulação. O build gera os assets e o Worker em `dist/`.

Execute `npm.cmd run preview` depois do build para abrir uma prévia local do bundle. Execute `npm.cmd run cf-typegen` ao precisar regenerar `worker-configuration.d.ts` a partir do `wrangler.jsonc`.

## Estrutura

| Caminho | Responsabilidade |
| --- | --- |
| `index.html`, `src/` | Entrada, componentes e estilos do frontend público |
| `public/_headers` | Cabeçalhos dos assets estáticos |
| `worker/public/` | Entrada e rotas HTTP do Worker público |
| `shared/` | Contratos compartilhados por frontend e Worker |
| `tests/` | Testes HTTP, de layout e de interação no navegador |
| `vite.config.ts`, `wrangler.jsonc` | Integração do build e do runtime local |

## Configuração e limites

A execução local dispensa contas, bindings e segredos. Mantenha configurações locais sensíveis em arquivos ignorados pelo Git, como `.dev.vars` ou `.env`, e fora de variáveis `VITE_*` expostas ao navegador.

O Worker público ocupa `worker/public/`. O Worker administrativo futuro terá entrada e configuração próprias. RSVP, presentes/Pix, galeria, mensagens, IA, administração e persistência ficam para handoffs específicos. A DEC-009 reserva produção como único ambiente remoto. Publicação, migrações em produção, alterações de domínio e ativação de serviços com custo dependem de aprovação explícita.

O bootstrap local pode ser revertido no Git antes da publicação. O plano de reversão de produção será validado no handoff de infraestrutura.
