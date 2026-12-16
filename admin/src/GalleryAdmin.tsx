import { useEffect, useState, type ReactNode } from 'react'
import type { EventOption, Page } from '../../shared/admin'
import type { AlbumAdminRow } from '../../shared/gallery'
import type { GalleryAdminSummary } from '../../shared/guestPhotos'
import { request } from './api'
import { dateLabel, pageSize, Pagination, QueryFeedback, useQuery } from './components'
import { GuestPhotoQueue } from './GuestPhotoQueue'
import { GuestMetrics } from './GuestPresentation'
import { GallerySearch, GallerySurface, GalleryTable } from './GalleryPresentation'
import { GalleryLayoutAdmin } from './GalleryLayoutAdmin'
import { GalleryAlbumEditor, GalleryAlbumTabs, GalleryPhotoList, loadGalleryOptions, type GalleryOps } from './GalleryInventory'
import './gallery-admin.css'

const tabs = [['albuns','▤','Álbuns'], ['fotos','▧','Fotos do álbum'], ['envios','⇧','Envios recebidos'], ['ajustes','▷','Apresentação']] as const
type Tab = (typeof tabs)[number][0]
const href = (tab: Tab) => '/galeria' + (tab === 'envios' ? '' : '?tab=' + tab)
const loadAlbums = loadGalleryOptions<AlbumAdminRow>

function activeTab(): Tab {
  return tabs.find(([key]) => key === new URLSearchParams(location.search).get('tab'))?.[0] ?? 'envios'
}

type GalleryAudit = { id: number; action: string; targetId: string; actor: string; occurredAt: number; result: string }

function Audit({ ops }: { ops: GalleryOps }) {
  const [show, setShow] = useState(false)
  const [offset, setOffset] = useState(0)
  const audit = useQuery<Page<GalleryAudit>>(show ? `/gallery/audit?limit=${pageSize}&offset=${offset}` : undefined, ops.revision)
  return <div className="gallery-secondary"><details onToggle={event => setShow(event.currentTarget.open)}>
    <summary>Auditoria da galeria</summary>
    {show && <QueryFeedback {...audit} />}
    {show && audit.data && <>
      <ul className="cards">{audit.data.items.map(row => <li key={row.id}>
        <h4>{row.action}</h4><p>{row.result} · {dateLabel(row.occurredAt)}</p>
        <p>Ator {row.actor.slice(0, 16)} · Alvo {row.targetId}</p>
      </li>)}</ul>
      <Pagination offset={offset} hasMore={audit.data.hasMore} move={setOffset} />
    </>}
  </details><button type="button" disabled={ops.pending} onClick={() => void ops.run(async () => {
    const result = await (await request('/gallery/media/cleanup', 'POST', {})).json() as { pending: number }
    if (result.pending) throw new Error('media_cleanup_pending')
  }, 'Limpeza da galeria executada.')}>Repetir limpeza da galeria</button></div>
}

function AlbumControls({ album, ops }: { album: AlbumAdminRow; ops: GalleryOps }) {
  const path = '/gallery/albums/' + album.id
  const update = (action: string, body: object) => ops.run(async () => {
    await request(path + action, 'POST', { version: album.version, ...body })
  }, 'Álbum atualizado.')
  const label = album.published ? 'Despublicar álbum' : 'Publicar álbum'
  return <div className="guest-row-actions">
    {album.system && !album.published && <button type="button" className="guest-small" disabled={ops.pending}
      onClick={() => ops.confirm('Alterar privacidade do álbum?', 'A publicação continua sendo uma decisão separada.',
        async () => { await update('/visibility', { visibility: album.visibility === 'PRIVATE' ? 'INVITED' : 'PRIVATE' }) })}>
      {album.visibility === 'PRIVATE' ? 'Permitir convidados' : 'Tornar privado'}</button>}
    <button type="button" className="guest-small" disabled={ops.pending || Boolean(album.system && !album.published && album.visibility === 'PRIVATE')}
      onClick={() => ops.confirm(label + '?', 'A exibição segue a privacidade do álbum e de cada foto.',
        async () => { await update('/publication', { published: !album.published }) })}>{label}</button>
  </div>
}

export function GalleryAdmin({ events, notice, ...ops }: GalleryOps & { events: EventOption[]; notice?: ReactNode }) {
  const [selectedEvent, selectEvent] = useState('')
  const [tab, setTab] = useState(activeTab)
  const [selectedAlbum, pickAlbum] = useState('')
  const [edit, editAlbum] = useState<{ id?: string }>()
  const [upload, showUpload] = useState(false)
  const [albumSearch, filterAlbums] = useState('')
  const event = selectedEvent || events[0]?.id
  const summary = useQuery<GalleryAdminSummary>(event ? '/gallery/summary?eventId=' + encodeURIComponent(event) : undefined, ops.revision)
  const albumQuery = useQuery(event && (tab === 'albuns' || tab === 'fotos' || edit)
    ? '/gallery/albums?view=editorial&eventId=' + encodeURIComponent(event) : undefined, ops.revision, loadAlbums)
  const stats = summary.data
  const albums = albumQuery.data ?? []
  const album = albums.find(item => item.id === selectedAlbum) ?? albums.find(item => !item.system) ?? albums[0]
  const editingAlbum = edit?.id ? albums.find(item => item.id === edit.id) : undefined
  const galleryOps = { ...ops, pending: ops.pending || Boolean(albumQuery.refreshing) }

  useEffect(() => {
    const restore = () => {
      if (location.pathname === '/galeria') { setTab(activeTab()); editAlbum(undefined); showUpload(false) }
    }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])

  function navigate(next: Tab) {
    if (next !== tab) window.history.pushState(null, '', href(next))
    setTab(next)
    editAlbum(undefined)
    showUpload(false)
  }

  function showPhotos(id: string) { pickAlbum(id); navigate('fotos') }

  return <div className="guests-workspace gallery-workspace">
    <div className="guest-title-actions"><p className="guest-muted">Gerencie os álbuns, organize as fotos e controle a publicação para os convidados.</p>
      {tab === 'envios' && <button type="button" className="primary" disabled={!event || ops.pending}
        onClick={() => navigate('albuns')}>Ver álbuns</button>}
    </div>
    {notice}
    <div className="guest-context gallery-context">
      {event ? <div className="gallery-event"><label htmlFor="gallery-event">Evento da galeria</label>
        <select id="gallery-event" value={event} disabled={ops.pending} onChange={change => {
          selectEvent(change.target.value); pickAlbum(''); editAlbum(undefined); showUpload(false)
          filterAlbums('')
        }}>
          {events.map(item => <option key={item.id} value={item.id}>
            {item.eventAt === null ? 'Data do casamento a definir' : dateLabel(item.eventAt, item.timeZone)} · {item.id}
          </option>)}
        </select></div> : <p>Configure um evento para gerenciar a galeria.</p>}
      {import.meta.env.MODE === 'demo-local' && <span className="guest-pill">Dados fictícios</span>}
    </div>
    <nav className="guest-tabs" aria-label="Subáreas da Galeria">
      {tabs.map(([key, icon, label]) => <a key={key} href={href(key)} aria-current={key === tab ? 'page' : undefined} onClick={action => {
        if (action.button || action.ctrlKey || action.metaKey || action.altKey || action.shiftKey) return
        action.preventDefault()
        if (!ops.pending) navigate(key)
      }}><span aria-hidden="true">{icon} </span>{label}</a>)}
    </nav>
    {tab === 'envios' && summary.error && <p role="alert">{summary.error}</p>}
    {tab === 'envios' && stats && <GuestMetrics stats={[
      ['Álbuns', stats.albums], ['Fotos enviadas', stats.submissions.all],
      ['Aguardando revisão', stats.submissions.PENDING_REVIEW], ['Publicadas', stats.publicSubmissions],
    ]} />}
    {event && <>
      {tab === 'envios' && <GuestPhotoQueue key={event} event={event} ops={ops} summary={stats} />}
      {tab === 'ajustes' && <GalleryLayoutAdmin key={event} event={event} ops={ops} />}
      {(tab === 'fotos' || tab === 'albuns') && <>
        <QueryFeedback {...albumQuery} />
        {edit && (!edit.id || editingAlbum) ? <GalleryAlbumEditor key={edit.id ?? 'new'} event={event} album={editingAlbum} albums={albums}
          ops={galleryOps} saved={showPhotos} close={() => editAlbum(undefined)} /> : <>
          <header className="gallery-inline-heading gallery-inventory-title"><div>
            <h2>Álbuns da galeria</h2><p>Selecione um álbum para editar, ordenar e publicar suas fotos.</p></div>
            <div className="guest-row-actions">
              <button type="button" onClick={() => { navigate('albuns'); editAlbum({}) }} disabled={galleryOps.pending}>+ Novo álbum</button>
              <button type="button" className="primary" disabled={!album || Boolean(album.system) || galleryOps.pending}
                onClick={() => { if (album) { showPhotos(album.id); showUpload(true) } }}>⇧ Adicionar fotos</button>
            </div>
          </header>
          {tab === 'albuns' && <GallerySurface title="Álbuns" hint="A publicação e a privacidade determinam quais fotos ficam disponíveis.">
            <GalleryAlbumTabs albums={albums} album={album} select={showPhotos} />
            <GallerySearch label="Buscar álbum" value={albumSearch} change={filterAlbums} />
            <GalleryTable columns={['Álbum','Fotos visíveis','Publicação','Ações']}>
              {albums.filter(item => item.title.toLocaleLowerCase('pt-BR').includes(albumSearch.trim().toLocaleLowerCase('pt-BR'))).map(item => <tr key={item.id}>
                <td data-label="Álbum">{item.title}</td><td data-label="Fotos visíveis">{item.visiblePhotoCount} de {item.photoCount}</td>
                <td data-label="Publicação">{item.published ? (item.visibility === 'PRIVATE' ? 'Publicado · privado' : 'Publicado') : 'Não publicado'}</td>
                <td data-label="Ações"><div className="guest-row-actions">
                  <button type="button" className="guest-small" onClick={() => showPhotos(item.id)}>Abrir álbum</button>
                  {!item.system && <button type="button" className="guest-small" disabled={galleryOps.pending}
                    onClick={() => editAlbum({ id: item.id })}>Editar álbum</button>}
                  <AlbumControls album={item} ops={galleryOps} />
                </div></td>
              </tr>)}
            </GalleryTable>
            {albumQuery.data && !albums.length && <p className="guest-empty">Nenhum álbum cadastrado.</p>}
            <Audit ops={ops} />
          </GallerySurface>}
          {tab === 'fotos' && album && <GalleryPhotoList key={album.id} album={album} albums={albums} ops={galleryOps}
            upload={upload} closeUpload={() => showUpload(false)} editAlbum={() => editAlbum({ id: album.id })}
            goAlbums={() => navigate('albuns')} goQueue={() => navigate('envios')} select={showPhotos} />}
        </>}
      </>}
    </>}
  </div>
}
