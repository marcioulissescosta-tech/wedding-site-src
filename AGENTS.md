# AGENTS.md — Wedding Site (código-fonte)

## Missão
Implementar o site de casamento de Luzia e Marcio neste repositório (`wedding-site-src`) a partir da especificação aprovada, sem inventar requisitos de negócio. O MVP tem como marco 31/01/2027.

## Fonte de verdade e precedência
- Repositório de especificação: https://github.com/marcioulissescosta-tech/wedding-site-sdd
- **Branch oficial do SDD: `main`** (nunca consultar `config-inicial` do SDD como baseline sem instrução explícita).
- Ler, antes de implementar cada funcionalidade, os requisitos e critérios aplicáveis em:
  - `docs/01-requisitos.md` (RF-001 a RF-022; RNF-001 a RNF-011).
  - `docs/03-criterios-aceitacao.md` (CA-001 a CA-066).
  - `docs/04-decisoes-abertas.md` (decisões aprovadas; DEC-010 ainda pendente).
  - `docs/specs/SPEC-001-site-publico.md`, `SPEC-002-convites-rsvp.md`, `SPEC-003-presentes-pix.md` e `SPEC-004-painel-admin.md`.
  - `docs/02-modelo-dominio.md`, `docs/architecture/ambientes-e-topologia.md`, `docs/security/modelo-ameacas.md` e `docs/planning/definition-of-done.md`.
- Se os arquivos do SDD não estiverem acessíveis, **não presumir** suas regras: informar o bloqueio e solicitar acesso ou cópia versionada. Ao iniciar uma tarefa, registrar qual referência/commit do SDD foi consultado, quando disponível.
- Em divergências, priorizar decisões expressamente aprovadas e os requisitos consolidados v1.1; sinalizar conflito documental antes de codificar comportamento ambíguo. Não alterar o SDD silenciosamente.
- Dados definitivos do evento (DEC-010) ainda não estão aprovados: usar placeholders claramente identificados, nunca inventar data, horário, endereço ou chave Pix.

## Fluxo Git e escopo
- Trabalhar **somente em `config-inicial` ou em branches de funcionalidade derivadas da `main`**, conforme orientação do responsável. Nunca commitar diretamente em `main`.
- Entregar mudanças via pull request para `main`, depois de revisão, testes e aprovação. Não fazer merge nem forçar push sem autorização explícita.
- Este repositório contém o **código-fonte**; o SDD fica no repositório separado. Não copiar dados reais de convidados, credenciais ou arquivos privados para o código ou testes.
- A antiga `wedding-site-poc` serviu apenas para aprendizado; não tratá-la como implementação final nem importar automaticamente seu histórico.

## Arquitetura obrigatória
- Frontend: React + TypeScript + Vite, interface mobile-first; estilos/componentes consistentes, preferencialmente Tailwind conforme planejamento do projeto.
- Hospedagem e APIs: Cloudflare Workers com Static Assets; **Worker público e Worker administrativo separados**. O painel administrativo usa `admin.luziaemarcio.com.br`.
- Persistência: Cloudflare D1 para dados e metadados; Cloudflare R2 **privado** para imagens e álbuns.
- Autenticação administrativa: Cloudflare Access com Google/MFA, somente as duas identidades autorizadas; validar JWT Access e allowlist **no backend**, sem bypass por rotas alternativas.
- IA opcional para votos: Cloudflare Workers AI via binding no servidor e serviço adaptador desacoplado, com validação, Turnstile, rate limiting, controle de custo e fallback manual.
- **Somente produção como ambiente remoto** (DEC-009). Desenvolvimento e testes locais com emulação/fixtures sintéticas; **não criar staging/homologação remotos**. Não realizar deploy ou modificar recursos de produção sem aprovação explícita.
- Não vincular nem alterar o domínio `luziaemarcio.com.br` sem autorização.

## Regras de domínio que não podem ser simplificadas indevidamente
- RSVP híbrido por grupo/família: `REGISTERED` nominal não transferível; `ADDITIONAL` apenas dentro da cota, com edição/substituição antes do prazo; operações concorrentes validadas no backend.
- Após prazo RSVP, convite ainda ativo/token válido permite leitura, mas não escrita por convidados. Revogação/expiração do token bloqueia inclusive leitura.
- Galeria: álbum e foto privados e despublicados por padrão; níveis `PRIVATE`, `INVITED` (qualquer grupo com convite válido, sem ACL por família), `PUBLIC`; foto nunca amplia acesso do álbum. R2 privado e entrega autorizada no Worker.
- Presentes são simbólicos, não exclusivos e sem prova automática de pagamento Pix. Identificar remetente por participante do grupo com token válido ou por nome livre sem convite.
- Mensagens de votos privadas por padrão; publicação somente com consentimento explícito válido e moderação administrativa. IA nunca envia/publica sem revisão e confirmação humanas.
- Encerrar o site logo após o casamento; expurgar dados identificáveis sob controle do projeto em até três meses de calendário após a data efetiva do evento, observadas exceções legais pertinentes.

## Responsividade e qualidade
- Atender RNF-004 e RNF-011: site público, RSVP, presentes/Pix, galeria, mensagens e painel operáveis em celular e desktop, por toque, teclado e mouse, sem dependência exclusiva de hover ou overflow horizontal.
- Cobrir Safari iOS, Chrome Android e navegadores modernos de desktop; orientar a implementação pelos CA-062 a CA-066.
- Para cada tarefa: identificar IDs RF/RNF/CA relacionados; implementar testes de regra de negócio, autorização, entrada inválida e casos negativos relevantes.
- Antes de entregar, executar as verificações disponíveis de lint, typecheck, testes automatizados e build; informar precisamente o que executou, passou ou não pôde executar.
- Não registrar tokens de convite, chave Pix real, dados pessoais, informações bancárias, segredos ou credenciais em logs, commits ou fixtures.
- Usar migrações versionadas e preservar integridade dos dados; documentar riscos, limitações e rollback quando houver mudança de infraestrutura.

## Entrega do Codex
Toda proposta de implementação deve informar, de forma objetiva:
1. Objetivo, IDs dos requisitos e commit/referência do SDD consultado.
2. Arquivos criados/alterados e principais decisões técnicas.
3. Testes executados e resultado; critérios de aceitação cobertos.
4. Pendências e riscos, inclusive qualquer lacuna encontrada no SDD.
5. Se há necessidade de aprovação para deploy, migração, alteração de domínio ou uso de serviços com custo.

**Nunca declarar uma funcionalidade pronta apenas porque o código compila.** A conclusão depende dos critérios de aceitação, testes e revisão.
