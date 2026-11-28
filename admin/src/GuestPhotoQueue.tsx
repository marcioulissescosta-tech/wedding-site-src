import { useState, type FormEvent } from 'react'
import type { Page } from '../../shared/admin'
import { ADMIN_GALLERY_API } from '../../shared/gallery'
import { guestPhotoStatuses, type GuestPhotoReview, type GuestPhotoStatus } from '../../shared/guestPhotos'
import { request } from './api'
import { dateLabel, pageSize, Pagination, QueryFeedback, useQuery } from './components'
import type { Confirm, Run } from './forms'

type Ops = { revision: number; pending: boolean; run: Run; confirm: Confirm }
const labels: Record<GuestPhotoStatus, string> = {
  PENDING_REVIEW: 'Aguardando análise', APPROVED: 'Aprovada', REJECTED: 'Rejeitada',
  UNPUBLISHED: 'Despublicada', WITHDRAWN: 'Autorização retirada', DELETED: 'Excluída',
}
const actions = { APPROVE: 'Aprovar e publicar', REJECT: 'Rejeitar', UNPUBLISH: 'Despublicar', DELETE: 'Excluir' } as const
type Action = keyof typeof actions

function Review({ photo, ops }: { photo: GuestPhotoReview; ops: Ops }) {
  const [open, show] = useState(false)
  const mutable = photo.status !== 'DELETED'
  const approvable = photo.status === 'PENDING_REVIEW' || photo.status === 'UNPUBLISHED'
  function act(action: Action, fields: object = {}) {
    ops.confirm(actions[action] + ' esta foto?', action === 'APPROVE'
      ? 'A foto seguirá a publicação e a visibilidade do álbum Fotos Enviadas.'
      : 'A foto ficará indisponível para os convidados. O histórico de moderação será preservado.',
    async () => { await ops.run(async () => {
      await request('/gallery/submissions/' + photo.id, 'PATCH', { version: photo.version, action, ...fields })
    }, 'Moderação atualizada.') })
  }
  function approve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    act('APPROVE', { title: values.get('title'), alt: values.get('alt'), caption: values.get('caption'), visibility: values.get('visibility') })
  }
  return <details onToggle={event => show(event.currentTarget.open)}>
    <summary>{photo.title} · {labels[photo.status]} · {dateLabel(photo.createdAt)}</summary>
    <p>{photo.published ? 'Foto publicada' : 'Foto despublicada'} · {photo.visibility === 'PRIVATE' ? 'Foto privada' : 'Foto para convidados'} · {photo.albumPublished ? 'Álbum publicado para convidados' : 'Álbum indisponível a convidados'}</p>
    {open && photo.mediaId && <img className="admin-gallery-preview" src={`${ADMIN_GALLERY_API}/media/${photo.mediaId}`} alt={photo.alt} />}
    {open && approvable && <form onSubmit={approve}><fieldset disabled={ops.pending || !photo.mediaId}>
      <label className="field">Título da foto enviada<input name="title" required maxLength={120} defaultValue={photo.title} /></label>
      <label className="field">Texto alternativo da foto enviada<input name="alt" required maxLength={160}
        defaultValue={photo.status === 'PENDING_REVIEW' ? '' : photo.alt} /></label>
      <label className="field">Legenda da foto enviada<textarea name="caption" maxLength={500} defaultValue={photo.caption} /></label>
      <label className="field">Visibilidade da foto enviada<select name="visibility" defaultValue="INVITED">
        <option value="INVITED">Convidados</option><option value="PRIVATE">Privada</option>
      </select></label>
      <button type="submit" className="primary">Aprovar e publicar</button>
    </fieldset></form>}
    {open && mutable && <div className="actions">
      {photo.status === 'PENDING_REVIEW' && <button disabled={ops.pending} onClick={() => act('REJECT')}>Rejeitar</button>}
      {photo.status === 'APPROVED' && <button disabled={ops.pending} onClick={() => act('UNPUBLISH')}>Despublicar</button>}
      <button disabled={ops.pending} onClick={() => act('DELETE')}>Excluir</button>
    </div>}
  </details>
}

function Audit({ event, revision }: { event: string; revision: number }) {
  const [open, show] = useState(false)
  const [offset, move] = useState(0)
  const audit = useQuery<Page<{ id: number; action: string; actor: string | null; submissionId: string; occurredAt: number; result: string }>>(
    open ? `/gallery/submissions/audit?eventId=${encodeURIComponent(event)}&limit=${pageSize}&offset=${offset}` : undefined, revision)
  return <details onToggle={toggle => show(toggle.currentTarget.open)}>
    <summary>Auditoria dos envios</summary>
    {open && <QueryFeedback {...audit} />}
    {open && audit.data && <>
      <ul className="cards">{audit.data.items.map(row => <li key={row.id}>
        <strong>{row.action} · {row.result}</strong><p>{dateLabel(row.occurredAt)} · {row.submissionId}</p>
        <p>{row.actor ? `Ator ${row.actor.slice(0, 16)}` : 'Retirada por comprovante'}</p>
      </li>)}</ul>
      <Pagination offset={offset} move={move} hasMore={audit.data.hasMore} />
    </>}
  </details>
}

export function GuestPhotoQueue({ event, ops }: { event: string; ops: Ops }) {
  const [status, select] = useState<GuestPhotoStatus | ''>('PENDING_REVIEW')
  const [offset, move] = useState(0)
  const base = `/gallery/submissions?eventId=${encodeURIComponent(event)}&limit=${pageSize}&offset=${offset}`
  const queue = useQuery<Page<GuestPhotoReview>>(base + (status ? '&status=' + status : ''), ops.revision)
  return <section className="panel" aria-labelledby="guest-photos-queue">
    <h3 id="guest-photos-queue">Fila de Fotos Enviadas</h3>
    <label className="field">Estado dos envios<select value={status} onChange={change => {
      select(change.target.value as typeof status); move(0)
    }}><option value="">Todos</option>{guestPhotoStatuses.map(state => <option value={state} key={state}>{labels[state]}</option>)}</select></label>
    <QueryFeedback {...queue} />
    {queue.data && (queue.data.items.length ? <ul className="cards">{queue.data.items.map(photo => <li key={photo.id}>
      <Review key={photo.version} photo={photo} ops={{ ...ops, pending: ops.pending || Boolean(queue.refreshing) }} />
    </li>)}</ul> : <p>Nenhum envio neste filtro.</p>)}
    {queue.data && <Pagination offset={offset} move={move} hasMore={queue.data.hasMore} />}
    <Audit event={event} revision={ops.revision} />
  </section>
}
