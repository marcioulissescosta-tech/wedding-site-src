# HANDOFF-025B.6 — Contrato de Navegação e Resumo

Base SRC `99028fc00c7a0c8cdae9ba2b1c300fe2233f480b` (PR #44). SDD `main` em `880ddc537c3bbec2d0840740423fe6bfb96bceeb`. Referência B do 024A, `Prototipos-UX-002-administracao-v06/02-Convidados-e-Galeria-v03.html`, SHA-256 `d189ac024bca43c0a46c0316bf7403ec276b1b619fe8363100ee74f57faf6115`. Aplicam-se RF-010, RNF-004/011, CA-038–042/062/065–066/084 e UX-CA-010–012.

## Inventário na base integrada

| Elemento | HTML B | React integrado | Divergência | Risco | Correção ou exceção |
| --- | --- | --- | --- | --- | --- |
| Aparência desktop | Sidebar azul de 244 px, marca Georgia 25 px, seis itens verticais, ativo azul | Mesmas dimensões, ordem, tipografia e ícones na comparação inicial | Sair é uma sétima ação | Excluir o encerramento de sessão | Preservar a moldura e o destino real de Sair, exceção funcional à maquete. |
| Trilha, título e área útil | Barra branca, trilha de 13 px, título Georgia 35 px, 30 px até 850 px, área até 1330 px | Mesmas coordenadas em Convidados/Galeria. Trilha e título reais. Selo e linha contextual da sessão diferem da maquete | B fornece rótulos completos só para Convidados/Galeria | Perda de identificação da rota ou mudança nos módulos | Comparar moldura nas seis rotas. Preservar textos operacionais e dimensões. |
| Aparência mobile | Faixa horizontal até 850 px, marca em linha própria até 540 px | Mesmos pontos de quebra | Em 390 px, a borda corta um rótulo e não sinaliza consistentemente que a faixa continua | Galeria e Sair passam despercebidos em dispositivos com barra de rolagem flutuante | Dar pista visual nas bordas quando houver conteúdo fora da vista. Manter largura útil e alvos de 44 px. |
| Acessibilidade da faixa | Estado ativo e foco nos botões de maquete | Links reais, foco visível e `aria-current` | Acesso direto a Galeria começa com o item ativo fora da faixa | Usuário perde orientação e precisa descobrir a rolagem | Revelar item ativo no acesso direto e nas mudanças de rota. Garantir visibilidade do item focalizado sem deslocar a página. |
| Histórico e rascunho | Simulação sem URL, Access ou edição persistente | Rotas reais, título/foco, subabas e descarte confirmado | Cancelar saída por histórico restaurava somente o caminho e perdia a consulta da subaba | URL incoerente com a edição ainda montada | Restaurar a URL completa da edição ao cancelar. Preservar o comportamento das subabas e links modificados. |
| Sair e histórico do navegador | Ação e sessão ausentes | `/cdn-cgi/access/logout`, documento limpo em `pagehide` e recarregado no retorno do cache de navegação | Fluxo de segurança real sem equivalente | Restauro de conteúdo privado após a saída | Preservar as proteções e verificar teclado, toque, retorno com sessão removida e cabeçalhos no Worker local. |
| Conteúdo do Resumo | Área ainda não prototipada | Cinco indicadores e subcontagens obtidos de GET `/api/admin/summary` | Sem equivalente, inclusive carregamento, vazio e falha | Mudar semântica dos indicadores por inferência | Capturar somente o React e validar os dados. **BLOCKED — REFERÊNCIA AUSENTE** para aceite visual do conteúdo. |

## Contrato de operação

- O menu mantém Resumo, Conteúdo do site, Convidados, Presentes, Mural, Galeria e Sair. A rota determina o item atual, a trilha e o título do documento. Cada módulo continua lendo suas próprias APIs. Subabas existentes mantêm suas URLs e histórico. Em navegação interna entre módulos, o título recebe foco. O primeiro atalho de teclado leva ao painel.
- Modificadores de clique preservam o comportamento padrão do navegador. A navegação na mesma aba consulta a proteção de alterações locais e só descarta a edição após confirmação. Em `pagehide`, a moldura é ocultada no DOM antes de o React desmontá-la. No retorno por cache de navegação, a página é requisitada novamente e o Worker volta a validar o Access.
- Sair é um link com GET para o destino Cloudflare Access no mesmo domínio. Na demonstração e nos testes, o destino é exercitado somente em loopback. A conclusão real da sessão no provedor fica para a homologação autorizada.
- O Resumo agrega os eventos retidos acessíveis ao administrador. Não possui seletor de evento. Convidados são nominais, Acompanhantes são vagas, A confirmar contém pendências nominais e vagas restantes, e Confirmados separa nominais de adicionais. Mantém zeros no vazio e o estado de falha sem números retidos. A política de retenção continua aplicada no backend.

## Aceite

Quatro resoluções com protótipo original e React, sem usar o interior de um módulo como referência para outro. Os pares da moldura ficam **PENDING-REVIEW**. Para quatro rotas conceituais, a comparação demonstra marca, item ativo e dimensões comuns. O título e a trilha específicos dessas rotas têm evidência funcional. Sair, confirmação de descarte, retorno desautorizado e conteúdo do Resumo são estados **BLOCKED — REFERÊNCIA AUSENTE** para homologação visual.

No teste inicial do retorno após logout, o observador de `pagehide` ainda encontrou a moldura em WebKit. Os ouvintes do ciclo de vida são registrados antes da pintura e permanecem ativos durante a navegação interna. A ocultação síncrona independe do momento em que React conclui a desmontagem. O teste aguarda os indicadores, exercita o destino real em loopback e remove a credencial fictícia antes de confirmar o 403 do Worker com `private, no-store`.
