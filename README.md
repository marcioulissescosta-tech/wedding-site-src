# Site de casamento de Luzia e Marcio

O HANDOFF-002 usa a base React, TypeScript, Vite, Tailwind CSS e Cloudflare Workers com Static Assets do HANDOFF-001 para apresentar as páginas públicas do casamento. A identidade visual e os textos provisórios estão disponíveis para revisão local.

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

## Páginas públicas

| URL | Conteúdo desta entrega |
| --- | --- |
| `/` | Apresentação dos noivos, boas-vindas provisórias e atalhos |
| `/nossa-historia` | Espaço editorial provisório para a história dos noivos |
| `/evento` | Data, horário e local com «A definir». O mapa depende do endereço aprovado (DEC-010) |
| `/hospedagem` | Espaço para hospedagem e transporte, com perguntas frequentes provisórias |
| `/galeria` | Estado vazio enquanto as fotos aguardam aprovação |
| `/presentes` | Apresentação da futura lista simbólica |
| `/privacidade` | Informações provisórias sobre o aviso e o encerramento do site (DEC-011) |
| `/convite` | Aviso de que a consulta e a confirmação estão em preparação |

As páginas têm URLs próprias e navegáveis por links nativos. A lista compartilhada em `shared/publicRoutes.ts` permite que o Worker sirva o mesmo HTML de entrada apenas nos caminhos públicos declarados. Assim, links diretos e recargas usam o mesmo layout e a mesma navegação. A API, caminhos privados e URLs de convite com segmentos adicionais continuam respondendo com erro quando a rota solicitada não existe.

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

O `test` compila a aplicação e executa um preview local em `127.0.0.1:4173`. A suíte cobre o contrato HTTP, recarga e navegação das páginas públicas, ausência de overflow de 320 a 1280 px, teclado e toque em Chromium, Firefox e WebKit. Use `npm.cmd run test -- --project=api` para executar apenas os casos HTTP, sem instalar navegadores. Os perfis Android e iOS usam emulação. A verificação em aparelhos físicos continua pendente. O build gera os assets e o Worker em `dist/`.

Execute `npm.cmd run preview` depois do build para abrir uma prévia local do bundle. Execute `npm.cmd run cf-typegen` ao precisar regenerar `worker-configuration.d.ts` a partir do `wrangler.jsonc`.

## Estrutura

| Caminho | Responsabilidade |
| --- | --- |
| `index.html`, `src/` | Entrada, componentes e estilos do frontend público |
| `public/_headers` | Cabeçalhos dos assets estáticos |
| `public/visual/` | Ilustração provisória da abertura |
| `worker/public/` | Entrada e rotas HTTP do Worker público |
| `shared/` | Contratos compartilhados por frontend e Worker |
| `tests/` | Testes HTTP, de layout e de interação no navegador |
| `vite.config.ts`, `wrangler.jsonc` | Integração do build e do runtime local |

## Configuração e limites

A execução local dispensa contas, bindings e segredos. Mantenha configurações locais sensíveis em arquivos ignorados pelo Git, como `.dev.vars` ou `.env`, e fora de variáveis `VITE_*` expostas ao navegador.

O Worker público ocupa `worker/public/`. O Worker administrativo futuro terá entrada e configuração próprias. RSVP, presentes/Pix, galeria, mensagens, IA, administração e persistência ficam para handoffs específicos. A DEC-009 reserva produção como único ambiente remoto. Publicação, migrações em produção, alterações de domínio e ativação de serviços com custo dependem de aprovação explícita.

As alterações locais podem ser revertidas no Git antes da publicação. O plano de reversão de produção será validado no handoff de infraestrutura.
