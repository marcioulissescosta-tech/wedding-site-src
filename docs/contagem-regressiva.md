# Contagem regressiva no rodapé

HANDOFF-018. SDD `0f7350083985ff7b80f03af003cd94de6e154de0`, SPEC-006 §1, RF-032, CA-093/094 e DEC-030. A aprovação dos dados reais continua pendente na DEC-010.

O rodapé de qualquer página mostra a contagem somente após autorização do convite. A contagem em dias, horas, minutos e segundos usa a diferença até o instante da cerimônia. Da primeira à última fração do dia civil do evento no seu próprio fuso IANA, o texto é **É hoje!**. A partir da meia-noite seguinte, a contagem sai do rodapé. A hora do dispositivo fornece o instante atual e pode afetar a precisão se estiver incorreta. O fuso e o calendário configurados no navegador não determinam o dia do casamento.

## API e sessão

`GET /api/content/event-countdown` exige o contexto e o cookie da sessão validados em D1. A consulta verifica o evento ativo e a seleção do CMS. Reusa a validação de Evento para conferir `SITE_EVENT_DETAILS_APPROVED`, conteúdo publicado válido e fingerprint de `events.event_at` e `events.time_zone`. O endpoint dedicado evita carregar endereço e outras seções a cada consulta do rodapé.

| Status | Resposta |
|---|---|
| 200 | `{ eventAt, timeZone }` |
| 204 | Corpo vazio para evento autorizado sem dados aprovados ou após o dia civil do casamento |
| 404 | Erro genérico para sessão indisponível, evento encerrado ou seleção incompatível |
| 400 / 405 | Query ou método inválido |

O endpoint usa `Cache-Control: private, no-store`, `Vary: Cookie, X-RSVP-Context`, `X-Robots-Tag` e `X-Frame-Options: DENY`. A data não integra HTML, assets públicos, metadados ou armazenamento persistente do navegador. Os contratos de `/api/content/site` e `/api/content/invited` permanecem os mesmos.

O rodapé limpa o estado e cancela a consulta anterior antes de revalidar. Revalida ao entrar ou sair do convite, voltar à aba, recuperar uma página do histórico e a cada 15 segundos com a aba visível e contexto presente. Uma revogação ou expiração remota pode levar até a próxima verificação numa aba ociosa. O contador atualiza apenas sua própria subárvore a cada segundo, sem animação ou anúncios contínuos.

## Homologação

Use o [roteiro local](homologacao-local.md#navegar-como-visitante-e-convidado). O cenário positivo usa o evento fictício já publicado. Despublicar a seção Evento fornece o cenário sem aprovação visível. O smoke realiza as duas verificações com uma base descartável. Uma demo persistente mantém sua data original, inclusive se já passou. A entrega não requer migration nem configuração remota.
