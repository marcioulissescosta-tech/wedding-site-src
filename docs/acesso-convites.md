# Acesso exclusivo por convite

O HANDOFF-010 aplica DEC-019, DEC-020 e DEC-024, RF-023 e RF-024 e CA-067 a CA-071 e CA-083. A referência consultada foi o SDD `main` em `7477e9664e8341da4d144f8cb25110122cc9a55b`. O HANDOFF-015 aplica a revisão da DEC-006 e da DEC-019, RF-001, RF-004 e RF-023 e os critérios CA-085/086, conforme o SDD em 116ac68aecbcc4cc63f36c711954418afeb39036. A mesma regra de autorização protege o [Pix individual por presente](pix-por-presente.md) do HANDOFF-013.

## Entrada e emissão

- No formulário **Meu convite**, informe oito caracteres de `A–Z` ou `0–9`. `XDJR-7JSH` é um exemplo de formato. Espaços nas extremidades, hífen opcional na posição central e letras minúsculas são aceitos pelo servidor.
- No painel protegido por Access, crie o convite ou use **Rotacionar link e código** para um convite existente. Copie o link, o código ou a mensagem de envio enquanto o diálogo estiver aberto. Fechar o diálogo descarta a cópia da interface. Compartilhe apenas com o grupo.
- Convites legados mantêm o link e o RSVP com a migration `0007`. A rotação explícita emite os dois segredos, invalida os anteriores e preserva grupo e participantes. O controle de versão impede repetir a mesma rotação. A auditoria registra a operação e seu resultado, com os identificadores administrativos.
- Os dois ingressos emitem a mesma sessão no D1, com duração de até 30 minutos e limite pela expiração do convite. O cookie HttpOnly tem escopo de raiz (`Path=/`), `SameSite=Strict` e prefixo `__Host-` com `Secure` em HTTPS. O contexto aleatório de aba via `X-RSVP-Context` seleciona o cookie correspondente e não autoriza nada isoladamente. O logout exclui a sessão. Uma visita autenticada a **Meu convite** promove tanto o cookie legado quanto o cookie anterior de escopo `/api/` e expira o cookie antigo, sem estender o prazo da sessão no D1.

## Acesso e contratos

A home `/` é a única página pública de conteúdo. `/convite` e `/privacidade` são exceções funcionais. O Worker recebe todos os caminhos, autoriza somente os arquivos técnicos do build em `/site-assets/` e as ilustrações da home por allowlist e responde 404 a caminhos de conteúdo desconhecidos. As páginas restritas encaminham visitantes sem sessão para `/convite`. O parâmetro `destino` aceita somente um caminho interno conhecido e permite voltar à página após autenticar por código ou link.

Uma navegação HTML nativa não envia o cabeçalho de contexto da aba. Para servir o shell genérico, o Worker exige pelo menos um cookie de sessão válido no D1. Antes de exibir componentes privados, o navegador consulta `GET /api/invitations/access` usando o contexto da aba. Esse endpoint responde apenas com um objeto vazio em caso de sucesso. As consultas e mídias voltam a validar cookie, contexto e escopo de evento no servidor. Uma aba nova precisa estabelecer seu próprio contexto para ler dados; o Worker não escolhe um grupo para a aba. Nenhum dado de CMS, álbum, presente ou RSVP é incluído no HTML inicial.

| Rota | Regra |
|---|---|
| `POST /api/invitations/session` | Link existente. O token longo segue no cabeçalho `Authorization`. |
| `GET /api/invitations/code/challenge` e `POST /api/invitations/code/session` | Desafio seguido de `{code, challenge}` no corpo JSON. A troca exige origem correta, HTTPS ou demo explícita em `127.0.0.1`, e corpo de até 3 KiB. A resposta de sucesso contém apenas `context` e `Set-Cookie`. |
| `GET /api/content/site` | Projeção pública dos snapshot aprovado da home. |
| `GET /api/content/invited` | História, evento, hospedagem e FAQ aprovados, somente se o evento do convite corresponder à seleção do CMS. |
| `/api/gifts/*`, `/api/invitations/gifts/*`, `/api/ai/gift-message` | Catálogo, detalhe, imagens, Pix individual, mural, configuração de proteção e ações exigem sessão válida e escopo do evento. Nome livre exige a mesma autorização D1, com `guest_id` nulo. |
| `/api/gifts/messages/revoke[-protection]` | Exceção de privacidade em `/privacidade`. A configuração só anuncia a proteção antiautomação. O POST usa comprovante privado e desafio e retorna a mesma confirmação para comprovantes conhecidos, desconhecidos ou já processados, sem leitura de dados do presente ou do remetente. |
| `/api/gallery/*` e `/api/invitations/gallery/*` | `PUBLIC` legado e `INVITED` publicados exigem sessão válida do mesmo evento. Álbum e foto aplicam a permissão mais restritiva. `PRIVATE` é administrativo. |

O prazo do RSVP encerra alterações de presença, mantendo a leitura com convite válido. Revogação, rotação, expiração, logout e encerramento do evento impedem novas consultas. As respostas restritas usam `private, no-store`, `Vary: Cookie, X-RSVP-Context` e `noindex`. Imagens de presentes passam pelo Worker com autorização e o navegador usa uma URL de objeto temporária.

## Proteção do código

O código tem `36^8` combinações, cerca de 41,4 bits. A geração usa `crypto.getRandomValues()` com descarte de bytes de 252 a 255 para evitar viés. A migration adiciona uma coluna nullable com índice único. O D1 armazena HMAC-SHA256 com `INVITE_CODE_PEPPER` de 32 bytes em hexadecimal, separado do D1. A emissão tenta novamente em colisões de índice. Os códigos e os tokens não aparecem na listagem, auditoria ou CSV.

A cota global distribuída é de 60 tentativas por minuto e 600 por dia UTC, reservadas antes de consultar um convite. A origem recebe cinco tentativas em uma janela de 15 minutos, seguidas de bloqueios de 5 s, 10 s e intervalos crescentes até 5 min. A origem é pseudonimizada com HMAC. D1 aplica reservas atômicas, inclusive sob concorrência. Códigos inexistentes, malformados, revogados, expirados e tentativas bloqueadas retornam a mesma indisponibilidade. Respostas uniformes e limites reduzem os sinais de enumeração, com variação de tempo de rede, D1 e desafio.

Na demo, o desafio é assinado, de uso único e dura até dois minutos. Roteiro e códigos fictícios só aparecem na máquina local. O pepper fica em `demo-code-pepper.key`, um arquivo ignorado e preservado no reset. Uma cópia autenticada e cifrada das credenciais fictícias iniciais com `demo.key`, também ignorada, mantém os atalhos estáveis. O setup atualiza apenas convites originais das fixtures com o mesmo hash de link e sem código, preservando edições, revogações e rotações. O reset explícito recria os códigos junto com o cenário sintético.

## Operação e produção

A troca por código permanece **desabilitada em produção**. Ativar exige configurar e validar a origem HTTPS, o pepper compartilhado pelos Workers, as chaves Turnstile, a política na borda com `INVITE_CODE_EDGE_LIMIT` e as cotas D1 antes de liberar `INVITE_CODE_ENABLED`. Ausência de configuração ou indisponibilidade do D1 ou da proteção bloqueia a troca. O link longo continua funcionando. Nenhum serviço remoto foi provisionado para este handoff.

Para rollback operacional, mantenha os Workers que protegem o conteúdo e desative a troca por código. A migração do código curto é aditiva e pode permanecer aplicada. A política privada do HANDOFF-015 usa o D1 existente. Restaurar um Worker anterior ao HANDOFF-015 pode reabrir história ou galeria PUBLIC para anônimos. Use uma versão que mantenha a política privada ao reverter outras alterações. Perder ou trocar o pepper inutiliza os códigos anteriores. Reemita explicitamente os convites necessários, preservando grupo e RSVP, e entregue o novo link e código. Validação real de Turnstile e da borda e homologação dos noivos ficam pendentes. A DEC-010 e as mudanças de interface de RSVP, administração e Pix por presente permanecem nas próximas etapas.
## Compartilhamento administrativo

O painel recupera as credenciais gravadas na criação ou rotação com a migration `0014`. O Worker administrativo exige o secret `INVITE_SHARE_KEY` com 32 bytes aleatórios em hexadecimal, exclusivo para compartilhamento e independente do pepper de autenticação. Guarde uma cópia em armazenamento autorizado para recuperação. A perda ou troca direta da chave impede recuperar os envelopes anteriores. Os hashes continuam autenticando convites já emitidos e uma nova rotação depende de confirmação explícita no painel.

O link e o código ficam em um envelope AES-GCM com nonce aleatório, vinculado ao convite e ao hash vigente. O painel recupera o par sob demanda em resposta privada sem cache. O histórico guarda canal, data e referência do operador após confirmação manual. A rotação preserva o histórico e reinicia o status de envio das novas credenciais.

Em caso de rollback do código, preserve as colunas e registros D1. Retomar uma versão anterior permite criar convites sem envelope recuperável, o que exigirá rotação explícita para compartilhá-los pelo painel.
