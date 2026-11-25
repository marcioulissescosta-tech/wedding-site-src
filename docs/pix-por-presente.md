# Pix individual por presente

HANDOFF-013 na branch `feature-gift-pix-per-item`, com base no commit `25ca75491364e9dce18a22535441a0e7fa9f8b9b` da `main` do SDD oficial. Rastreabilidade em DEC-015, DEC-019, DEC-023, DEC-024, RF-011, RF-017, RF-027, RF-028, SPEC-003 e SPEC-004.

## Dados e estados

```mermaid
erDiagram
  events ||--o{ gifts : "event_id"
  gifts ||--o{ gift_item_pix : "event_id, gift_id"
  events ||--o{ gift_item_pix_audit : "event_id"
  events ||--o| gift_pix : "histórico global"
  events ||--o| gift_pix_proposals : "histórico global"
```

`0008_gift_pix_per_item.sql` acrescenta versões de Pix por presente. A chave estrangeira composta exige o mesmo evento do presente. Cada versão contém valor fixo em centavos, moeda BRL, modalidade, recebedor, artefato, fingerprint SHA-256 e dados da proposta e aprovação. O material e os dados de origem da versão são imutáveis. Índices parciais permitem uma proposta e uma cobrança publicada por presente. A gravação recusa um payload que já faça parte do histórico de outro presente, inclusive quando os valores coincidem. Propor uma substituição tira de circulação a proposta anterior. Aprovar a nova versão substitui a cobrança anterior na mesma operação. A cobrança publicada continua disponível durante a revisão de uma substituição, desde que o presente continue ativo e o valor permaneça igual.

Alterar o valor ou arquivar o presente suspende propostas e cobranças em um trigger da mesma mutação D1. Alterar título, ordem, descrição ou mídia preserva a aprovação do Pix. Despublicar o presente oculta imediatamente o Pix junto com o detalhe. Publicar novamente pode exibir a cobrança previamente aprovada se ela continuar válida e o valor coincidir. O upload de imagem mantém a regra existente de exigir republicação do presente.

## Contratos

Todas as rotas administrativas abaixo estão sob `/api/admin/gifts/:giftId/pix`, usam Access verificado pelo Worker e rejeitam mutações de outra origem. Valor e evento vêm do D1. A resposta administrativa contém estado, modalidade, valor, recebedor, versão e expiração da proposta pendente. O payload fica fora do GET e da auditoria.

| Método e rota | Contrato |
|---|---|
| `GET /` | Versão atual, configuração publicada, proposta vigente e estado mais recente |
| `GET /qr?version=N` | Prévia SVG autenticada da cobrança aprovada na versão indicada. A resposta usa `no-store` |
| `POST /proposal` | `version`, `confirmation`, `kind`, `receiver`, `payload`, `bankUrl` e `qrPayload`. Os dois últimos aceitam `null`. Use a frase apresentada no painel |
| `POST /approval` | `version`, `proposalId`, `confirmation` e o mesmo `payload` entregue ao segundo operador para conferência |
| `POST /revoke` | `version` e `confirmation`. Revoga cobrança e proposta do presente |

O segundo operador confere valor e recebedor e redigita o material. A asserção Access deve ter menos de dez minutos em cada mutação. A proposta expira após quinze minutos. A aprovação exige conta e identificador de ator distintos, o mesmo fingerprint, a versão mais recente, o mesmo valor e o presente publicado. A aprovação já publica a cobrança, conforme a ação explícita do painel. O D1 decide o resultado sob concorrência e grava a auditoria com ator pseudonimizado, alvo, ação e resultado. Falhas retornam códigos genéricos sem ecoar o material.

`GET /api/gifts/:giftId` exige sessão de convite válida daquele evento e devolve `pix: null` quando faltar uma cobrança elegível. Catálogo e mídia permanecem protegidos. O QR e o texto para copiar usam o mesmo payload aprovado. O catálogo independe do prazo RSVP e a revogação ou expiração do convite bloqueia o acesso. Declarações, mensagens e consentimento seguem seus fluxos. Uma declaração informa aos noivos a intenção registrada pelo remetente.

## Verificação bancária

- **EMV estático de valor fixo.** O Worker valida TLV ASCII sem tags repetidas, CRC16-CCITT, identificador Pix, BRL (986), país BR, valor positivo com duas casas decimais, nome, cidade e referência. A modalidade implementada para ativação futura exige chave aleatória em UUID, hash do destinatário previamente autorizado em `GIFTS_PIX_BENEFICIARY_SHA256`, `GIFTS_PIX_LIVE_ENABLED=true` nos dois Workers e origem pública HTTPS configurada. O campo opcional `qrPayload` representa o texto já decodificado de um QR recebido e precisa ser idêntico ao BR Code. A interface gera seu próprio QR a partir desse BR Code. O fluxo não recebe a imagem bancária como entrada. A validação estrutural e o hash não atestam emissão, titularidade ou crédito. [Padrões para iniciação do Pix, Banco Central](https://www.bcb.gov.br/estabilidadefinanceira/pix-normas)
- **Link HTTPS com QR.** A configuração `GIFTS_PIX_BANK_HOSTS` restringe nomes de host exatos. A URL precisa estar no formato canônico, sem credenciais, portas alternativas, parâmetros ou fragmentos. Mesmo com QR ou BR Code, a API retorna validação pendente até existir um verificador PSP autorizado que ateste cobrança, destino, valor, vínculo do QR e segurança de redirecionamento. O Worker não abre a URL. Cobranças dinâmicas também dependem dessa integração. Uma URL isolada permanece indisponível e jamais alimenta o QR ou a caixa de cópia.
- **Simulação local.** As fixtures e os operadores usam identificadores como `DEMO-NOVA-COBRANCA`. O Worker aceita essa modalidade só em HTTP no loopback, com recebedor fictício, e produz texto com marcador `SIMULACAO - NAO REALIZAR PAGAMENTO`, identificador do presente e centavos. O QR traz esse texto. A tela usa aviso explícito, rótulo de simulação e nenhum link bancário. O fluxo de simulação recusa material real.

## Migração e recuperação

Use `npm.cmd run demo:setup` com a demonstração parada. A aplicação usa D1 e R2 emulados. O seed é repetível, cria cenários dedicados e acrescenta simulações aos dois presentes-base apenas se preservarem a versão inicial, o valor esperado, a publicação e a ausência de histórico individual. Configurações revogadas ou suspensas nunca são repostas. `gift_pix`, `gift_pix_proposals` e a auditoria anterior permanecem como histórico sem API pública nem edição global.

Antes de uma migração autorizada em outro ambiente, tire uma cópia consistente do D1 e registre a versão dos Workers. Para interromper pagamentos futuros, desative a habilitação Pix e preserve as novas tabelas e o histórico. Uma reversão binária para uma versão que ainda consulta Pix global restauraria o fallback proibido. Use uma versão que mantenha o Pix indisponível ou preserve o comportamento do Worker deste handoff. Restaurar um snapshot exige avaliar e reconciliar gravações posteriores antes de substituir a base. Uma falha de migração deve ser investigada com o ambiente parado, mantendo a cópia e o histórico de migrations.

O material autorizado permanece no D1 com acesso ao ambiente restrito. Mantenha corpos de requisição, chaves, códigos e URLs fora de logs, auditoria, traces, commits e e-mails. O expurgo por evento segue a política existente.

## Homologação

- **CA-080**. Dois presentes e dois QR de simulação distintos, valor fixo, suspensão isolada e ausência de fallback.
- **CA-081**. Parser, QR divergente, URLs inválidas e bloqueio de artefatos sem verificação.
- **CA-082**. Sessões recentes, rejeição de autoaprovação, aprovação em dupla, concorrência, revogação e auditoria minimizada.
- **CA-083**. Roteiro e [checklist de homologação local](homologacao-checklist.md). O aceite dos noivos, a validação bancária, Access/Google com MFA real e a configuração de produção aguardam autorização. DEC-010 continua pendente.
