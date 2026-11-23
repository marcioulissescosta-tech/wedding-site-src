import { ADMIN_API } from '../../shared/admin'

const messages: Record<string, string> = {
  access_denied: 'A sessão administrativa está indisponível. Entre pelo Cloudflare Access.',
  request_denied: 'A origem da solicitação foi recusada.',
  invalid_input: 'Confira os valores e informe datas ISO com fuso explícito.',
  mutation_conflict: 'A alteração foi recusada. Atualize os dados e confira a versão, o estado e o prazo.',
  attendee_limit: 'O limite de presenças confirmadas foi atingido.',
  additional_limit: 'O limite de acompanhantes adicionais foi atingido.',
  export_too_large: 'A exportação excedeu 2.000 linhas. Restrinja os filtros e tente novamente.',
  not_found: 'Registro indisponível.',
}

export function messageFor(error: unknown) {
  return error instanceof Error && Object.hasOwn(messages, error.message) ? messages[error.message]
    : 'Não foi possível concluir a operação. Tente novamente.'
}

export async function request(path: string, method = 'GET', body?: object) {
  const response = await fetch(`${ADMIN_API}${path}`, { method, mode: 'same-origin', credentials: 'same-origin',
    cache: 'no-store', redirect: 'error', referrerPolicy: 'origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
  if (!response.ok) {
    const problem = await response.json().catch(() => ({})) as { error?: string }
    throw new Error(problem.error)
  }
  return response
}

export async function get<T>(path: string): Promise<T> {
  return (await request(path)).json() as Promise<T>
}
