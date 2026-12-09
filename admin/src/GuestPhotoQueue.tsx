import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import type { Page } from '../../shared/admin'
import { ADMIN_GALLERY_API, type GalleryAdminPage } from '../../shared/gallery'
import { guestPhotoStatuses, type GalleryAdminSummary, type GuestPhotoReview, type GuestPhotoStatus } from '../../shared/guestPhotos'
import { messageFor, request } from './api'
import { dateLabel, pageSize, Pagination, QueryFeedback, useQuery } from './components'
import type { Confirm, Run } from './forms'
import { GuestStatusFilters } from './GuestPresentation'
import { GalleryDrawer, GalleryPager, GallerySearch, GallerySurface, GalleryTable, galleryDate, galleryPageSize } from './GalleryPresentation'

type Ops = { revision: number; pending: boolean; run: Run; confirm: Confirm }
const labels: Record<GuestPhotoStatus, string> = {
  PENDING_REVIEW: 'Pendente', APPROVED: 'Aprovada', REJECTED: 'Rejeitada',
  UNPUBLISHED: 'Despublicada', WITHDRAWN: 'Autorização retirada', DELETED: 'Excluída',
}
const actions = { APPROVE: 'Aprovar e publicar', REJECT: 'Rejeitar', UNPUBLISH: 'Despublicar', DELETE: 'Excluir' } as const
type Action = keyof typeof actions

function SubmissionThumbnail({ mediaId }: { mediaId: GuestPhotoReview['mediaId'] }) {
  const [failed, setFailed] = useState(false)
  return <span className="gallery-tile" aria-hidden="true">
    {mediaId && !failed
      ? <img src={ADMIN_GALLERY_API + '/media/' + mediaId} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
      : '▧'}
  </span>
}

function Review({ photo, trigger, close, onModerated, ops }: {
  photo: GuestPhotoReview; trigger: HTMLElement; close: () => void; onModerated: () => void; ops: Ops
}) {
  const id = useId()
  const [dirty, mark] = useState(false)
  const [error, setError] = useState('')
  const [enlarged, enlarge] = useState<HTMLElement>()
  const mutable = photo.status !== 'DELETED'
  const approvable = photo.status === 'PENDING_REVIEW' || photo.status === 'UNPUBLISHED'
  function act(action: Action, fields: object = {}) {
    ops.confirm(actions[action] + ' esta foto?', action === 'APPROVE'
      ? 'A foto seguirá a publicação e a visibilidade do álbum Fotos Enviadas.'
      : 'A foto ficará indisponível para os convidados. O histórico de moderação será preservado.',
    async () => {
      setError('')
      const saved = await ops.run(async () => {
        try { await request('/gallery/submissions/' + photo.id, 'PATCH', { version: photo.version, action, ...fields }) }
        catch (cause) { setError(messageFor(cause)); throw cause }
      }, 'Moderação atualizada.')
      if (saved) onModerated()
    })
  }
  function approve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    act('APPROVE', { title: values.get('title'), alt: values.get('alt'), caption: values.get('caption'), visibility: values.get('visibility') })
  }
  const footer = <>
    {approvable && <button type="submit" form={id} className="primary" disabled={ops.pending || !photo.mediaId}>Aprovar e publicar</button>}
    {photo.status === 'PENDING_REVIEW' && <button type="button" className="guest-danger" disabled={ops.pending} onClick={() => act('REJECT')}>Rejeitar</button>}
    {photo.status === 'APPROVED' && <button type="button" className="guest-danger" disabled={ops.pending} onClick={() => act('UNPUBLISH')}>Despublicar</button>}
    {mutable && <button type="button" className="guest-danger" disabled={ops.pending} onClick={() => act('DELETE')}>Excluir</button>}
  </>
  return <GalleryDrawer title={'Revisar ' + photo.title} trigger={trigger} close={close} dirty={dirty} busy={ops.pending} footer={footer}>
    {photo.mediaId ? <button type="button" className="gallery-review-thumb" aria-label="Ampliar prévia privada"
      onClick={event => enlarge(event.currentTarget)}><img src={ADMIN_GALLERY_API + '/media/' + photo.mediaId} alt={photo.alt} /></button>
      : <p>Mídia indisponível para prévia.</p>}
    <p className="guest-muted">Prévia privada para revisão.</p>
    <dl className="guest-detail-facts">
      <div><dt>Estado atual</dt><dd>{labels[photo.status]}</dd></div>
      <div><dt>Recebimento</dt><dd>{galleryDate.format(photo.createdAt)}</dd></div>
      <div><dt>Origem</dt><dd>Convite válido no envio</dd></div>
    </dl>
    {error && <p role="alert">{error}</p>}
    {approvable && <form id={id} onChange={() => mark(true)} onSubmit={approve}><fieldset disabled={ops.pending || !photo.mediaId}>
      <label className="field">Texto alternativo da imagem<input name="alt" required maxLength={160}
        defaultValue={photo.status === 'PENDING_REVIEW' ? '' : photo.alt} /></label>
      <label className="field">Legenda (opcional)<textarea name="caption" maxLength={500} defaultValue={photo.caption} /></label>
      <label className="field">Título da foto enviada<input name="title" required maxLength={120} defaultValue={photo.title} /></label>
      <label className="field">Visibilidade da foto enviada<select name="visibility" defaultValue={photo.status === 'PENDING_REVIEW' ? 'INVITED' : photo.visibility}>
        <option value="INVITED">Convidados</option><option value="PRIVATE">Privada</option>
      </select></label>
    </fieldset></form>}
    {!approvable && <dl className="guest-detail-facts">
      <div><dt>Texto alternativo</dt><dd>{photo.alt}</dd></div>
      <div><dt>Legenda</dt><dd>{photo.caption || 'Sem legenda'}</dd></div>
    </dl>}
    <p className="gallery-note">{photo.published ? 'Foto publicada' : 'Foto despublicada'} · {photo.visibility === 'PRIVATE' ? 'Foto privada' : 'Foto para convidados'} · {photo.albumPublished ? 'Álbum publicado para convidados' : 'Álbum indisponível a convidados'}. O acesso segue as permissões combinadas.</p>
    {enlarged && photo.mediaId && <GalleryDrawer title="Prévia privada da foto" trigger={enlarged} close={() => enlarge(undefined)}>
      <img className="admin-gallery-preview" src={ADMIN_GALLERY_API + '/media/' + photo.mediaId} alt={photo.alt} />
    </GalleryDrawer>}
  </GalleryDrawer>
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

export function GuestPhotoQueue({ event, ops, summary }: { event: string; ops: Ops; summary?: GalleryAdminSummary }) {
  const [status, select] = useState<GuestPhotoStatus | 'all'>('all')
  const [search, setSearch] = useState('')
  const [offset, move] = useState(0)
  const [review, open] = useState<{ photo: GuestPhotoReview; trigger: HTMLElement }>()
  const searchInput = useRef<HTMLInputElement>(null)
  const lastModerated = useRef<string | null>(null)
  const params = new URLSearchParams({ view: 'editorial', eventId: event, limit: String(galleryPageSize), offset: String(offset) })
  if (status !== 'all') params.set('status', status)
  if (search.trim()) params.set('q', search.trim())
  const queue = useQuery<GalleryAdminPage<GuestPhotoReview>>('/gallery/submissions?' + params, ops.revision)
  const photo = queue.data?.items.find(item => item.id === review?.photo.id)
  useEffect(() => {
    if (!lastModerated.current || review || queue.refreshing || (!queue.data && !queue.error)) return
    if (!queue.data?.items.some(item => item.id === lastModerated.current)) searchInput.current?.focus()
    lastModerated.current = null
  }, [review, queue.refreshing, queue.data, queue.error])
  return <GallerySurface title="Envios aguardando e já revisados" hint="Uma decisão por foto; nada é publicado automaticamente.">
    <GallerySearch inputRef={searchInput} label="Buscar foto" value={search} change={value => { setSearch(value); move(0) }} />
    <GuestStatusFilters values={[['all', 'Todos', summary?.submissions.all], ...guestPhotoStatuses.map(state =>
      [state, labels[state], summary?.submissions[state]] as const)]} active={status} select={value => { select(value); move(0) }} />
    <QueryFeedback {...queue} />
    {queue.data && <>
      <GalleryTable columns={['Foto', 'Data', 'Moderação', 'Ação']}>
        {queue.data.items.map(item => <tr key={item.id} role="row">
          <td role="cell" data-label="Foto"><span className="gallery-photo-row">
            <SubmissionThumbnail key={item.mediaId} mediaId={item.mediaId} />{item.title}
          </span></td>
          <td role="cell" data-label="Data">{galleryDate.format(item.createdAt)}</td>
          <td role="cell" data-label="Moderação"><span className="guest-pill"
            data-state={item.status === 'PENDING_REVIEW' ? 'PENDING' : item.status === 'APPROVED' ? 'ACTIVE' : 'FINALIZED'}>{labels[item.status]}</span></td>
          <td role="cell" data-label="Ação"><button type="button" className="guest-small" onClick={action => open({ photo: item, trigger: action.currentTarget })}>Revisar</button></td>
        </tr>)}
      </GalleryTable>
      {!queue.data.items.length && <p className="guest-empty" role="status">Nenhum registro encontrado. Ajuste a busca ou os filtros.</p>}
      <GalleryPager offset={offset} {...queue.data} move={move} />
    </>}
    <div className="gallery-secondary"><Audit event={event} revision={ops.revision} /></div>
    {review && <Review photo={photo ?? review.photo} trigger={review.trigger} close={() => open(undefined)} onModerated={() => {
      lastModerated.current = review.photo.id
      open(undefined)
    }}
      ops={{ ...ops, pending: ops.pending || Boolean(queue.refreshing) }} />}
  </GallerySurface>
}
