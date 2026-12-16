# HANDOFF-026B — Primeiro deploy beta

Os dois Workers foram publicados na conta Cloudflare que já hospedava o D1 e os buckets R2. Base SRC `93d6755c4d1e2578ec25ac18bf042ec90673a52f`, PR #48 integrado à `main`. SDD `main` em `880ddc537c3bbec2d0840740423fe6bfb96bceeb`. Foram executados os dois builds de beta e o smoke remoto reduzido. A auditoria visual do UX-002D continua na issue #46. [PR #48](https://github.com/marcioulissescosta-tech/wedding-site-src/pull/48) · [Issue #46](https://github.com/marcioulissescosta-tech/wedding-site-src/issues/46)

## Deploys e URLs

Referência normativa consultada na `main` do SDD em `880ddc537c3bbec2d0840740423fe6bfb96bceeb`. Escopo de publicação e acesso em RNF-001, RNF-003, RNF-007, CA-009, CA-038 a CA-041, CA-050, CA-055, CA-057 e CA-070/071. [SDD](https://github.com/marcioulissescosta-tech/wedding-site-sdd/tree/880ddc537c3bbec2d0840740423fe6bfb96bceeb)

| Worker | URL e resposta HTTPS | Deployment ID | Version ID |
| --- | --- | --- | --- |
| `wedding-site-public` | `https://luziaemarcio.com.br/` · `200` anônimo, TLS validado | `4c4e8792-f3ac-4c1b-8f1b-5860069c2a12` | `fa3e9f14-0de6-44bf-b5f9-53b552540374` |
| `wedding-site-admin` | `https://admin.luziaemarcio.com.br/` · `302` anônimo para o Cloudflare Access, TLS validado | `06ab06e9-19ae-47ad-baae-0c9728787016` | `044477f0-0374-46db-99d1-045bfc814ca6` |

Ambas as versões recebem 100% do tráfego dos respectivos Custom Domains. A zona está ativa e os dois hostnames resolveram DNS público após propagação. Instalei os secrets a partir das cópias protegidas, usando arquivos temporários de acesso restrito removidos ao fim de cada deploy. Pix real e IA real estão desabilitados.

## D1 e R2

- A única migration pendente era `0013_turnstile_redemptions.sql`. Registrei o bookmark de recuperação `00000006-00000000-00005136-2fd2cf95d8f274aa7704ff5270022ff9` antes de aplicar.
- A `0013` foi aplicada. A listagem final retornou zero migrations pendentes. Comparei o schema anterior e as contagens das 39 tabelas de dados. As contagens permaneceram em zero antes do smoke. `PRAGMA foreign_key_check` retornou zero violações.
- `DB` usa `wedding-site`. Os dois Workers apontam `GIFT_MEDIA` para `wedding-site-gifts` e `GALLERY_MEDIA` para `wedding-site-gallery`. Os dois buckets têm `r2.dev` desabilitado e nenhum domínio personalizado.
- Os bindings de rate limiting do público usam os namespaces `2601` e `2602`, com 5 e 20 tentativas por 60 segundos respectivamente. O código curto também aplica limites globais no D1.

## Controle de acesso

O Access cobre o hostname administrativo inteiro, com Google como único provedor, uma política Allow de duas identidades e MFA TOTP. As sessões da aplicação e do MFA estão configuradas em 24 h. As sondagens anônimas em `/`, `/resumo`, `/api/admin/session`, `/api/admin/summary` e no JavaScript do painel receberam `302` para o Team domain do Access, antes de entregar recursos privados.

O domínio público preserva os pontos anônimos previstos no SDD. A restrição do beta se aplica às jornadas privadas por convite e ao painel pela política Access. O domínio público segue sem Access global.

`workers.dev` e URLs de versão estão desativados nos dois Workers, conforme a API remota. `http://admin.luziaemarcio.com.br/` redireciona para HTTPS com `301`. A raiz pública ainda devolve `200` em HTTP. O endpoint de criação de sessão recusa HTTP com `403`. O `Always Use HTTPS` da zona estava desabilitado, e a tentativa de ativação pela API com a sessão do Wrangler retornou `403`.

## Smoke remoto

| Verificação | Resultado |
| --- | --- |
| Home, Meu Convite e Privacidade | `200` em HTTPS. Evento sem sessão redirecionou para o convite com `302`. |
| Convite e RSVP | Link longo fictício estabeleceu sessão (`200`). A consulta retornou o grupo isolado (`200`), a atualização de RSVP retornou `204` e a releitura confirmou a persistência. Logout retornou `204` e a sessão anterior passou a receber `404`. |
| Turnstile | O endpoint publicou configuração real (`200`). Ausência de token e token inválido foram negados (`404`), sem cookie. A aceitação de desafio real no navegador aguarda confirmação interativa. |
| Painel | HTML, assets e API anônimos redirecionaram para o Access (`302`). A validação com operador autenticado e TOTP aguarda confirmação interativa. |
| Galeria e R2 | A sessão fictícia listou o álbum autorizado e leu um objeto em cada bucket (`200`). Mídia sem sessão e imagem despublicada com convite retornaram `404`. O endpoint S3 sem credenciais recusou leitura direta (`400`). |
| Mural, Pix e IA | O Mural respondeu para a sessão fictícia. O detalhe do presente sintético retornou `pix: null`, e o endpoint de proteção informou sugestões de IA indisponíveis. |
| Privacidade e cache | As respostas privadas verificadas enviaram `Cache-Control: private, no-store`. O cookie de convite usou `Secure`, `HttpOnly` e `SameSite=Strict`. |

O primeiro deploy público `32c84a43-c36a-4772-85ad-5bfca00993ae` devolvia `503` ao validar o desafio. A data de compatibilidade `2026-11-20` precede o suporte padrão a `fetch` com `redirect: "error"`. A flag `fetch_redirect_error` no manifest gerado corrigiu essa falha sem alterar o código-fonte da base. O deploy corretivo devolveu `404` ao desafio inválido. Reaplicar a flag nos próximos builds até ela integrar a configuração versionada. [Documentação da flag](https://developers.cloudflare.com/workers/configuration/compatibility-flags/#reject-redirects-in-fetch)

## Rollback

O evento fictício, suas sessões e os três objetos sintéticos foram removidos do D1 e do R2. A verificação final não encontrou referências ao evento nem violações de chave estrangeira. O smoke interativo de Turnstile precisa de um novo convite descartável. Uma consulta inicial de metadados mostrou o e-mail do autor do deploy na saída do Wrangler. O relatório e as consultas posteriores o omitiram.

O painel ainda não tem versão anterior. A primeira versão pública devolve `503` na entrada por código e serve apenas como referência de diagnóstico. Para suspender o componente afetado, remover apenas seu Custom Domain em **Workers & Pages → Worker → Settings → Domains & Routes**. Manter a política Access administrativa, verificar que a rota deixou de responder e preservar D1, R2 e a migration aditiva `0013`. Se houver perda real de integridade, interromper escritas e avaliar Time Travel pelo bookmark acima, reconciliando escritas posteriores antes da restauração. [Remoção do Custom Domain](https://developers.cloudflare.com/api/resources/workers/subresources/domains/methods/delete/) · [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
