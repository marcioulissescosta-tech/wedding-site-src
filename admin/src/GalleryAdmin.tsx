import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import type { EventOption, Page } from '../../shared/admin'
import { ADMIN_GALLERY_API,
  effectiveVisibility, galleryVisibilities, visibilityLabels,
  type AlbumAdmin, type AlbumAdminRow, type GalleryAdminPage, type PhotoAdmin } from '../../shared/gallery'
import type { GalleryAdminSummary } from '../../shared/guestPhotos'
import { request } from './api'
import { normalizedImage } from './normalize-image'
import { dateLabel, pageSize, Pagination, QueryFeedback, useQuery } from './components'
import type { Confirm, Run } from './forms'
import { GuestPhotoQueue } from './GuestPhotoQueue'
import { GuestMetrics, GuestStatusFilters } from './GuestPresentation'
import { GalleryDrawer, GalleryPager, GallerySearch, GallerySurface, GalleryTable, galleryPageSize } from './GalleryPresentation'
import { GalleryLayoutAdmin } from './GalleryLayoutAdmin'
import './gallery-admin.css'

type Ops = { revision: number; pending: boolean; run: Run; confirm: Confirm }
type Record = AlbumAdmin | PhotoAdmin
type GalleryAudit = { id: number; action: string; targetId: string; actor: string; occurredAt: number; result: string }
const key = (target: Record) => `${target.id}-${target.version}`

function deliveryStatus(target: Record, album?: AlbumAdmin) {
  if (!target.published) return 'Despublicado'
  if (target.visibility === 'PRIVATE') return 'Publicado · privado'
  if (album?.visibility === 'PRIVATE') return 'Publicado · álbum privado'
  if (album && !album.published) return 'Publicado · álbum despublicado'
  return 'Publicado para convidados'
}

function MetadataForm({ type, path, eventId, target, ops, created, changed, saved, formId }: {
  type: 'album' | 'photo'; path: string; eventId?: string; target?: Record; ops: Ops; created?: (id: string) => void
  changed: () => void; saved?: () => void; formId?: string
}) {
  const id = useId()
  const photo = target && 'alt' in target ? target : undefined
  const album = target && 'description' in target ? target : undefined
  const label = type === 'album' ? 'álbum' : 'foto'
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const details = type === 'album' ? { description: fields.get('description') }
      : { label: fields.get('label'), caption: fields.get('caption'), alt: fields.get('alt') }
    const values = { title: fields.get('title'), sortOrder: Number(fields.get('order')), ...details }
    const success = await ops.run(async () => {
      const response = await request(path, target ? 'PATCH' : 'POST',
        { ...values, ...(target ? { version: target.version } : eventId ? { eventId } : {}) })
      if (!target && created) created((await response.json() as { id: string }).id)
    }, target ? 'Metadados atualizados.' : 'Registro criado como privado e despublicado.')
    if (success) {
      saved?.()
      if (!target) form.reset()
    }
  }
  return <form id={formId} onChange={changed} onSubmit={event => void submit(event)}><fieldset disabled={ops.pending}>
    <div className="field"><label htmlFor={id + '-title'}>{type === 'album' ? 'Título do álbum' : 'Título da foto'}</label>
      <input id={id + '-title'} name="title" maxLength={120} required defaultValue={target?.title} /></div>
    {type === 'album' ? <div className="field"><label htmlFor={id + '-description'}>Descrição do álbum</label>
      <textarea id={id + '-description'} name="description" maxLength={800} rows={2} defaultValue={album?.description} /></div>
      : <>
        <div className="field"><label htmlFor={id + '-label'}>Rótulo da foto</label><input id={id + '-label'} name="label" maxLength={120} defaultValue={photo?.label} /></div>
        <div className="field"><label htmlFor={id + '-caption'}>Legenda da foto</label><textarea id={id + '-caption'} name="caption" maxLength={500} rows={2} defaultValue={photo?.caption} /></div>
        <div className="field"><label htmlFor={id + '-alt'}>Texto alternativo da foto</label><input id={id + '-alt'} name="alt" maxLength={160} required defaultValue={photo?.alt} /></div>
      </>}
    <div className="field"><label htmlFor={id + '-order'}>Ordem</label>
      <input id={id + '-order'} name="order" type="number" min={0} max={999999} required defaultValue={target?.sortOrder ?? 0} /></div>
    {!formId && <button className="primary">{target ? `Salvar ${label}` : `Criar ${label}`}</button>}
  </fieldset></form>
}

function Controls({ target, path, ops, album, first, last, archived }: {
  target: Record; path: string; ops: Ops; album?: AlbumAdmin; first: boolean; last: boolean; archived?: () => void
}) {
  const [level, setLevel] = useState(target.visibility)
  const id = useId()
  const system = 'system' in target && Boolean(target.system)
  const missingImage = 'mediaId' in target && !target.mediaId

  const update = (suffix: string, body: object, method = 'POST') => ops.run(async () => {
    await request(path + suffix, method, { version: target.version, ...body })
    if (method === 'DELETE') archived?.()
  }, 'Galeria atualizada.')

  return <div className="gallery-admin-controls">
    <p>Fotos e álbuns publicados como Convidados ou PUBLIC legado são acessíveis somente com convite válido do mesmo evento. Privado é exclusivo da administração.</p>
    <p><strong>{deliveryStatus(target, album)}</strong></p>
    {album && (!album.published || album.visibility === 'PRIVATE') &&
      <p>Para exibir esta foto na galeria, publique também o álbum com visibilidade Convidados.</p>}
    <form onSubmit={event => {
      event.preventDefault()
      if (level !== target.visibility) ops.confirm('Alterar visibilidade?', 'O acesso será recalculado com a visibilidade do álbum e da foto.', async () => {
        await update('/visibility', { visibility: level })
      })
    }}><fieldset disabled={ops.pending}>
      <div className="field"><label htmlFor={id}>Visibilidade</label>
        <select id={id} value={level} onChange={event => setLevel(event.target.value as Record['visibility'])}>
          {galleryVisibilities.filter(option => !system || option !== 'PUBLIC').map(option =>
            <option key={option} disabled={system && target.published && option === 'PRIVATE'} value={option}>{visibilityLabels[option]}</option>)}
        </select></div>
      {album && <p>Permissão combinada com o álbum {visibilityLabels[effectiveVisibility(album.visibility, level)]}.</p>}
      <button disabled={level === target.visibility}>Salvar visibilidade</button>
    </fieldset></form>
    <div className="actions">
      {!system && target.visibility === 'PRIVATE' &&
        <button type="button" className="primary" disabled={ops.pending || missingImage}
          onClick={() => ops.confirm('Publicar para convidados?',
            album ? 'A foto será publicada como Convidados. O álbum também precisa estar publicado e visível para convidados.'
              : 'O álbum será publicado como Convidados. Somente as fotos publicadas e visíveis para convidados serão exibidas.',
            async () => { await update('/publication', { published: true, audience: 'INVITED' }) })}>
          Publicar para convidados
        </button>}
      <button disabled={ops.pending || missingImage || (system && !target.published && target.visibility !== 'INVITED')}
        onClick={() => ops.confirm(target.published ? 'Ocultar da galeria?' : 'Publicar na galeria?',
          'O acesso seguirá a visibilidade do álbum e da fotografia.', async () => { await update('/publication', { published: !target.published }) })}>
        {target.published ? 'Ocultar' : target.visibility === 'PRIVATE' ? 'Publicar como privado' : 'Publicar'}</button>
      <button disabled={ops.pending || first} onClick={() => void update('/move', { direction: 'up' })}>Subir</button>
      <button disabled={ops.pending || last} onClick={() => void update('/move', { direction: 'down' })}>Descer</button>
      {!system && <button disabled={ops.pending} onClick={() => ops.confirm('Arquivar registro?', 'O conteúdo será retirado da galeria e seus arquivos serão retirados de circulação.',
        async () => { await update('', {}, 'DELETE') })}>Arquivar</button>}
    </div>
  </div>
}

function ImageForm({ item, ops }: { item: PhotoAdmin; ops: Ops }) {
  const id = useId()
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const file = new FormData(form).get('image')
    if (!(file instanceof File)) return
    const run = async () => {
      const saved = await ops.run(async () => {
        const body = await normalizedImage(file)
        const response = await fetch(`${ADMIN_GALLERY_API}/items/${item.id}/image`, {
          method: 'PUT', mode: 'same-origin', credentials: 'same-origin', cache: 'no-store', redirect: 'error', referrerPolicy: 'origin',
          headers: { 'Content-Type': 'image/png', 'If-Match': String(item.version) }, body,
        })
        if (!response.ok) {
          const result = await response.json().catch(() => ({})) as { error?: string }
          throw new Error(result.error === 'invalid_image' ? 'invalid_gallery_image' : result.error)
        }
      }, 'Imagem privada disponível para prévia. A publicação exige confirmação.')
      if (saved) form.reset()
    }
    if (item.mediaId) ops.confirm('Substituir a imagem?', 'A nova foto será despublicada até uma nova confirmação.', run)
    else await run()
  }
  return <>
    {item.mediaId && <img className="admin-gallery-preview" src={`${ADMIN_GALLERY_API}/media/${item.mediaId}`} loading="lazy" alt={item.alt} />}
    <form onSubmit={event => void upload(event)}><fieldset disabled={ops.pending}>
      <div className="field"><label htmlFor={id}>Arquivo de imagem (PNG, JPEG ou WebP)</label>
        <input id={id} name="image" type="file" accept="image/png,image/jpeg,image/webp" required /></div>
      <button>{item.mediaId ? 'Substituir imagem' : 'Enviar imagem'}</button>
    </fieldset></form>
    {item.mediaId && <button disabled={ops.pending} onClick={() => ops.confirm('Remover a imagem?', 'A foto ficará despublicada.',
      async () => { await ops.run(async () => { await request(`/gallery/items/${item.id}/image`, 'DELETE', { version: item.version }) }, 'Imagem retirada.') })}>
      Remover imagem</button>}
  </>
}

type Position = { first: boolean; last: boolean }

function PhotoEditor({ id, album, trigger, close, ops }: {
  id: string; album: AlbumAdmin; trigger: HTMLElement; close: () => void; ops: Ops
}) {
  const [dirty, mark] = useState(false)
  const path = '/gallery/items/' + id
  const detail = useQuery<PhotoAdmin & Position>(path, ops.revision)
  const item = detail.data
  const editing = { ...ops, pending: ops.pending || Boolean(detail.refreshing) }
  return <GalleryDrawer title={item?.title ?? 'Editar foto'} trigger={trigger} close={close} busy={ops.pending} dirty={dirty}>
    <QueryFeedback {...detail} />
    {item && <>
      <h3>Editar foto</h3>
      <MetadataForm key={key(item)} path={path} type="photo" target={item} ops={editing} changed={() => mark(true)} saved={() => mark(false)} />
      <ImageForm key={'image-' + key(item)} item={item} ops={editing} />
      <Controls key={'controls-' + key(item)} path={path} album={album} target={item} first={item.first} last={item.last} archived={close} ops={editing} />
    </>}
  </GalleryDrawer>
}

function Photos({ album, ops }: { album: AlbumAdmin; ops: Ops }) {
  const [offset, setOffset] = useState(0)
  const [editing, edit] = useState<{ id: string; trigger: HTMLElement }>()
  const [adding, add] = useState<HTMLElement>()
  const [dirty, mark] = useState(false)
  const path = '/gallery/albums/' + album.id + '/items'
  const photos = useQuery<Page<PhotoAdmin>>(path + '?limit=' + pageSize + '&offset=' + offset, ops.revision)
  const page = photos.data
  return <section aria-label="Fotos do álbum" className="gallery-editor-section gallery-photo-inventory">
    <div className="gallery-editor-heading"><h3>Fotos do álbum</h3>
      <button type="button" onClick={event => { mark(false); add(event.currentTarget) }}>Nova foto</button></div>
    <QueryFeedback {...photos} />
    {page && <>
      {page.items.length ? <GalleryTable columns={['Foto', 'Visibilidade', 'Publicação', 'Ação']}>
        {page.items.map(item => <tr role="row" key={item.id}>
          <td role="cell" data-label="Foto">{item.title}</td><td role="cell" data-label="Visibilidade">{visibilityLabels[effectiveVisibility(album.visibility, item.visibility)]}</td>
          <td role="cell" data-label="Publicação">{item.published ? deliveryStatus(item, album) : 'Despublicada'}</td>
          <td role="cell" data-label="Ação"><button type="button" className="guest-small" onClick={event => edit({
            id: item.id, trigger: event.currentTarget,
          })}>Editar foto</button></td>
        </tr>)}
      </GalleryTable> : <p>Nenhuma foto neste álbum.</p>}
      <Pagination offset={offset} hasMore={page.hasMore} move={setOffset} />
    </>}
    {adding && <GalleryDrawer title="Nova foto" close={() => add(undefined)} trigger={adding} dirty={dirty} busy={ops.pending}>
      <MetadataForm type="photo" path={path} ops={ops} changed={() => mark(true)} created={id => {
        edit({ id, trigger: adding })
        add(undefined)
      }} />
    </GalleryDrawer>}
    {editing && <PhotoEditor {...editing} album={album} ops={ops} close={() => edit(undefined)} />}
  </section>
}

function AlbumDetail({ selected, ops, close, showQueue, onCreated, event }: {
  selected: { id: string; trigger: HTMLElement }
  ops: Ops; close: () => void; showQueue: () => void; onCreated: (id: string) => void; event: string
}) {
  const formId = useId()
  const [dirty, mark] = useState(false)
  const path = '/gallery/albums/' + selected.id
  const detail = useQuery<AlbumAdminRow & Position>(selected.id ? path + '?view=editorial' : undefined, ops.revision)
  const album = detail.data
  const editing = { ...ops, pending: ops.pending || Boolean(detail.refreshing) }
  return <GalleryDrawer title={selected.id ? (album?.title ?? 'Álbum') : 'Novo álbum'} trigger={selected.trigger} close={close}
    dirty={dirty} busy={ops.pending} closeLabel={selected.id ? 'Fechar' : 'Cancelar'}
    footer={!selected.id && <button type="submit" form={formId} className="primary" disabled={ops.pending}>Criar álbum</button>}>
    {!selected.id ? <MetadataForm type="album" path="/gallery/albums" eventId={event} ops={ops} changed={() => mark(true)} created={onCreated} formId={formId} /> : <>
      <QueryFeedback {...detail} />
      {album && <>
        <dl className="guest-detail-facts">
          <div><dt>Fotos visíveis para convidados</dt><dd>{album.visiblePhotoCount} de {album.photoCount}</dd></div>
          <div><dt>Estado</dt><dd>{album.published ? deliveryStatus(album) : 'Rascunho'}</dd></div>
          <div><dt>Tipo</dt><dd>{album.system ? 'Álbum sistêmico protegido' : 'Álbum editorial'}</dd></div>
        </dl>
        {album.system ? <div className="gallery-note">Álbum protegido dos convidados. <button type="button" onClick={showQueue}>Ver envios recebidos</button></div> : <>
          <div className="gallery-editor-section">
            <h3>Editar álbum</h3>
            <MetadataForm key={key(album)} type="album" path={path} target={album} ops={editing} changed={() => mark(true)} saved={() => mark(false)} />
          </div>
          <Photos key={album.id} album={album} ops={editing} />
        </>}
        <Controls key={'controls-' + key(album)} path={path} target={album} first={album.first} last={album.last}
          archived={close} ops={editing} />
      </>}
    </>}
  </GalleryDrawer>
}

function Audit({ revision }: { revision: number }) {
  const [show, setShow] = useState(false)
  const [offset, setOffset] = useState(0)
  const audit = useQuery<Page<GalleryAudit>>(show ? `/gallery/audit?limit=${pageSize}&offset=${offset}` : undefined, revision)
  return <details onToggle={event => setShow(event.currentTarget.open)}>
    <summary>Auditoria da galeria</summary>
    {show && <QueryFeedback {...audit} />}
    {audit.data && <>
      <ul className="cards">{audit.data.items.map(row => <li key={row.id}>
        <h4>{row.action}</h4><p>{row.result} · {dateLabel(row.occurredAt)}</p>
        <p>Ator {row.actor.slice(0, 16)} · Alvo {row.targetId}</p>
      </li>)}</ul>
      <Pagination offset={offset} hasMore={audit.data.hasMore} move={setOffset} />
    </>}
  </details>
}

function Albums({ event, ops, summary, open }: {
  event: string; ops: Ops; summary?: GalleryAdminSummary; open: (row: AlbumAdminRow, trigger: HTMLElement) => void
}) {
  const [offset, move] = useState(0)
  const [query, search] = useState('')
  const [filter, select] = useState('all')
  const params = new URLSearchParams({ view: 'editorial', eventId: event, limit: String(galleryPageSize), offset: String(offset) })
  if (query.trim()) params.set('q', query.trim())
  if (filter !== 'all') params.set('published', filter)
  const albums = useQuery<GalleryAdminPage<AlbumAdminRow>>('/gallery/albums?' + params, ops.revision)
  return <GallerySurface title="Álbuns da galeria" hint="Selecione um registro para abrir seu detalhe sem perder busca e filtros.">
    <GallerySearch label="Buscar álbum" value={query} change={value => { search(value); move(0) }} />
    <GuestStatusFilters values={[['all', 'Todos', summary?.albums], ['1', 'Publicado', summary?.publishedAlbums],
      ['0', 'Rascunho', summary && summary.albums - summary.publishedAlbums]]} active={filter} select={value => { select(value); move(0) }} />
    <QueryFeedback {...albums} />
    {albums.data && <>
      <GalleryTable columns={['Álbum', 'Fotos visíveis', 'Publicação', 'Ação']}>
        {albums.data.items.map(album => <tr key={album.id} role="row">
          <td data-label="Álbum" role="cell">{album.title}</td><td data-label="Fotos visíveis" role="cell">{album.visiblePhotoCount} de {album.photoCount}</td>
          <td data-label="Publicação" role="cell"><span className="guest-pill" data-state={album.published && album.visibility !== 'PRIVATE' ? 'ACTIVE' : 'FINALIZED'}>{album.published ? deliveryStatus(album) : 'Rascunho'}</span></td>
          <td data-label="Ação" role="cell"><button className="guest-small" type="button" onClick={event => open(album, event.currentTarget)}>Abrir álbum</button></td>
        </tr>)}
      </GalleryTable>
      {!albums.data.items.length && <p className="guest-empty">Nenhum registro encontrado. Ajuste a busca ou os filtros.</p>}
      <GalleryPager offset={offset} {...albums.data} move={move} />
    </>}
    <div className="gallery-secondary">
      <Audit revision={ops.revision} />
      <button disabled={ops.pending} onClick={() => void ops.run(async () => {
        const result = await (await request('/gallery/media/cleanup', 'POST', {})).json() as { pending: number }
        if (result.pending) throw new Error('media_cleanup_pending')
      }, 'Limpeza da galeria executada.')}>Repetir limpeza da galeria</button>
    </div>
  </GallerySurface>
}

const tabs = [['envios', 'Envios recebidos'], ['albuns', 'Álbuns e fotos'], ['ajustes', 'Apresentação']] as const
type Tab = (typeof tabs)[number][0]
const href = (tab: Tab) => '/galeria' + (tab === 'envios' ? '' : '?tab=' + tab)
function currentTab(): Tab {
  const value = new URLSearchParams(location.search).get('tab')
  return value === 'albuns' || value === 'ajustes' ? value : 'envios'
}

export function GalleryAdmin({ events, notice, ...ops }: Ops & { events: EventOption[]; notice?: ReactNode }) {
  const [selectedEvent, selectEvent] = useState('')
  const [tab, setTab] = useState(currentTab)
  const [selected, open] = useState<{ id: string; trigger: HTMLElement }>()
  const event = selectedEvent || events[0]?.id
  const summary = useQuery<GalleryAdminSummary>(event ? '/gallery/summary?eventId=' + encodeURIComponent(event) : undefined, ops.revision)
  const stats = summary.data

  useEffect(() => {
    const restore = () => {
      if (location.pathname === '/galeria') { setTab(currentTab()); open(undefined) }
    }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])

  function navigate(next: Tab) {
    if (next === tab) return
    window.history.pushState(null, '', href(next))
    setTab(next)
    open(undefined)
  }

  return <div className="guests-workspace gallery-workspace">
    <div className="guest-title-actions"><p className="guest-muted">Gerencie álbuns e revise fotos enviadas sem misturar edição e moderação.</p>
      <button type="button" className="primary" disabled={!event || ops.pending} onClick={action => {
        if (tab === 'envios') navigate('albuns')
        else open({ id: '', trigger: action.currentTarget })
      }}>{tab === 'envios' ? 'Ver álbuns' : '+ Novo álbum'}</button>
    </div>
    {notice}
    <div className="guest-context gallery-context">
      {event ? <div className="gallery-event"><label htmlFor="gallery-event">Evento da galeria</label>
        <select id="gallery-event" value={event} disabled={ops.pending} onChange={change => { selectEvent(change.target.value); open(undefined) }}>
        {events.map(item => <option key={item.id} value={item.id}>{dateLabel(item.deadline)} · {item.id}</option>)}
      </select></div> : <p>Configure um evento para gerenciar a galeria.</p>}
      {import.meta.env.MODE === 'demo-local' && <span className="guest-pill">Dados fictícios</span>}
    </div>
    <nav className="guest-tabs" aria-label="Subáreas da Galeria">
      {tabs.map(([key, label]) => <a key={key} href={href(key)} aria-current={key === tab ? 'page' : undefined} onClick={action => {
        if (action.button || action.ctrlKey || action.metaKey || action.altKey || action.shiftKey) return
        action.preventDefault()
        if (!ops.pending) navigate(key)
      }}>{label}</a>)}
    </nav>
    {summary.error && <p role="alert">{summary.error}</p>}
    {stats && <GuestMetrics stats={[
      ['Álbuns', stats.albums], ['Fotos enviadas', stats.submissions.all],
      ['Aguardando revisão', stats.submissions.PENDING_REVIEW], ['Publicadas', stats.publicSubmissions],
    ]} />}
    {event && <>
      {tab === 'envios' && <GuestPhotoQueue key={event} event={event} ops={ops} summary={stats} />}
      {tab === 'albuns' && <Albums key={event} event={event} ops={ops} summary={stats}
        open={(album, trigger) => open({ id: album.id, trigger })} />}
      {tab === 'ajustes' && <GalleryLayoutAdmin key={event} event={event} ops={ops} />}
      {selected && <AlbumDetail key={selected.id} selected={selected} event={event} ops={ops} close={() => open(undefined)}
        showQueue={() => navigate('envios')} onCreated={id => {
          navigate('albuns')
          open({ id, trigger: selected.trigger })
        }} />}
    </>}
  </div>
}
