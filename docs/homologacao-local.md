# Homologação local integrada

Este roteiro permite a Luzia e Marcio experimentar o MVP com dados fictícios. A referência é o SDD `main` em `7477e9664e8341da4d144f8cb25110122cc9a55b`. A aprovação dos textos, da identidade visual e da DEC-010 continua com os noivos.

## Abrir a demonstração no Windows

1. Abra o PowerShell na pasta `wedding-site-src`. Use Node 24.13.1 ou superior na linha 24 e npm 11 ou superior.
2. Execute os comandos abaixo. O primeiro prepara ou verifica o cenário. O segundo mantém os serviços em execução no terminal.

```powershell
npm.cmd run demo:setup
npm.cmd run demo:start
```

Se o Chromium estiver ausente, instale-o uma vez com `npx.cmd playwright install chromium`. No macOS/Linux, use `npm` e `npx` nos mesmos comandos. A instalação de ferramentas pode baixar pacotes e o navegador. A demonstração em execução usa apenas recursos locais.

3. Aguarde **Pronto para homologação local**. O terminal mostra as URLs reais de **Roteiro**, **Site** e **Painel**, sempre em `http://127.0.0.1`. As portas podem mudar entre reinícios. Use o roteiro para abrir os convites.
4. Use as janelas **Operador A** e **Operador B** abertas pelo comando. Elas mantêm perfis separados e usam JWTs assinados por uma chave local. Uma janela comum aberta diretamente no painel recebe 403. Google, MFA e políticas do Access real ainda precisam de validação.

## Navegar como visitante e convidado

1. Sem convite, visite Início e Privacidade. Abra Nossa história, O evento, Presentes e Galeria e confira o encaminhamento para **Meu Convite**. Copie o código do grupo Aurora e digite-o com ou sem hífen. Confira o retorno à página solicitada. Com a sessão válida, consulte hospedagem, transporte e FAQ dentro de **O evento**. Confira também o redirecionamento de `/hospedagem`. Data, horário e local são fictícios. O mapa abre uma página local de simulação. Em uma janela estreita, confira o menu e abra o FAQ por toque ou teclado. [Roteiro da Home e de Evento](home-evento.md).
2. Em Galeria, com convite válido, abra o álbum marcado como PUBLIC legado e amplie uma imagem. Confira também o álbum INVITED. As ilustrações são formas geométricas geradas localmente. Use **Grupo fictício Aurora** e **Grupo fictício Ipê** para conferir o acesso de dois grupos do mesmo evento. Em um perfil anônimo, confirme que os álbuns ficam indisponíveis. O álbum privado e o despublicado ficam disponíveis no painel.
3. A partir de **Início**, abra **Meu Convite** com o grupo Aurora. Confira o nome do grupo dentro da papelaria e os dados fictícios publicados. Selecione **Confirme sua presença** para abrir `/rsvp`. Escolha Pendente, Confirmado ou Recusado para cada convidado nominal. A resposta é salva automaticamente. Quando todos tiverem respondido, selecione **Voltar ao Meu Convite** e confira o agradecimento e a ação **Consultar ou alterar confirmação**, mesmo com vagas adicionais livres. Reabra o convite em outra aba pelo link e, em janela anônima, abra `/rsvp` e entre pelo código para voltar direto ao RSVP.
4. Em `/rsvp`, cadastre um acompanhante com nome completo e confira a confirmação imediata. No grupo **com duas vagas livres**, preencha as duas posições, remova a primeira e confira a compactação após recarregar. Compare com os grupos **sem vagas**, **com capacidade total atingida**, **com acompanhantes legados** e **com dois acompanhantes confirmados**. No grupo **após o prazo**, selecione **Consultar confirmação** e confira o aviso de somente leitura. O álbum convidado desse evento continua acessível. [Roteiro do RSVP](rsvp-lista-acompanhantes.md).
5. Abra os atalhos **revogado**, **expirado**, **evento encerrado** e **credenciais anteriores de convite rotacionado**. O convite deve informar indisponibilidade. Abra **outro evento** e confira que a papelaria muda para o novo grupo e omite os dados de cerimônia do grupo Aurora. Use Voltar e Avançar após trocar de grupo ou sair para verificar que dados de uma sessão anterior não reaparecem. O link emitido pelo painel vale só na máquina que hospeda a demo.
6. Com o convite Aurora validado, confira a contagem fictícia no rodapé de **Início**, **Meu Convite** e **Privacidade**. Para verificar a ausência de aprovação, despublique **Evento** no painel de conteúdo do cenário fictício e volte à aba do site. Confira a ocultação dos dados da cerimônia e do contador, e publique de novo a revisão desejada depois do teste. A demo persistente conserva a data fictícia do seed inicial. Se ela já passou, use `npm.cmd run demo:smoke -- --headed` para ver um cenário novo e isolado. [Contrato e regras do contador](contagem-regressiva.md).

Compare a papelaria com o protótipo público UX-002D v0.2. Em 320 px e no desktop, confira a moldura em arco, os florais azul e terracota, os nomes empilhados e a dedicatória dentro da peça. Na tela de RSVP, filtre por **Pendente**, mude uma resposta, depois selecione **Todos** para conferir o salvamento e a atualização das contagens. O cadastro progressivo continua disponível abaixo da lista.

Com o prazo aberto, grupos sem nominais usam **Confirme sua presença** para que a família possa abrir o RSVP. O estado concluído considera apenas respostas nominais persistidas. Um grupo com todos os nominais recusados já respondeu. Registros adicionais legados continuam disponíveis na tela de RSVP.

Para homologar Playlist e Dress-code, abra **Evento** com convite válido e confirme os dois blocos recolhidos. No painel **Conteúdo do site**, publique um dos rascunhos fictícios e confirme que apenas o bloco correspondente mostra itens ao abrir. Publique o outro, despublique o primeiro e volte ao site. Se a base persistente for anterior ao HANDOFF-019, crie os rascunhos pelo editor. [Roteiro e contratos](playlist-dress-code.md).

Para a galeria colaborativa, use apenas ilustrações fictícias. Com o convite Aurora, abra o livro em **Galeria**, troque de álbum por pílulas, setas ou gesto horizontal e amplie uma foto. Use **Enviar minhas fotos** para abrir a página de envio. Guarde o comprovante e confira a fila em **Administração → Galeria**. Revise a prévia privada, informe título e texto alternativo e aprove. Publique o álbum **Fotos Enviadas** com visibilidade **Convidados**. Em janela anônima, use o comprovante em **Privacidade** e confirme que a foto deixou de aparecer. [Roteiro e contratos](galeria-colaborativa.md) · [Comparação visual](handoff-023-fidelidade-visual.md).

## Presentes, Pix e mensagens

1. Abra **Café da manhã fictício** e **Passeio no jardim fictício**. Confira os valores de R$ 90,00 e R$ 115,00 e o aviso **SIMULAÇÃO — NÃO REALIZAR PAGAMENTO**. Experimente copiar o texto de cada simulação. Os QR contêm texto fictício com valores distintos. Em **Presente fictício sem Pix individual**, confira a mensagem de indisponibilidade, mesmo com o histórico de Pix global daquele evento.
2. Abra **Recado para os Noivos** no detalhe do presente e registre a declaração com um participante do grupo. Depois selecione **Informar meu nome** dentro da mesma sessão, ou abra outro convite do mesmo evento em outra aba. O mesmo presente continua disponível, e a declaração fica separada do fluxo bancário.
3. Escreva votos com o consentimento desmarcado. Em outra declaração, peça uma sugestão de IA, edite ou descarte o texto, marque consentimento e envie. A sugestão é determinística. Para ver o fallback, solicite quatro sugestões no mesmo contexto de navegador no mesmo dia UTC. A quarta excede a cota local e a escrita manual continua disponível.
4. Guarde o comprovante de uma mensagem autorizada fora do repositório e passe para o painel **Mural**. Compare os filtros de privadas e de revisão e aprove o texto. No site com convite válido, abra **Mural** pelo menu geral. Confira que o recado e somente a inicial aparecem, enquanto o formulário continua no detalhe de **Presentes**. Curta em uma aba e desfaça em outra aba do mesmo convite. Confira a contagem ao abrir um segundo convite do mesmo evento. No painel, salve e pré-visualize Balões e Quotes para o evento fictício e publique cada layout. Confira o resultado sem reiniciar. Saia pelo botão em **Meu convite**, vá a **Privacidade** e abra **Retirar autorização de publicação**. Informe o comprovante e, após entrar novamente, confira que o texto saiu do mural.

## Administrar e revisar

No host administrativo, a raiz leva ao **Resumo**. As páginas **Resumo** (`/resumo`), **Conteúdo do site** (`/conteudo`), **Convidados** (`/convidados`), **Presentes** (`/presentes`), **Mural** (`/mural`) e **Galeria** (`/galeria`) aceitam acesso direto e recarregamento nas janelas dos operadores. Use o menu ou Voltar e Avançar. **Sair** aponta para o logout do Cloudflare Access. Na demo, feche a janela sintética ou use `npm.cmd run demo:open` para reabrir as janelas de teste. A sessão real do Access é validada em ambiente autorizado à parte.

1. No **Operador A**, expanda um grupo em **Convites e grupos**. Confira a lista de participantes e seus estados. Use **Editar** ou **Excluir** na linha. Para adicionar uma pessoa, abra **Editar grupo** ao final da expansão. Responda às pendências e confira o status **Finalizado**. Para emitir um convite, escolha data, hora e fuso e copie o link e o código. Use cada um em uma aba. Rotacione ou revogue o convite e confira a rejeição das credenciais anteriores. Ajuste um RSVP e exporte um CSV. Use só nomes fictícios. [Guia do painel de convites](admin-convites-ux.md).
2. Em **Conteúdo do site**, escolha `fixture-demo-main`. O início já tem uma versão pública e um rascunho diferente. Abra a prévia, confirme a publicação, recarregue o início e confira o texto. Despublique e confira o retorno ao placeholder. Experimente reordenar perguntas do FAQ. A data operacional do evento é somente leitura.
3. Em **Galeria**, escolha o mesmo evento. Veja o álbum privado, envie um arquivo sintético, ajuste legenda e texto alternativo, reordene e troque o layout. Compare no site após recarregar. Reduza uma foto para Privado e confirme a retirada do acesso dos convidados.
4. No **Catálogo de presentes**, expanda um presente publicado para ver o resumo, a imagem e o QR de simulação. **Comprados** conta as declarações registradas. Abra **Editar presente** e expanda **Configuração Pix do presente** no modal. Na janela **Operador A**, use o código de simulação mostrado no roteiro e a frase de confirmação do painel para propor. Na janela **Operador B**, recarregue, abra o modal do mesmo presente, confira valor e recebedor, redigite o código fictício e clique em **Aprovar e publicar Pix**. A proposta vence em 15 minutos. Na mesma página administrativa, consulte **Recado para os Noivos** e confira as declarações registradas. Depois, altere o preço desse presente e confira que seu Pix ficou suspenso. O outro presente continua com o próprio QR.
5. Compare os cenários do catálogo e painel. Há um presente com Pix suspenso, um sem configuração individual, um com proposta inicial, um em rascunho e um excluído. A proposta inicial vence 15 minutos após a criação da base. Proponha uma nova quando necessário. Teste descrição e imagem separadamente. Se o upload despublicar o presente, publique-o novamente para confirmar que o Pix de valor igual manteve a aprovação. [Pix individual por presente](pix-por-presente.md)
6. Clique em **Abrir auditoria**. Com o grupo fictício de Nova York aberto, filtre pelo grupo e avance para a segunda página do histórico. Feche e reabra a seção. Teste a retirada de foto, álbum, presente, conteúdo e mensagem e confira o resultado após recarregar.
7. Anote o que agradou e o que precisa mudar no [checklist de homologação](homologacao-checklist.md). Para cada ajuste, registre o comportamento esperado, o observado e a prioridade **BLOQUEANTE**, **IMPORTANTE** ou **MELHORIA**. Evite incluir CPF, e-mail pessoal, links de convite, comprovantes ou configurações reais.

## Comandos e recuperação

| Comando PowerShell | Resultado |
|---|---|
| `npm.cmd run demo:setup` | Verifica ferramentas, aplica migrations locais e inicializa fixtures se ainda não existirem. |
| `npm.cmd run demo:status` | Verifica os dois Workers, autenticação sintética e recusa anônima, migrations D1, os dois buckets R2 e disponibilidade do fake de IA. |
| `npm.cmd run demo:open` | Reabre as janelas em perfis novos. Guarde antes alterações de formulário e links emitidos na sessão atual. |
| `npm.cmd run demo:stop` | Encerra serviços e janelas. Se o processo já terminou, libera o controle abandonado e preserva D1/R2. Também é possível usar Ctrl+C no terminal original. |
| `npm.cmd run demo:restart` | Encerra a execução anterior e abre outra com o mesmo estado D1/R2. As sessões da aba são novas. |
| `npm.cmd run demo:reset -- --confirm` | Com a demo parada, substitui os registros dos eventos `fixture-demo-*` e seus objetos, rotaciona os atalhos fictícios e preserva dados fora desse prefixo. As cotas globais mantêm sua janela. |
| `npm.cmd run demo:smoke` | Exercita os fluxos integrados em Chromium com D1/R2 descartáveis. Use `-- --headed` para assistir. |
| `npm.cmd run demo:full-test` | Executa em sequência as suítes públicas e administrativas descartáveis. Defina `$env:TEST_EDGE = '1'` para incluir o Edge instalado. |

O estado manual fica em `.wrangler/demo/state`. Use somente os comandos da demo para alterar esse estado. `npm run db:reset` pertence ao ambiente de desenvolvimento, e o smoke usa outro diretório. Quando os prazos absolutos das fixtures vencerem, use o painel para ajustes de RSVP ou faça um reset explícito para recriar todos os cenários.

- Se aparecer **porta ocupada**, encerre o processo que está usando a porta ou tente novamente. O emissor local da identidade usa uma porta preservada com o estado para que as duas contas mantenham a mesma referência de auditoria entre reinícios.
- Se faltar migration, pare a demo e execute `demo:setup`. Em erro de acesso a arquivos no Windows, confira as permissões do diretório e feche processos que estejam usando o estado. Se o `npm ci` indicar arquivo bloqueado em `node_modules`, encerre também os servidores Vite desse repositório antes de tentar novamente. Evite pastas redirecionadas por atalhos.
- Se o terminal for encerrado abruptamente, execute `npm.cmd run demo:stop` antes de rodar `demo:setup` ou `demo:start`. O comando verifica o PID sem enviar sinal e libera o controle se o processo terminou. `npm.cmd run demo:recover -- --confirm` também permite liberar apenas o controle abandonado. Para um banco corrompido, mantenha uma cópia de `.wrangler/demo` com os serviços parados antes de tentar recriar um estado.

O diagnóstico comprova apenas a disponibilidade local. Mantenha a demo em loopback. Acesso por celular físico via LAN, domínio, implantação, serviços Cloudflare, Google/MFA e meios de pagamento reais exigem uma decisão e configuração separadas. As suítes usam navegadores de desktop e emulação Android/iOS. A homologação visual e funcional é uma etapa dos noivos.

## Reproduzir o HANDOFF-025C

Use o HEAD do PR indicado no [relatório integrado](handoff-025c-relatorio.md) e confira se a árvore está limpa. Os comparadores criam suas próprias fixtures D1/R2, e o smoke usa estado temporário. Use o roteiro acima para navegação manual.

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
npm.cmd run build:admin
npm.cmd run test -- --workers=3 --retries=0
npm.cmd run test:admin -- --workers=3 --retries=0
npm.cmd run demo:smoke
git diff --check
git diff origin/main HEAD --check
node scripts/demo/compare-ux-025c.ts '<diretório-público-v02>' '<diretório-admin-v06>'
```

O comparador confere os cinco SHA-256, cria um diretório único em `.wrangler/handoff-025c` e indica o caminho de `evidencias`. Opcionalmente, informe os nomes de uma ou mais pastas do índice após os dois diretórios para repetir apenas aquelas áreas no mesmo HEAD.

Para homologação pelos noivos, abra primeiro a Home anônima. Entre com o convite de Grupo A, confira a papelaria, confirme uma resposta e volte para alterá-la antes do prazo. Abra Evento e siga até Galeria e Enviar fotos. Envie uma imagem geométrica e confira os estados antes e depois de aprovação e publicação pelo operador. Use Privacidade em uma janela anônima e confirme que a imagem deixou de ser entregue. Use Grupo B para verificar isolamento de participantes e curtidas, e o convite do evento distinto para confirmar que a foto não fica disponível nesse evento. Prossiga pelos demais itens do [checklist](homologacao-checklist.md). Registre somente dados e imagens fictícios, com comprovantes e credenciais ocultos.
