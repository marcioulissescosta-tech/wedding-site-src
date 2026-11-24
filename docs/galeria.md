# Galeria de fotos e álbuns

O HANDOFF-007 segue a SPEC-001 e a SPEC-004 do SDD `82525faa53451912e3e64caeb6dbb3a21e9e9f3d`. Abrange RF-004, RF-012 (galeria), RF-020 e RF-021, DEC-006, DEC-008 e DEC-018, e CA-043 a CA-054.

## Desenvolvimento local

```powershell
npm.cmd ci
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run dev:messages
```

Abra `/galeria`. O modo `dev:messages` disponibiliza também o simulador das sugestões de votos. Em outro terminal, rode `npm.cmd run dev:admin` e abra **Galeria** no painel. Os dois Workers usam o mesmo estado D1 e o bucket emulado `wedding-gallery-local-only` via binding `GALLERY_MEDIA`. O seed gera pixels sintéticos e álbuns de exemplo. Com os servidores parados, `npm.cmd run db:reset` apaga os arquivos rastreados de eventos fictícios nos dois buckets antes de remover eventos e metadados.

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
npm.cmd run build:admin
$env:TEST_EDGE = '1' # Opcional, com o Edge instalado
npm.cmd run test
npm.cmd run test:admin
git diff --check
```

Execute as suítes em sequência. Elas criam D1/R2 locais descartáveis e usam a mesma porta de testes.

## Visibilidade

| Álbum / foto | PRIVATE | INVITED | PUBLIC |
|---|---|---|---|
| PRIVATE | PRIVATE | PRIVATE | PRIVATE |
| INVITED | PRIVATE | INVITED | INVITED |
| PUBLIC | PRIVATE | INVITED | PUBLIC |

Cada novo álbum ou foto começa privado e despublicado. A entrega pública exige ambos publicados, com objeto ativo e evento dentro da janela de operação. Um álbum entra na lista somente quando há uma foto acessível a quem consulta. A galeria restrita usa a sessão RSVP existente, revalidando convite, token, expiração, revogação, rotação e evento em cada leitura. O prazo de escrita do RSVP não limita leituras da galeria. Qualquer grupo elegível do mesmo evento vê o mesmo conteúdo convidado.

## Contratos e apresentação

| Rota | Uso |
|---|---|
| `GET /api/gallery/albums` e `GET /api/gallery/albums/:id` | Lista de álbuns, detalhe e fotos públicas, com paginação por `limit` e `offset`. |
| `GET /api/gallery/media/:mediaId` | Entrega anônima de PNG público e autorizado. O identificador muda na substituição. |
| `GET /api/invitations/gallery/…` | Mesmos contratos com cookie `HttpOnly` e cabeçalho de contexto da aba. Sem sessão válida, consulta só o conjunto público. |
| `/api/admin/gallery/albums`, `/albums/:id/items` e `/items/:id` | Criação, consulta e edição, com rotas de visibilidade, publicação e reordenação. Escritas usam origem validada e versão otimista. |
| `PUT/DELETE /api/admin/gallery/items/:id/image` e `GET /api/admin/gallery/media/:mediaId` | Upload, retirada e prévia autenticada. O upload recebe PNG binário e versão em `If-Match`. |
| `/api/admin/gallery/settings/:eventId`, `GET /api/admin/gallery/audit` e `POST /api/admin/gallery/media/cleanup` | Preferências por evento, auditoria paginada e nova tentativa de limpeza. |

Os presets provisórios são grade, mosaico e carrossel com controles manuais. A configuração e os metadados são lidos do D1. A página usa carregamento por proximidade da área visível e URLs de objeto descartáveis na memória do navegador. A ampliação pede novamente a imagem ao Worker. As rotas usam `no-store` e o Worker revalida permissões em consultas subsequentes. A página reconsulta ao voltar à aba e periodicamente enquanto está visível. Cópias feitas por um visitante antes da retirada ficam fora do controle do site.

## Mídia e retenção

O painel lê PNG, JPEG e WebP de até 15 MiB, aplica a orientação reconhecida pelo navegador e reduz o maior lado a 1.600 px. O Worker aceita um PNG normalizado de até 4 MiB, com proporção máxima de 8:1. O validador compartilhado confere assinatura, CRC, formato, dimensões e tamanho descomprimido, e retém apenas os chunks necessários. Há uma versão por foto nesta entrega. Uma política de miniaturas ou formatos alternativos depende da avaliação visual e de desempenho.

O D1 registra a mídia como `STAGED` antes do envio ao R2. A associação com a foto só ocorre após o upload e com a versão esperada, adquirindo estado `ACTIVE`. Substituir ou remover despublica a foto. Ocultar interrompe a entrega e mantém o arquivo privado para eventual republicação. Arquivar desassocia o arquivo, e arquivar um álbum retira todos os seus itens. Uma limpeza repetível retira objetos aposentados e uploads abandonados há pelo menos uma hora. A auditoria registra ação, identificador, ator pseudonimizado, instante e resultado.

Em uma futura publicação autorizada, aplique a migration `0005_gallery.sql` antes dos Workers. Em rollback, volte aos Workers anteriores e preserve as tabelas e a auditoria. No expurgo, retire os objetos R2 usando as chaves rastreadas antes de apagar metadados e eventos. Inclua backups, exports e logs no procedimento da DEC-011.

Antes de ativar produção, validar Access com Google/MFA e hostnames, bucket privado com acesso direto desabilitado, controles de borda e cache, consentimento de imagem, fotos de menores, layout em aparelhos físicos e procedimento de retenção. Domínio, provisionamento, migração remota e deploy exigem autorização.
