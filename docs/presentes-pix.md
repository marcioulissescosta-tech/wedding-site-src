# Presentes simbólicos e Pix

O catálogo, as imagens, o Pix e as declarações passaram a exigir uma sessão válida do evento do presente. O remetente pode digitar o próprio nome dentro dessa sessão. [Regras de acesso](acesso-convites.md).

O HANDOFF-005 implementa RF-011, RF-016 e RF-017 usando o SDD em `82525faa53451912e3e64caeb6dbb3a21e9e9f3d`. O catálogo oferece o mesmo presente a vários remetentes. Cada declaração tem status `DECLARED` e vincula um participante elegível ou guarda um nome informado. Um UUID por operação permite repetir uma requisição sem criar outra linha. Uma nova operação pode declarar o mesmo presente novamente.

## Desenvolvimento local

```powershell
npm.cmd ci
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run dev
```

Abra `/presentes` no site local. Em outro terminal, execute `npm.cmd run dev:admin -- --dual` para abrir dois contextos de navegador com identidades Access sintéticas. `db:seed` cria dados fictícios e uma configuração Pix de demonstração. `db:reset` remove somente eventos fictícios, objetos R2 rastreados desses eventos e suas dependências. Execute o reset com os servidores locais parados.

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
npm.cmd run build:admin
npm.cmd run test
npm.cmd run test:admin
git diff --check
```

As duas suítes Playwright usam a porta `4173`. Execute uma por vez. Cada suíte aplica as migrations em um estado descartável com dados fictícios. Com Edge instalado, defina `$env:TEST_EDGE = '1'` para incluí-lo nas duas suítes.

## Dados, sessão e Pix

- `0003_gifts.sql` é aditiva. Guarda valores sugeridos em centavos, usa versões otimistas para edição e preserva as declarações quando um presente é arquivado. Uma declaração poderá ser referenciada pela entidade de mensagens no handoff correspondente.
- `GET /api/gifts/catalog` e os endpoints de detalhe e mídia consultam publicação, exclusão e ciclo de vida do evento. A escolha por nome livre usa `/api/gifts/:id/contributions`. A escolha vinculada usa `/api/invitations/gifts/:id/senders` e `/api/invitations/gifts/:id/contributions`, sob o escopo do cookie de convite. A sessão, o participante e o evento são revalidados no D1 em cada operação. O prazo de RSVP rege o RSVP, enquanto revogação ou expiração do convite revogam a identificação vinculada.
- O Pix estático usa uma chave aleatória em UUID e monta um único BR Code, com valor sugerido em centavos, `txid` sem referência (`***`) e CRC16. O QR é gerado no navegador a partir do mesmo texto oferecido para cópia. Copiar e declarar são ações independentes. O site orienta a conferir o recebedor no aplicativo bancário, que é onde uma eventual transferência acontece. [Manual de Padrões para Iniciação do Pix do Banco Central](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/Regulamento_Pix/II_ManualdePadroesparaIniciacaodoPix.pdf)
- O painel exige uma proposta com confirmação textual e uma aprovação por outra conta autorizada no Access, que redigita a mesma chave e confirma a operação. Cada etapa exige uma asserção assinada emitida nos últimos dez minutos. A proposta expira em quinze minutos, guarda apenas o hash da chave e está vinculada à versão da configuração. A auditoria registra ator pseudonimizado, ação, alvo, instante e resultado, sem a chave. A configuração atual guarda a chave no D1 e a entrega pública depende de aprovação, publicação, evento ativo e habilitação no Worker.

## Mídia, rollback e expurgo

A imagem recebe um identificador opaco e fica privada até ser associada e publicada explicitamente. O servidor valida o PNG e remove metadados. O painel converte PNG, JPEG e WebP para PNG antes do envio. O D1 rastreia o objeto antes do upload. A associação valida a versão e a mudança de estado em D1. A retirada bloqueia a entrega imediatamente, e a exclusão física é repetível pelo painel. O botão **Repetir limpeza de imagens** trata objetos aposentados e uploads abandonados há pelo menos uma hora. A operação só reivindica objetos sem referência ativa.

Para uma futura publicação, aplique a migration antes dos Workers. Em caso de rollback, retire os endpoints com a versão anterior dos Workers e preserve as tabelas e a auditoria para recuperação. Antes do expurgo autorizado de um evento, use as chaves rastreadas para remover seus objetos R2 e verifique a remoção antes de excluir os metadados D1 em cascata. Quando o evento encerrar ou chegar ao prazo de expurgo, o Worker bloqueia o acesso conforme o ciclo de vida. A execução operacional do expurgo, inclusive dos backups sob controle do projeto, segue a DEC-011.

## Pré-requisitos de produção

- O Worker público exige `GIFT_PUBLIC_ORIGIN` com o origin HTTPS, `GIFT_RATE_LIMIT` com o binding Cloudflare, `GIFT_TURNSTILE_SITE_KEY` e o segredo `GIFT_TURNSTILE_SECRET` para declarar ou buscar remetentes. O backend valida `action` e `hostname` na Siteverify. No loopback, os testes usam limite atômico por ação no D1. Em produção, valide widget, políticas de borda e telemetria. O binding tem escopo por localidade e a limitação de borda deve complementar o limite da aplicação. [Validação Turnstile](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) · [Binding de Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
- `GIFTS_PIX_LIVE_ENABLED=true` exige autorização e configuração nos dois Workers. Antes de ativar, valide as duas identidades Google/Cloudflare Access com MFA, a emissão e o ciclo de vida dos JWTs e o destinatário real. `iat` recente mede a emissão da asserção e não comprova uma nova autenticação MFA. Confira o recebedor e o formato no aplicativo bancário antes da publicação. Guarde a configuração Pix no D1 de acesso restrito e exclua chave, corpo de requisição, remetentes e credenciais da telemetria.
- A configuração real do evento depende da DEC-010. Ainda serão necessários o aceite de privacidade, o processo de expurgo, a verificação em aparelhos físicos e a aprovação para o vínculo aos recursos D1/R2, aos domínios e ao Access reais. Mensagens, retirada de consentimento para publicação, moderação e Workers AI pertencem aos handoffs correspondentes.
