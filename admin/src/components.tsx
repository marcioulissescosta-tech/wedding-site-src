import { useEffect, useRef, useState, type ReactNode } from 'react'
import { RSVP_STATUSES, type RsvpStatus } from '../../shared/rsvp'
import { get, messageFor } from './api'

export const pageSize = 25

export const statusNames: Record<RsvpStatus, string> = { PENDING: 'Pendente', CONFIRMED: 'Confirmado', DECLINED: 'Recusado' }
export const inviteNames = { ACTIVE: 'Ativo', EXPIRED: 'Expirado', REVOKED: 'Revogado' }

export function dateLabel(value: number) {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC' }).format(value) + ' UTC'
}

export function useQuery<T>(path: string | undefined, revision: number) {
  const [state, setState] = useState<{ path?: string; data?: T; error?: string }>({})
  useEffect(() => {
    if (!path) return
    let active = true
    void get<T>(path).then(data => { if (active) setState({ path, data }) }, error => {
      if (active) setState({ path, error: messageFor(error) })
    })
    return () => { active = false }
  }, [path, revision])
  return state.path === path ? state : {}
}

export function QueryFeedback({ data, error }: { data?: unknown; error?: string }) {
  if (error) return <p role="alert">{error}</p>
  return data === undefined ? <p role="status">Carregando…</p> : null
}

export function StatusOptions({ any = false }: { any?: boolean }) {
  return <>{any && <option value="">Todas as respostas</option>}
    {RSVP_STATUSES.map(status => <option key={status} value={status}>{statusNames[status]}</option>)}</>
}

export function Pagination({ offset, hasMore, move }: { offset: number; hasMore: boolean; move: (next: number) => void }) {
  return (offset > 0 || hasMore) && <div className="pagination">
    <button disabled={!offset} onClick={() => move(offset - pageSize)}>Anterior</button>
    <span>Página {offset / pageSize + 1}</span>
    <button disabled={!hasMore || offset + pageSize > 10000} onClick={() => move(offset + pageSize)}>Próxima</button>
  </div>
}

export function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    dialog.showModal()
    return () => { if (dialog.open) dialog.close() }
  }, [])
  return <dialog ref={ref} aria-labelledby="dialog-title" onClose={() => { if (!ref.current?.open) close() }}>
    <h2 id="dialog-title">{title}</h2>
    {children}
  </dialog>
}
