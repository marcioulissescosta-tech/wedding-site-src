# Reconciliação HANDOFF-022 e HANDOFF-023

**Base:** PR #23 `34c61664fa5300a7f6dce839584a7d763fdd533c` e PR #24 `46136e371dfa7657d9eeb6bf465ff4cc22ad21fe`. Esta é uma branch de integração sem merge na main.

- A jornada de convite, papelaria e RSVP triestado permanece a do PR #23.
- Foram incorporados sem reescrita os componentes exclusivos de Galeria/Enviar fotos e suas evidências, controles de upload, autorização e moderação do PR #24.
- Conciliados roteamento público/privado, CSP, navegação, cabeçalho/rodapé, demo e Playwright. Os estilos `data-invitation-journey` e `data-photo-journey` são independentes.
- **Validação pendente:** esta composição via API GitHub não executa testes locais. Exigir typecheck, lint, build, build:admin, test, test:admin e demo:smoke na branch reconciliada, com screenshots das quatro rotas nas larguras 320/390/768/1440, antes do merge.
- Estado de foto ampliada continua sem referência HTML aprovada para comparação e deve ter aceite específico. Não realizar deploy.
