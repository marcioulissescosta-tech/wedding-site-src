import { ADMIN_API } from '../../shared/admin'

const messages: Record<string, string> = {
  share_key_unavailable: 'Não foi possível recuperar as credenciais com a chave de compartilhamento configurada.',
  invalid_content: 'Confira os campos obrigatórios, os limites de texto e os links desta seção.',
  invalid_faq_content: 'Preencha cada pergunta e resposta, respeite os limites de texto e use perguntas distintas.',
  event_details_pending: 'A publicação de local e mapa exige aprovação da DEC-010, data e fuso válidos, local e endereço completos.',
  access_denied: 'A sessão administrativa está indisponível. Entre pelo Cloudflare Access.',
  request_denied: 'A origem da solicitação foi recusada.',
  invalid_input: 'Confira os valores informados, incluindo a data e o fuso quando aplicável.',
  mutation_conflict: 'A alteração foi recusada. Atualize os dados e confira a versão, o estado e o prazo.',
  attendee_limit: 'O limite de presenças confirmadas foi atingido.',
  additional_limit: 'O limite de acompanhantes adicionais foi atingido.',
  export_too_large: 'A exportação excedeu 2.000 linhas. Restrinja os filtros e tente novamente.',
  not_found: 'Registro indisponível.',
  invalid_image: 'Escolha uma imagem válida PNG, JPEG ou WebP de até 3 MB e informe o texto alternativo.',
  invalid_gallery_image: 'Escolha uma imagem PNG, JPEG ou WebP de até 15 MB, com proporção de no máximo 8:1 e PNG final de até 4 MB.',
  pix_session_stale: 'A sessão Access é antiga para editar Pix. Entre novamente antes de continuar.',
  pix_material_unverified: 'O material Pix não corresponde ao valor, ao recebedor ou ao formato autorizado.',
  pix_bank_verification_pending: 'Link bancário aguarda validação de valor, recebedor e vínculo com o QR pelo banco.',
  pix_production_locked: 'A configuração Pix está bloqueada até a validação de produção.',
  media_cleanup_pending: 'Algumas imagens ainda aguardam limpeza. Tente novamente mais tarde.',
}

export function messageFor(error: unknown) {
  return error instanceof Error && Object.hasOwn(messages, error.message) ? messages[error.message]
    : 'Não foi possível concluir a operação. Tente novamente.'
}

export async function request(path: string, method = 'GET', body?: object, signal?: AbortSignal) {
  const response = await fetch(`${ADMIN_API}${path}`, { method, mode: 'same-origin', credentials: 'same-origin',
    cache: 'no-store', redirect: 'error', referrerPolicy: 'origin', signal,
    headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
  if (!response.ok) {
    const problem = await response.json().catch(() => ({})) as { error?: string }
    throw new Error(problem.error === 'invalid_content' && /^\/content\/[^/]+\/faq(?:\/|$)/.test(path)
      ? 'invalid_faq_content' : problem.error)
  }
  return response
}

export async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  return (await request(path, 'GET', undefined, signal)).json() as Promise<T>
}
