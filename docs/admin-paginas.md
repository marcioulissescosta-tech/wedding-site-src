# Páginas do painel administrativo

O HANDOFF-014 implementa RF-010 e CA-084 da SPEC-004 no commit 116ac68aecbcc4cc63f36c711954418afeb39036 do SDD. A navegação mantém a política DEC-007 de acesso e a experiência de convites da DEC-022.

| Menu | URL no host administrativo | Área |
|---|---|---|
| Resumo | /resumo | Indicadores RSVP |
| Conteúdo do site | /conteudo | CMS e publicação |
| Convidados | /convidados | Grupos, emissão de convites, participantes, RSVP, prazo, CSV e auditoria sob demanda |
| Presentes | /presentes | Catálogo, imagens, Pix individual, Recado para os Noivos e auditoria de presentes |
| Mural | /mural | Mensagens, moderação, consentimento e configuração de layout por evento |
| Galeria | /galeria | Álbuns, fotografias e publicação |
| Sair | /cdn-cgi/access/logout | Encerramento pelo Cloudflare Access |

O Worker valida o JWT e a identidade antes de redirecionar a raiz para /resumo, entregar uma página ou executar uma API. As rotas listadas servem o shell autenticado, com cache privado e no-store. O site público mantém o próprio Worker e a própria autorização nas rotas homônimas.

O menu usa links reais, marca a página ativa e move o foco para o título em transições internas. Cada página monta apenas os seus controles e consultas. Filtros e paginação continuam durante as ações da página. Ao trocar de página, modais e rascunhos transitórios daquela página são descartados. Os dados salvos continuam no D1. A emissão de convite mostra link e código apenas no modal, sem gravá-los no histórico ou armazenamento do navegador. Ao deixar o documento, a interface é desmontada. O navegador revalida o acesso se restaurar o documento do cache de navegação.

A demo usa os mesmos caminhos no endereço loopback do Worker administrativo e abre as duas janelas sintéticas em /resumo. O smoke usa estado separado e verifica navegação, histórico e fluxos administrativos. O teste local confirma o destino do link Sair. A invalidação de uma sessão real e as políticas do IdP dependem do Cloudflare Access real e ficam para validação autorizada.
