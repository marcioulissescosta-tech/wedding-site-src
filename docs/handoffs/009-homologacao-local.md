# HANDOFF-009 — Homologação local integrada e experiência de teste do MVP

**Status:** PRONTO PARA EXECUÇÃO PELO CODEX
**Objetivo:** deixar o site e o painel completamente testáveis por pessoas, em ambiente **100% local**, antes de qualquer preparação ou implantação Cloudflare.
**Repositório:** `marcioulissescosta-tech/wedding-site-src`
**Branch:** `feature-local-acceptance`, baseada na `main` após merge de HANDOFF-008 / PR #9.
**SDD:** `marcioulissescosta-tech/wedding-site-sdd`, `main`; registrar SHA consultado.
**Proibições absolutas:** sem deploy, sem provisão nem uso de recursos remotos da Cloudflare (Workers, D1, R2, Access, Turnstile, Workers AI), sem tunneling/publicação externa, sem alteração em `main`, sem PR/merge sem autorização. Sem ferramentas analíticas terceiras.

## Justificativa e definição de pronto

Os HANDOFFs 001–008 desenvolveram funções isoladas e testes automatizados, mas os noivos precisam experimentar **a jornada inteira de ponta a ponta**, visualmente, a partir de links e um roteiro simples. O HANDOFF-009 não é “preparação para produção”; é um laboratório de homologação manual, reversível e seguro, com um conjunto **coerente** de dados fictícios, emulação de D1/R2, Access de teste e Workers AI fake.

**Pronto** significa que alguém consegue iniciar tudo com poucos comandos em Windows/PowerShell, abrir URL(s) locais do site e painel, entrar por um convite fictício, fazer RSVP, usar galeria, presentes/Pix sintético, votos/IA fake, moderação, CMS e administração, voltar e observar as alterações — sem editar código nem acionar serviços externos. Deve haver checklist claro com Passou / Falhou / Ajustar e espaço para comentários dos dois noivos.

## Leitura e alinhamento obrigatórios

- `AGENTS.md`, `README.md`, `package.json`, `docs/handoffs/001–008`, `docs/conteudo-site.md`, `docs/galeria.md`, `docs/mensagens-votos-ia.md`, `docs/presentes-pix.md`, `wrangler.jsonc`, `admin/wrangler.jsonc`.
- `scripts/rsvp-local.ts`, `scripts/rsvp-fixtures.ts`, `scripts/gifts-fixtures.ts`, `scripts/gallery-fixtures.ts`, `scripts/site-content-fixtures.ts`, `scripts/admin-dev.ts`, `vite.config.ts`, `playwright.config.ts`, `playwright.admin.config.ts`, `worker/public/index.ts`, `worker/admin/index.ts` e todas as UIs.
- SDD `main`: SPEC-001 a SPEC-004, requisitos RF-001–RF-022 e critérios CA-001–CA-066 pertinentes, decisões DEC-001–DEC-018 e DEC-010 pendente; não reabrir decisões ou preencher conteúdo real sem aprovação.

## Entrega A — Comando único de inicialização e diagnóstico

1. Implementar `npm run demo:setup` (ou nome equivalente) para verificar requisitos (Node >=24.13.1 <25 e npm >=11), instalar dependências somente via `npm ci` se necessário, aplicar migrations locais `0001`–`0006` e popular/validar fixtures fictícias e idempotentes. Não invocar comandos remotos nem alterar segredos ou D1/R2 externos.
2. Implementar `npm run demo:start` para iniciar **site e painel juntos**, em dois processos locais com término coordenado e limpeza adequada em Ctrl+C; expor URLs reais retornadas pelo ambiente, não inventar porta/hostname nem presumir que o painel já usa uma porta específica. Alternativamente permitir dois terminais se a execução conjunta realmente não for robusta, mas fornecer script de Windows pronto.
3. Implementar `npm run demo:status` para health check de ambas as aplicações, D1 local, buckets R2 locais e disponibilidade do fake IA; informar claramente o que foi verificado e o que não pode ser inferido sobre produção. Não acessar rede Cloudflare para health check.
4. Implementar `npm run demo:reset` **com confirmação explícita e escopo seguro**: limpar somente registros/objetos marcados como fixtures `fixture-*` nos stores de demo, sem tocar dados locais de desenvolvimento não-fictícios; parar serviços antes do reset, preservar scripts de migrations e exibir resultados. Para estado isolado da demo, preferir diretório próprio de persistência, diferente do usado em desenvolvimento/testes, com comandos de migração específicos para o estado isolado.
5. Documentar Windows PowerShell (usar `npm.cmd` se política de execução bloquear `.ps1`) e alternativa Mac/Linux, passos de erros típicos (porta ocupada, migration ausente, permissão no Windows, instalação Playwright, estado corrompido). Não exigir Docker, Proxmox, serviços hospedados ou domínio para começar.
6. O servidor deve fazer bind **apenas em loopback (127.0.0.1)** por padrão; não mudar para `0.0.0.0`/LAN, não configurar tunnel ou permitir acesso via internet sem autorização expressa. Se um futuro teste em celular físico exigir acesso pela LAN, **não executar automaticamente**: documentar necessidade de autorização, isolamento, ausência de dados reais e requisitos de sessão/cookies HTTPS; emulação local vale para o handoff.

## Entrega B — Cenário integrado, coerente e demonstrável

- Construir fixture de **um mesmo evento fictício** com data/hora sintéticas explicitamente rotuladas e fuso `America/Sao_Paulo`, data de RSVP ainda aberta, alguns convites válidos do mesmo evento (2 grupos), um com RSVP encerrado, outro revogado/expirado e um de outro evento para isolamento. Mantê-los em estado separado quando necessário para testar prazo e ciclo de vida.
- Conteúdo de home, história, cerimônia, hospedagem/transporte e FAQ, todos fictícios; iniciar com combinações de rascunho/publicado, sem aparentar que dados reais foram aprovados. Demonstrar publicação, despublicação e atualização pelo painel e reflexo após reload. A DEC-010 **permanece pendente**; permitir testar evento fictício apenas sob identificador demo/local, jamais usar binding de aprovação com evento real.
- Galeria com álbuns e imagens sintéticas com combinações PUBLIC/INVITED/PRIVATE e flags de publicação, todos visualmente identificáveis; testar preview e alteração de legenda/ordem/layout no admin.
- Presentes simbólicos fictícios com Pix **inequivocamente não pagável**, sem dados financeiros reais e com mensagem expressa “SIMULAÇÃO — NÃO REALIZAR PAGAMENTO”. Validar que o QR e chave gerados são de teste e não redirecionem a um recebedor real. Usar duas identidades Access **sintéticas** no painel, incluindo o procedimento de proposta e aprovação por contas diferentes; não simular MFA como se tivesse sido validado.
- Convites fictícios emitidos com link copiável para a URL/porta local correta; servidor deve fornecer link a partir da porta real e lembrar que abertura em outra máquina não funciona em loopback. Proteger token, expirar/resetar com segurança e não incluir links reais em logs ou fixtures versionadas. O seed deve produzir instruções temporárias para acessar cada grupo.
- Mensagens privadas, autorizadas pendentes e aprovadas para exemplificar painel/mural; demonstrar consentimento desmarcado, comprovante de revogação e retirada. IA fake determinística em PT-BR; caso de indisponibilidade/limite demonstrável e escrita manual sempre possível.
- Garantir que, depois de reiniciar os servidores (sem reset), alterações realizadas manualmente persistam em D1/R2 local. Seed de demo não pode sobrescrever edições nem gerar duplicatas em cada inicialização.
- **Não** utilizar `db:reset` genérico ou Playwright em estado da demo se isso apagar trabalho manual. Separar persistência e/ou rotinas com isolamento verificável.

## Entrega C — Roteiro manual completo para os noivos

Criar `docs/homologacao-local.md` que se leia como um guia de usuário, sem exigir conhecimento profundo de terminal:
1. Instalar e iniciar; URLs e contas fictícias; como sair/voltar, reiniciar e recuperar a demo.
2. Tour público: início, história, evento/mapa simulado, hospedagem/FAQ, galeria pública, presentes/Pix fictício e versão mobile responsiva.
3. Tour convidado: abrir convite de grupo, cadastrar acompanhante até a cota, responder RSVP individualmente, recusar/editar, persistir após reload; token inválido/revogado e grupo com prazo vencido. Acesso à galeria INVITED para grupos válidos sem compartilhar dados RSVP.
4. Tour presentes: selecionar remetente de convite ou nome livre, declarar presente, anexar votos com consentimento opcional, testar QR/cópia, pedir sugestão fake e editar/descartar, guardar comprovante e revogar publicação.
5. Tour administrador: dois usuários sintéticos, emitir/rotacionar/revogar convite, ajustar RSVP, exportar CSV, editar e publicar conteúdo, galeria, presentes, configurar Pix demo com segunda conta, moderar votos, ver auditorias.
6. Tour de revogação/privacidade: ocultar álbum, foto, presente e mensagem e verificar retorno do site; sem exposição de rascunhos; verificar eventos encerrados e FAQ.
7. Usabilidade: perguntas para os noivos sobre aparência, organização, clareza de textos, facilidade de uso, mobile, mensagens de erro e funcionalidades que desejam ajustar, com anotações e prioridade `BLOQUEANTE`, `IMPORTANTE`, `MELHORIA`.
8. Testes com endereços aprovados devem acontecer apenas após DEC-010; até lá usar placeholders ou dados visivelmente fictícios.

Criar checklist editável `docs/homologacao-checklist.md` com cenários, resultado `NÃO TESTADO`/`PASSOU`/`FALHOU`/`AJUSTAR`, comentário, responsável, evidência e versão/commit testado. Idealmente fornecer formulário local sem serviços externos ou template Markdown simples; não registrar dados pessoais reais em commits.

## Entrega D — Diagnóstico e testes automatizados de smoke

- Incluir `npm run demo:smoke` que execute verificações de integração rápidas contra ambiente demo descartável ou estado isolado, **sem modificar/destruir o estado de homologação manual**. Cobrir ambos Workers, API health, navegação, roteiro convidado/admin, upload sintético, Pix teste, IA fake, CMS e revogação.
- Usar navegador real (Playwright) quando viável e registrar evidências/resumo legíveis, mas não exigir reexecução de suíte inteira a cada início manual. Um comando separado `npm run demo:full-test` pode executar `npm run test` e `npm run test:admin` sequencialmente contra estados de teste descartáveis.
- Regredir todas as funcionalidades dos HANDOFFs 001–008. Identificar e corrigir defeitos necessários à **experiência local integrada**, incluindo links do seed e do painel que apontem portas erradas, estado de sessão, cookie, CORS entre origens, IA fake e isolamento de recursos emulados.
- Testar reinício/persistência, reset, recuperação de erros e abertura simultânea de site e admin; testar no Windows especialmente as diferenças entre `npm` e `npm.cmd`. Não mascarar falhas e não declarar testado um aparelho físico ou Cloudflare real.
- Responsividade Playwright: 320, 375, 390, 768 e 1280 px, orientação vertical/horizontal; Chromium, Firefox, WebKit, Edge quando instalado e emulações Android/iOS. Anotar se forem limitações de navegador emulado.
- Reportar **resultados reais** dos comandos `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run build:admin`, `npm run test`, `npm run test:admin`, `git diff --check`, migrations locais e novo smoke. Informar quantidades reais, falhas/flakiness e restrições do ambiente.

## Entrega E — Entrega ao usuário e limite de escopo

- No README, criar seção destacada **“Experimentar o site completo localmente”** com poucos comandos PowerShell, URLs, roteiros e aviso de que são simulações.
- Criar um comando de diagnóstico que diga **“Pronto para homologação local”**, não “Pronto para produção”. A homologação visual/funcional dependerá de aceite dos noivos, não apenas de testes automatizados.
- Se necessário, adicionar indicadores visuais `DEMONSTRAÇÃO LOCAL — DADOS FICTÍCIOS` apenas em modo demo, sem misturá-los ao build de produção nem quebrar a aparência final.
- Não iniciar CI/CD de deploy, configurações reais de Cloudflare, criação de buckets/Workers/D1 remotos, DNS, hostname público, Tunnel/Tailscale, autenticação Google real, registro de domínio ou validação Pix real.
- Não escolher cores/fontes/identidade visual definitiva; preparar o site para **revisão conjunta com a Luzia**, e registrar oportunidades de UX como feedback, não implementar subjetivamente mudanças significativas.
- Se restrições técnicas impedirem fluxo real local (p.ex. duas identidades admin, cookie do convite ou geração IA fake), registrar impeditivo e propor correção local, sem substituir silenciosamente por acesso remoto.
- Entregar somente na `feature-local-acceptance`; não abrir PR ou fazer merge sem autorização. Futura homologação e aceite devem anteceder qualquer handoff de infraestrutura/produção.

## Relatório final obrigatório

Enumerar comandos/URLs **verificados** (não presumir portas), como iniciar/parar/resetar e preservar estado, dados fictícios e cenários disponíveis, principais arquivos alterados, validações realmente executadas, limites das simulações, pendências para os noivos testarem, README + guias, e comprovar ausência de deploy/recurso remoto. Apresentar SHA do SDD consultado, contagem real de testes e commit da feature.
