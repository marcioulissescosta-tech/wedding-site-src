# HANDOFF-023 · Galeria e Enviar fotos

Base SRC `6d3ba3dfdb283d2bf8d9a4b0f9d6d2feccfb3e26`, com o PR #21 integrado. O responsável autorizou essa base enquanto o PR #23 segue em revisão. SDD `main` em `0fa01bb3920db4b37fea4c24fdfb82cc93d9bab6`. Escopo UX-CA-008/009/012, RF-035/036, CA-099–105, DEC-031–034, RNF-004/011.

A referência é `Prototipo-UX-002-publico-v02/Prototipo-Publico-UX-002D-v02.html`, SHA-256 `7a95bb3ef2a3f6d8989fece5127b52fb4ca4b0095577611bce2100f670bba05b`. CSS e JavaScript estão embutidos. `#galeria` usa o álbum ativo e seu mosaico. Seus botões `data-photo` não têm tratamento no JavaScript original. `#enviar-fotos` inclui o estado inicial, seleção identificada pelo nome do arquivo e resultado simulado. Os JPG do pacote servem de referência. A comparação usa os mesmos PNG sintéticos da fixture nos dois lados.

## Inventário e correção

| Elemento | HTML de referência | React anterior | Correção |
| --- | --- | --- | --- |
| Moldura da jornada | Fundo `#fafaf6`, Georgia no título `clamp(42px,6vw,76px)`, cabeçalho centralizado, largura máxima de `1130px` | Título e contêiner internos genéricos | Cabeçalho, margens, paleta e posição do atalho de convite aplicados somente às duas rotas. |
| Navegação de álbuns | Pílulas acima, setas e marcador abaixo, gesto horizontal | Cartões de seleção separados do álbum e ação de retorno | Álbum inicial automático, pílulas, setas, numeração e gesto que distingue deslocamento vertical. |
| Capa e página | Capa `#dedccf`, raio de `12px`, padding `20px`, folha com sombra e moldura interna, mínimo `680px` | Foto e metadados em painel comum | Reproduz capa, folha, molduras, gradientes de sombra e título itálico. No celular, capa de `8px` e folha de `32px 18px`. |
| Mosaico | Seis colunas, linhas de `105px`, gap de `11px`, molduras de `6px` e módulos de tamanhos distintos. No celular, duas colunas, linhas de `110px`, gap de `4px` e moldura de `3px` | Grade e legendas ocupavam o fluxo principal | Mosaico do HTML, carregamento inicial de seis itens e extensão abaixo. Foto inteira e metadados no diálogo. |
| Diálogo | CSS do diálogo genérico com camada escura, painel branco de até `570px`, padding `26px`, × no topo e ação de fechar. O HTML não abre uma ampliação de foto | Enquadramento e hierarquia distintos | Mantém o `dialog` nativo, com os valores do diálogo genérico, texto alternativo, legenda, Escape e devolução de foco. Captura React isolada e aceite visual bloqueado nesse estado. |
| Envio | Página própria, duas colunas com gap de `22px`, cartões brancos de raio `8px` e padding `26px`; empilhados até `760px`, padding `18px` | Formulário no topo da Galeria | `/enviar-fotos` tem seleção e instruções lado a lado ou em pilha. A Galeria tem somente o link da jornada. |

## Diferenças residuais e exceções

| Referência | Diferença e justificativa |
| --- | --- |
| Controle «Ver mais» que repete imagens indefinidamente | O produto exibe exclusivamente itens publicados retornados pelo Worker. O botão fica desabilitado no fim. Prévia e comparação usam PNG sintético, evitando os recortes de terceiros. DEC-031–034 e UX-CA-008/012. |
| Sempre em mosaico no protótipo | Mosaico é a configuração inicial. Álbuns mantêm a grade ou o carrossel quando configurados no painel. O modo escolhido preserva a moldura do livro. DEC-018. |
| Envio simulado e comprovante fictício em linha | Envio, validação, desafios, resultados parciais, progresso e comprovantes individuais são reais no emulador. O botão fica indisponível sem consentimento ou arquivos elegíveis. A captura substitui o valor visual do comprovante por texto inválido. RF-035/036, CA-099–105. |
| Consentimento e cartão informativo de simulação | O formulário conserva o texto de consentimento existente. Instruções mantêm o formato do protótipo e descrevem o envio para moderação e o comprovante. DEC-031–034. |
| Cabeçalho com mês ilustrativo e rodapé de prototipação | Marca real e aviso local. Rodapé mantém a contagem autorizada; nenhum mês definitivo é presumido. Navegação ganha folga de 2 px entre links de 761 a 800 px para evitar overflow. DEC-010, RF-032 e RNF-011. |
| Referência sem estados de convite negado, carregamento, erro do Worker ou resultado parcial | Estados operacionais da aplicação são verificados por testes de autorização e upload. O HTML não fornece correspondência visual para homologar esses estados. |

## Evidências e reprodução

As capturas usam Chromium com o mesmo viewport e os mesmos dados de cada lado. Prototipação à esquerda e React à direita. A fase `antes` foi capturada antes de editar os componentes. A fase `depois` verifica overflow e inclui os PNG individuais e as comparações dos estados presentes no HTML. Os ZIPs vinculados ao PR contêm apenas PNGs sintéticos, sem credenciais ou estado D1/R2.

- [Antes · 36 PNGs](evidence/handoff-023-antes.zip)
- [Depois · 52 PNGs](evidence/handoff-023-depois.zip)

```powershell
node scripts/demo/compare-ux-023.ts 'C:/caminho/Prototipo-UX-002-publico-v02' depois
```

| Tela | Estados | Situação |
| --- | --- | --- |
| `/galeria` | Álbum selecionado | PENDING-REVIEW |
| `/galeria` | Foto ampliada | **BLOCKED — REFERÊNCIA AUSENTE.** O botão `data-photo` não abre um modal no HTML. Há captura do React e teste funcional, sem par de referência para esse estado. |
| `/enviar-fotos` | Inicial, seleção com consentimento desmarcado, resultado | PENDING-REVIEW |

Os testes usam cenário descartável em loopback. Para a homologação manual, use `npm.cmd run demo:setup` e `npm.cmd run demo:start`. A partir do roteiro fictício, abra Galeria, amplie uma foto e siga **Enviar minhas fotos**. A aprovação visual é uma etapa dos noivos.
