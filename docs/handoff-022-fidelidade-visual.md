# HANDOFF-022 · Comparação com o protótipo UX-002D v0.2

Referência visual: `Prototipo-Publico-UX-002D-v02.html`, com CSS e JavaScript embutidos e a pasta `assets` do pacote aprovado. A tela `#convite` passa da entrada para a papelaria após **Simular acesso ao convite**. `#rsvp` apresenta as respostas desse convite. O protótipo permite alternar entre prazo aberto, finalizado e encerrado pela barra de simulação de Meu Convite. O HTML administrativo da capa pertence a outro fluxo.

Referência funcional: HANDOFF-022, SPEC-002 e adendo UX-002D do SDD `main` em `e4235e4cb3d2d429471bd0f463f63f506ef3dfa3`. O código anterior usado para a comparação foi `1f0be7e`.

## Inventário e correções

| Elemento | Protótipo | React anterior | Correção aplicada |
| --- | --- | --- | --- |
| Cabeçalho | Barra fixa de 73 px, marca Georgia itálica de 30 px, atalho verde independente, navegação recolhida até 760 px | Barra comum estática e atalho dentro do menu | Reproduz o cabeçalho em `/convite` e `/rsvp`, usando os mesmos links reais e o menu operável por teclado. |
| Título e identificação | Identificação acima do título em 11 px e espaçamento de letras de `.25em`, título Georgia `clamp(42px,6vw,76px)`, margem de 14 px, subtítulo em 17 px | Identificação ausente e margem superior do título removida | Restaura ordem, fontes e valores. Mês e ano aparecem somente quando os dados autorizados do CMS permitem. |
| Contêiner e resumo | 1130 px, padding computado de `54px 0 90px` no desktop, `0 18px` até 980 px e `32px 0 55px` até 760 px. Resumo em uma faixa flexível, nome de 31 px | Padding herdado do site, dois indicadores de capacidade antes dos filtros | Reproduz os valores computados, incluindo a cascata original em 768 px. Detalha a capacidade ao abrir as vagas. |
| Filtros | Pílulas com padding `9px 15px`, gap de 7 px e margem vertical de 18 px | Padding e margens diferentes | Aplica os valores originais e mantém seleção acessível e contagens atualizadas. |
| Participantes | Lista contínua, colunas `minmax(0,1.6fr) 1fr auto`, gap de 15 px, padding de 18 px, borda de 1 px, raio de 7 px e pilha com gap de 8 px até 760 px | Dois painéis titulados, linhas em duas colunas e status só no seletor | Usa uma lista, com nome e tipo, selo da resposta e ações na terceira coluna. |
| Ações e rodapé | Retorno acima do título, faixa de ações após os cards com gap de 10 px e margem de 19 px, rodapé claro centralizado | Retorno apenas em cima, cadastro sempre exposto, rodapé escuro | Restaura a faixa inferior, abertura das vagas e ação primária de revisão. Rodapé claro mantém a contagem autorizada. |
| Papelaria | Cartão de até 760 px, borda em arco com raio de 260 px, nomes em Georgia itálica, data e local em blocos separados | Papelaria semelhante com margens e pesos divergentes | Reaplica a grade, a largura do cartão e a tipografia da referência. |

Paleta extraída do CSS de referência: fundo `#fafaf6`, texto `#31342f`, ação primária `#33423c`, bordas `#e5e4dc`, bordas dos botões `#8e9987`, rodapé `#f2f1ec`. O texto corrido usa `15px/1.6 system-ui`; títulos, marca e papelaria usam Georgia. As exceções de cor abaixo preservam legibilidade.

## Exceções normativas e diferenças visíveis

| Referência | Implementação e motivo |
| --- | --- |
| Dois botões por nominal e confirmação simulada | Três opções de rádio estilizadas como botões na mesma área. A escolha salva imediatamente, permite voltar a Pendente e mantém navegação por setas, foco e toque. O terceiro controle altera a largura da coluna de ações. RF-025, DEC-021, SPEC-002 e CA-072. |
| Acompanhante com botões de confirmar, recusar e editar | O card do acompanhante cadastrado oferece remoção quando autorizada. O cadastro em vagas progressivas fica sob **Adicionar acompanhante** e confirma automaticamente; corrigir o nome exige remover e cadastrar novamente. RF-025, DEC-021, CA-073/074. |
| **Finalizar confirmação** | A ação primária **Revisar respostas** leva às pendências nominais, ou a todos quando já respondidos. Ela só muda o filtro e o foco. Conserva a largura de 181 px do botão de referência medida no Chromium para manter a quebra de linha em 320 px. O estado finalizado continua derivado dos dados persistidos e vagas opcionais livres não interferem. HANDOFF-022 e UX-CA-005–007. |
| Simulação, data fixa, CTA e rodapé | Produção usa os CTAs definidos no HANDOFF-022, sessão real e conteúdo publicado, respeitando DEC-010. A barra de simulação e textos de mock pertencem só ao protótipo. O produto oferece saída de sessão e mantém o contador autorizado do HANDOFF-018. UX-CA-003/012 e RF-032. |
| Recortes florais e alguns textos auxiliares mais claros | Usam-se as duas aquarelas originais já versionadas no PR, mantendo a posição dos cantos. O pacote identifica os recortes como material de referência de terceiros. Textos auxiliares mais escuros e controles com alvos de toque mínimos preservam a legibilidade e operação do RNF-004/011. |
| Espaço de 10 px entre os links de navegação até 980 px | De 761 a 800 px, o espaço é de 8 px. O ajuste corrige o overflow horizontal que o teste encontrou no WebKit em 768 px, sem deslocar o breakpoint móvel. RNF-011 e CA-062. |

## Evidências e reprodução

Cada par usa Chromium e a mesma fixture de RSVP aberto em D1 local: três nominais (um pendente, um confirmado e um recusado), um acompanhante confirmado, uma vaga adicional restante e a mesma data, hora, local e grupo fictícios nos dois lados. O script abre o HTML original em loopback. Só substitui os valores fictícios no protótipo, mantendo seus templates, CSS e controles. As capturas mostram o protótipo à esquerda e o React à direita, com os dois PNGs individuais disponíveis. Os estados de prazo encerrado, revisão, retorno e salvamento são cobertos pela suíte Playwright.

```powershell
node scripts/demo/compare-ux-022.ts 'C:/caminho/Prototipo-UX-002-publico-v02' depois
```

Veja os PNGs em `.wrangler/handoff-022-fidelidade/depois/` para 320 × 780, 390 × 844, 768 × 1024 e 1440 × 900. A etapa `antes` foi executada sobre a implementação anterior à correção. O script gera as capturas em um cenário descartável e verifica overflow horizontal na aplicação. A aprovação visual cabe aos noivos.
