import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { RSVP_STATUSES, type RsvpStatus } from '../../shared/rsvp'
import { get, messageFor } from './api'

export const pageSize = 25

export const statusNames: Record<RsvpStatus, string> = { PENDING: 'Pendente', CONFIRMED: 'Confirmado', DECLINED: 'Recusado' }
export const inviteNames = { ACTIVE: 'Ativo', FINALIZED: 'Finalizado', EXPIRED: 'Expirado', REVOKED: 'Revogado' }

export function dateLabel(value: number, timeZone = 'UTC') {
  try { return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone }).format(value) + ' ' + timeZone }
  catch { return new Date(value).toISOString() }
}

export function useQuery<T>(path: string | undefined, revision: number, load = get<T>): {
  data?: T; error?: string; refreshing?: boolean
} {
  const [state, setState] = useState<{ path?: string; revision?: number; data?: T; error?: string }>({})
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    void load(path, controller.signal).then(data => { if (!controller.signal.aborted) setState({ path, revision, data }) }, error => {
      if (!controller.signal.aborted) setState({ path, revision, error: messageFor(error) })
    })
    return () => controller.abort()
  }, [path, revision, load])
  return state.path === path ? { ...state, refreshing: path !== undefined && state.revision !== revision } : {}
}

export function QueryFeedback({ data, error }: { data?: unknown; error?: string }) {
  if (error) return <p role="alert">{error}</p>
  return data === undefined ? <p role="status">Carregando…</p> : null
}

export function StatusOptions({ any = false, declined = statusNames.DECLINED }: { any?: boolean; declined?: string }) {
  return <>{any && <option value="">Todas as respostas</option>}
    {RSVP_STATUSES.map(status => <option key={status} value={status}>{status === 'DECLINED' ? declined : statusNames[status]}</option>)}</>
}

export function Pagination({ offset, hasMore, move }: { offset: number; hasMore: boolean; move: (next: number) => void }) {
  return (offset > 0 || hasMore) && <div className="pagination">
    <button disabled={!offset} onClick={() => move(offset - pageSize)}>Anterior</button>
    <span>Página {offset / pageSize + 1}</span>
    <button disabled={!hasMore || offset + pageSize > 10000} onClick={() => move(offset + pageSize)}>Próxima</button>
  </div>
}

export function Dialog({ title, close, children, returnFocus, busy = false, className, headingContext, initialFocus }: {
  title: string; close: () => void; children: ReactNode; returnFocus?: HTMLElement | null; busy?: boolean
  className?: string; headingContext?: ReactNode; initialFocus?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  const origin = useRef(returnFocus)
  const focus = useRef(initialFocus)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const trigger = origin.current ?? document.activeElement
    dialog.showModal()
    if (focus.current) dialog.querySelector<HTMLElement>(focus.current)?.focus()
    return () => {
      if (dialog.open) dialog.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
    }
  }, [])
  return <dialog ref={ref} className={className} aria-labelledby={id} onCancel={event => {
    event.preventDefault()
    event.stopPropagation()
    if (!busy) close()
  }}>
    {headingContext}
    <h2 id={id}>{title}</h2>
    {children}
  </dialog>
}
