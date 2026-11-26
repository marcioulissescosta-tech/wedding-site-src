# HANDOFF-016 — Substituição de rótulo “Declarações de contribuições” por “Recado para os Noivos”

**Status:** pronto para execução pelo Codex, após aprovação da primeira homologação.
**SRC:** `marcioulissescosta-tech/wedding-site-src`, branch exclusiva `feature-recado-noivos-label`.
**SDD oficial:** `marcioulissescosta-tech/wedding-site-sdd`, `main`, PR #6 `116ac68aecbcc4cc63f36c711954418afeb39036`. Ler SPEC-003, SPEC-004, CA-087, DEC-015, DEC-023.
**Limite:** mudança exclusivamente textual, somente desenvolvimento local, sem PR, merge, deploy ou Cloudflare remota.

## Decisão aprovada

Trocar em **todas as interfaces de site e painel administrativo** qualquer ocorrência visível da expressão **“Declarações de contribuições”** pelo rótulo exato **“Recado para os Noivos”**. A aplicação pode conter variantes gramaticais/singular (ex.: `Declarações de contribuição`, `Registro de contribuições`): identificar cada ocorrência e apresentar uma tabela de mudanças propostas; ajustar variantes **somente se representarem a mesma seção funcional**, sem renomear mensagens de validação que tenham significado operacional diferente. Não traduzir `Comprados` ou `Confirmados` nem alterar a semântica dos indicadores.

## Contexto para procurar

- `admin/src/GiftsAdmin.tsx`: seção de relatório atualmente intitulada **“Declarações de contribuição”** (singular).
- `src/gifts/GiftsPanel.tsx`: existem mensagens **“registro de contribuições”** que significam operação de registrar presente; avaliar o uso e trocar apenas se se referir ao **mesmo espaço de UI aprovado**, sem ocultar erros reais.
- `admin/src/MessagesAdmin.tsx`, componentes de mural, site, FAQ, CMS e acessibilidade (`aria-label`, `title`, tooltips), documentações de interface e fixtures de demo. Pesquisar todas as ocorrências na árvore de frontend; não fazer substituição global em SQL.
- O modelo técnico `gift_contributions`, `GiftContribution`, IDs, contrato `GET /api/admin/gifts/contributions`, estados `DECLARED`, `declarationCount`, logs e auditoria devem permanecer invariáveis.

## Regras de implementação

1. Aplicar o nome aprovado em menus/títulos/rótulos de seção e texto de apresentação **somente onde a nomenclatura anterior designa a área de recados**. Onde a UI refere-se tecnicamente a registro de presente e não a recado escrito, preservar clareza contextual ou adaptar frase sem confundir contribuição simbólica com mensagem.
2. Preservar todos os fluxos existentes: seleção de presente, remetente nominal ou livre dentro de convite válido, declaração, mensagem opcional/manual ou IA, consentimento privado por padrão, moderação, histórico, eventual exibição pública restrita a convite conforme HANDOFF-015, Pix por presente, aprovação dupla e contador Comprados.
3. Não criar migração D1, não alterar Worker/API, não renomear CSS classes com efeito funcional, IDs, atributos de dados usados por testes, chaves de armazenamento, banco, eventos auditados ou endpoints. Se um teste depende de texto visível, atualizar a asserção para a nova label, sem eliminar o cenário.
4. A nomenclatura aprovada é **“Recado para os Noivos”**, caixa inicial preservada no texto exibido; evitar sinônimos que gerem inconsistência.
5. Mapear e atualizar microtextos pertinentes do site, painel, accessibility labels e documentação de homologação; os textos de conteúdo editorial dos noivos continuam inalterados, salvo o rótulo exigido.

## Testes

- Buscar textualmente as expressões antigas em componentes e traduções visíveis. Conferir que as ocorrências técnicas no código (variáveis, schemas, testes de domínio) continuam legítimas.
- Browser tests da seção **Recado para os Noivos** no admin e no site: identificação, edição e publicação de mensagem, consentimento, moderação, erro e fallback IA, relatório de declarações e contador Comprados.
- Regressão completa com test público/admin, builds, lint, typecheck, smoke e `git diff --check`. Testar navegadores móveis e desktop quando disponíveis.
- Registrar quantidade de textos trocados, onde aparecem, testes reais executados e qualquer decisão de escopo em expressões semanticamente diferentes.

**Dependência:** atualizar a branch a partir da `main` revisada após integrar HANDOFF-014/015, caso haja alterações nos mesmos componentes. **Entrega exclusivamente em `feature-recado-noivos-label`**, sem PR, merge ou deploy.