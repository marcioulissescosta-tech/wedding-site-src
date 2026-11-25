# Acesso exclusivo por convite

O HANDOFF-010 aplica DEC-019, DEC-020 e DEC-024, RF-023 e RF-024 e CA-067 a CA-071 e CA-083. A referência consultada foi o SDD `main` em `7477e9664e8341da4d144f8cb25110122cc9a55b`. A galeria continua sob a DEC-006. O fluxo do RSVP e o Pix global legado permanecem no modelo anterior, com o Pix acessível somente após autorização.

## Entrada e emissão

- No formulário **Meu convite**, informe oito caracteres de `A–Z` ou `0–9`. `XDJR-7JSH` é um exemplo de formato. Espaços nas extremidades, hífen opcional na posição central e letras minúsculas são aceitos pelo servidor.
- No painel protegido por Access, crie o convite ou use **Rotacionar link e código** para um convite existente. Copie o link, o código ou a mensagem de envio enquanto o diálogo estiver aberto. Fechar o diálogo descarta a cópia da interface. Compartilhe apenas com o grupo.
- Convites legados mantêm o link e o RSVP com a migration `0007`. A rotação explícita emite os dois segredos, invalida os anteriores e preserva grupo e participantes. O controle de versão impede repetir a mesma rotação. A auditoria registra a operação e seu resultado, com os identificadores administrativos.
- Os dois ingressos emitem a mesma sessão no D1, com duração de até 30 minutos e limite pela expiração do convite. O cookie HttpOnly tem `Path=/api/`, `SameSite=Strict` e `Secure` em HTTPS. O contexto aleatório de aba via `X-RSVP-Context` seleciona o cookie correspondente e não autoriza nada isoladamente. O logout exclui a sessão. Uma visita autenticada a **Meu convite** promove o cookie legado sem estender seu prazo no D1.

## Acesso e contratos

| Rota | Regra |
|---|---|
| `POST /api/invitations/session` | Link existente. O token longo segue no cabeçalho `Authorization`. |
| `GET /api/invitations/code/challenge` e `POST /api/invitations/code/session` | Desafio seguido de `{code, challenge}` no corpo JSON. A troca exige origem correta, HTTPS ou demo explícita em `127.0.0.1`, e corpo de até 3 KiB. A resposta de sucesso contém apenas `context` e `Set-Cookie`. |
| `GET /api/content/site` | Projeção pública dos snapshots aprovados de início e história. |
| `GET /api/content/invited` | Evento, hospedagem e FAQ aprovados, somente se o evento do convite corresponder à seleção do CMS. |
| `/api/gifts/*`, `/api/invitations/gifts/*`, `/api/ai/gift-message` | Catálogo, detalhe, imagens, Pix global legado, mural, configuração de proteção e ações exigem sessão válida e escopo do evento. Nome livre exige a mesma autorização D1, com `guest_id` nulo. |
| `/api/gifts/messages/revoke[-protection]` | Exceção de privacidade em `/privacidade`. A configuração só anuncia a proteção antiautomação. O POST usa comprovante privado e desafio e retorna a mesma confirmação para comprovantes conhecidos, desconhecidos ou já processados, sem leitura de dados do presente ou do remetente. |
| Galeria | Conteúdo `PUBLIC` continua acessível, `INVITED` mantém a sessão válida para o evento e `PRIVATE` permanece administrativo. |

O prazo do RSVP encerra alterações de presença, mantendo a leitura com convite válido. Revogação, rotação, expiração, logout e encerramento do evento impedem novas consultas. As respostas restritas usam `no-store` e `Vary: Cookie, X-RSVP-Context`. Imagens de presentes passam pelo Worker com autorização e o navegador usa uma URL de objeto temporária.

## Proteção do código

O código tem `36^8` combinações, cerca de 41,4 bits. A geração usa `crypto.getRandomValues()` com descarte de bytes de 252 a 255 para evitar viés. A migration adiciona uma coluna nullable com índice único. O D1 armazena HMAC-SHA256 com `INVITE_CODE_PEPPER` de 32 bytes em hexadecimal, separado do D1. A emissão tenta novamente em colisões de índice. Os códigos e os tokens não aparecem na listagem, auditoria ou CSV.

A cota global distribuída é de 60 tentativas por minuto e 600 por dia UTC, reservadas antes de consultar um convite. A origem recebe cinco tentativas em uma janela de 15 minutos, seguidas de bloqueios de 5 s, 10 s e intervalos crescentes até 5 min. A origem é pseudonimizada com HMAC. D1 aplica reservas atômicas, inclusive sob concorrência. Códigos inexistentes, malformados, revogados, expirados e tentativas bloqueadas retornam a mesma indisponibilidade. Respostas uniformes e limites reduzem os sinais de enumeração, com variação de tempo de rede, D1 e desafio.

Na demo, o desafio é assinado, de uso único e dura até dois minutos. Roteiro e códigos fictícios só aparecem na máquina local. O pepper fica em `demo-code-pepper.key`, um arquivo ignorado e preservado no reset. Uma cópia autenticada e cifrada das credenciais fictícias iniciais com `demo.key`, também ignorada, mantém os atalhos estáveis. O setup atualiza apenas convites originais das fixtures com o mesmo hash de link e sem código, preservando edições, revogações e rotações. O reset explícito recria os códigos junto com o cenário sintético.

## Operação e produção

A troca por código permanece **desabilitada em produção**. Ativar exige configurar e validar a origem HTTPS, o pepper compartilhado pelos Workers, as chaves Turnstile, a política na borda com `INVITE_CODE_EDGE_LIMIT` e as cotas D1 antes de liberar `INVITE_CODE_ENABLED`. Ausência de configuração ou indisponibilidade do D1 ou da proteção bloqueia a troca. O link longo continua funcionando. Nenhum serviço remoto foi provisionado para este handoff.

Para rollback operacional, mantenha os Workers que protegem o conteúdo e desative a troca por código. A migration é aditiva e pode permanecer aplicada. Perder ou trocar o pepper inutiliza os códigos anteriores. Reemita explicitamente os convites necessários, preservando grupo e RSVP, e entregue o novo link e código. Validação real de Turnstile e da borda e homologação dos noivos ficam pendentes. A DEC-010 e as mudanças de interface de RSVP, administração e Pix por presente permanecem nas próximas etapas.
