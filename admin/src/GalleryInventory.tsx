import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ADMIN_GALLERY_API, type AlbumAdminRow, type GalleryAdminPage, type GalleryPosition,
  type PhotoAdmin, visibilityLabels } from '../../shared/gallery'
import { get, request } from './api'
import { QueryFeedback, useQuery } from './components'
import type { Confirm, Run } from './forms'
import { GuestMetrics } from './GuestPresentation'
import { GalleryDrawer, GalleryPager, GallerySearch, GalleryTable, galleryPageSize } from './GalleryPresentation'
import { GalleryPositionPicker, GalleryUpload } from './GalleryUpload'
import { normalizedImage } from './normalize-image'

export type GalleryOps = { revision: number; pending: boolean; run: Run; confirm: Confirm }
type OrderedPage<T> = { items: T[]; hasMore: boolean }
const albumPath = (id: string) => '/gallery/albums/' + id
const photoPath = (id: string) => '/gallery/items/' + id
const mediaPath = (id: string) => ADMIN_GALLERY_API + '/media/' + id

export async function loadGalleryOptions<T>(path: string, signal?: AbortSignal): Promise<T[]> {
  const result: T[] = []
  for (let offset = 0; offset <= 10000; offset += 50) {
    const next = await get<OrderedPage<T>>(`${path}${path.includes('?') ? '&' : '?'}limit=50&offset=${offset}`, signal)
    result.push(...next.items)
    if (!next.hasMore) return result
  }
  return result
}

const photoOptions = loadGalleryOptions<PhotoAdmin>
const isEditorial = (album: AlbumAdminRow) => !album.system
const unpublishOnMove = 'O álbum de destino ampliaria a audiência da foto. Ela será movida como não publicada e precisará de nova publicação.'

function expandsAudience(photo: PhotoAdmin, albums: AlbumAdminRow[], destination: string, privacy: string = photo.visibility) {
  const albumAllowsGuests = (id: string) => albums.some(album => album.id === id && album.published && album.visibility !== 'PRIVATE')
  return photo.published && destination !== photo.albumId && privacy !== 'PRIVATE' && albumAllowsGuests(destination)
    && (photo.visibility === 'PRIVATE' || !albumAllowsGuests(photo.albumId))
}

function Thumbnail({ mediaId }: { mediaId?: string | null }) {
  const [failed, fail] = useState(false)
  return <span className="gallery-tile" aria-hidden="true">{mediaId && !failed
    ? <img src={mediaPath(mediaId)} alt="" loading="lazy" decoding="async" onError={() => fail(true)} /> : '▧'}</span>
}

function EditorHeading({ title, hint, close, children }: { title: string; hint?: string; close?: () => void; children?: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  return <header className="guest-surface-head gallery-inline-heading">
    <div><h2 ref={heading} tabIndex={-1}>{title}</h2>{hint && <p>{hint}</p>}</div>
    <div className="guest-row-actions">{close && <button type="button" onClick={close}>Voltar para a galeria</button>}{children}</div>
  </header>
}

function Privacy({ value, change, label, legacy }: { value: string; change: (value: string) => void; label: string; legacy: boolean }) {
  return <label className="field">{label}<select value={value} onChange={event => change(event.target.value)}>
    <option value="PRIVATE">Privada · somente administração</option><option value="INVITED">Convidados · requer convite</option>
    {legacy && <option value="PUBLIC">Convidados · configuração legada</option>}
  </select></label>
}

function publication(ops: GalleryOps, path: string, target: AlbumAdminRow | PhotoAdmin) {
  const label = target.published ? 'Despublicar' : 'Publicar'
  ops.confirm(label + '?', target.published ? 'O conteúdo sairá da galeria dos convidados.'
    : 'A exibição segue a privacidade da foto e do álbum. O acesso dos convidados exige convite válido.', async () => {
    await ops.run(async () => { await request(path + '/publication', 'POST', { version: target.version, published: !target.published }) },
      target.published ? 'Conteúdo despublicado.' : 'Publicação atualizada.')
  })
}

function archive(ops: GalleryOps, path: string, version: number, isAlbum: boolean, close?: () => void) {
  ops.confirm(isAlbum ? 'Excluir álbum?' : 'Excluir foto?',
    isAlbum ? 'O álbum e suas fotos sairão da galeria.' : 'A foto sairá da galeria e o arquivo será retirado de circulação.', async () => {
      if (await ops.run(async () => { await request(path, 'DELETE', { version }) }, 'Registro excluído.')) close?.()
    })
}

export function GalleryAlbumEditor({ event, album, albums, ops, close, saved }: {
  event: string; album?: AlbumAdminRow; albums: AlbumAdminRow[]; ops: GalleryOps; close: () => void; saved: (id: string) => void
}) {
  const [title, setTitle] = useState(album?.title ?? '')
  const [privacy, setPrivacy] = useState<string>(album?.visibility ?? 'PRIVATE')
  const [position, setPosition] = useState<GalleryPosition | null>(null)
  const options = albums.filter(entry => entry.id !== album?.id)
  const ordered: { id: string; title: string; coverMediaId?: string | null }[] = [...options]
  const index = position ? options.findIndex(entry => entry.id === position.reference) + Number(position.side === 'after')
    : album ? albums.findIndex(entry => entry.id === album.id) : options.length
  ordered.splice(Math.max(0, index), 0, { id: album?.id ?? '', title: title.trim() || 'Novo álbum', coverMediaId: album?.coverMediaId })

  async function submit(eventAction: FormEvent<HTMLFormElement>) {
    eventAction.preventDefault()
    const fields = new FormData(eventAction.currentTarget)
    const data = { title, description: fields.get('description') }
    let id = album?.id ?? ''
    const ok = await ops.run(async () => {
      if (album) await request(albumPath(album.id), 'PATCH', { ...data, version: album.version, privacy, ...(position && { position }) })
      else id = (await (await request('/gallery/albums', 'POST', { ...data, eventId: event, position })).json() as { id: string }).id
    }, album ? 'Álbum atualizado.' : 'Álbum criado como privado e não publicado.')
    if (ok) saved(id)
  }

  return <section className="guest-surface" aria-label={album ? 'Editar álbum' : 'Novo álbum'}>
    <EditorHeading title={album ? 'Editar álbum' : 'Novo álbum'} close={close} />
    <form className="gallery-editor-form" onSubmit={event => void submit(event)}>
      <fieldset disabled={ops.pending}>
        <div className="gallery-editor-columns">
          <section><label className="field">Título do álbum<input required maxLength={120} value={title} onChange={event => setTitle(event.target.value)} /></label>
            <label className="field">Descrição do álbum<textarea name="description" maxLength={800} rows={4} defaultValue={album?.description} /></label>
            {album && <Privacy label="Privacidade do álbum" value={privacy} change={setPrivacy} legacy={album.visibility === 'PUBLIC'} />}
          </section>
          <section><GalleryPositionPicker label="Posicionar álbum" options={options} position={position}
            change={setPosition} endLabel={album ? 'Manter posição atual' : 'No fim da lista'} />
            <div className="gallery-order-note"><strong>Ordem atual dos álbuns</strong>
              <ol>{albums.map(entry => <li key={entry.id}>{entry.title}{album?.id === entry.id ? ' (este álbum)' : ''}</li>)}</ol></div>
          </section>
        </div>
        <section className="gallery-order-preview"><h3>Prévia da posição na galeria</h3>
          <ul>{ordered.map(entry => <li key={entry.id} data-current={entry.id === (album?.id ?? '')}>
            <Thumbnail key={entry.coverMediaId} mediaId={entry.coverMediaId} />{entry.title}
          </li>)}</ul>
        </section>
        <div className="guest-row-actions gallery-editor-actions">
          <button type="button" onClick={close}>Cancelar</button>
          <button type="submit" className="primary">Salvar álbum</button>
          {album && <><button type="button" onClick={() => publication(ops, albumPath(album.id), album)}>
            {album.published ? 'Despublicar' : 'Publicar'}</button>
            <button type="button" className="guest-danger" onClick={() => archive(ops, albumPath(album.id), album.version, true, close)}>Excluir álbum</button></>}
        </div>
      </fieldset>
    </form>
  </section>
}

function PhotoImage({ photo, ops }: { photo: PhotoAdmin; ops: GalleryOps }) {
  const path = photoPath(photo.id) + '/image'
  function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const file = new FormData(event.currentTarget).get('file')
    if (!(file instanceof File)) return
    const save = async () => { await ops.run(async () => {
      const body = await normalizedImage(file)
      const response = await fetch(ADMIN_GALLERY_API + '/items/' + photo.id + '/image', {
        method: 'PUT', body, headers: { 'Content-Type': 'image/png', 'If-Match': String(photo.version) },
        cache: 'no-store', mode: 'same-origin', credentials: 'same-origin', redirect: 'error', referrerPolicy: 'origin',
      })
      if (!response.ok) {
        const result = await response.json().catch(() => ({})) as { error?: string }
        throw new Error(result.error === 'invalid_image' ? 'invalid_gallery_image' : result.error)
      }
    }, 'Imagem salva e despublicada.') }
    if (photo.mediaId) ops.confirm('Substituir imagem?', 'A foto ficará despublicada até nova aprovação.', save)
    else void save()
  }
  return <aside className="gallery-photo-editor-media">
    {photo.mediaId ? <img src={mediaPath(photo.mediaId)} alt={photo.alt} /> : <p>Imagem indisponível.</p>}
    <form onSubmit={upload}><fieldset disabled={ops.pending}>
      <label className="field">Arquivo de imagem<input name="file" type="file" required accept="image/png,image/jpeg,image/webp" /></label>
      <button type="submit">{photo.mediaId ? 'Substituir imagem' : 'Enviar imagem'}</button>
    </fieldset></form>
    {photo.mediaId && <><a className="gallery-download" href={mediaPath(photo.mediaId)} download>Baixar imagem</a>
      <button type="button" className="guest-danger" disabled={ops.pending} onClick={() => ops.confirm('Remover imagem?',
        'A foto será despublicada.', async () => { await ops.run(async () => {
          await request(path, 'DELETE', { version: photo.version })
        }, 'Imagem retirada.') })}>Remover imagem</button></>}
  </aside>
}

function PhotoEditor({ photo, albums, ops, close, saved }: {
  photo: PhotoAdmin; albums: AlbumAdminRow[]; ops: GalleryOps
  close: () => void; saved: (album: string) => void
}) {
  const [destination, setDestination] = useState(photo.albumId)
  const [privacy, setPrivacy] = useState<string>(photo.visibility)
  const [position, setPosition] = useState<GalleryPosition | null>(null)
  const references = useQuery(destination ? albumPath(destination) + '/items' : undefined, ops.revision, photoOptions)
  const options = references.data?.filter(item => item.id !== photo.id) ?? []
  const changedAlbum = destination !== photo.albumId
  const path = photoPath(photo.id)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const confirmUnpublish = expandsAudience(photo, albums, destination, privacy)
    const save = async () => {
      const stored = await ops.run(async () => {
        await request(path, 'PATCH', { version: photo.version, title: fields.get('title'), label: fields.get('label'),
          caption: fields.get('caption'), alt: fields.get('alt'), albumId: destination, privacy, ...(position && { position }),
          ...(confirmUnpublish && { confirmUnpublish }) })
      }, 'Foto atualizada.')
      if (stored) saved(destination)
    }
    if (changedAlbum) ops.confirm('Mover foto para outro álbum?', confirmUnpublish ? unpublishOnMove
      : 'O status de publicação será preservado. A exibição seguirá a privacidade da foto e do álbum de destino.', save)
    else void save()
  }
  return <section className="guest-surface" aria-label="Editar foto">
    <EditorHeading title="Editar foto" hint="Atualize as informações, a organização e a publicação desta foto." close={close} />
    <div className="gallery-photo-editor">
      <PhotoImage photo={photo} ops={ops} />
      <form onSubmit={submit}><fieldset disabled={ops.pending}>
        <h3>Informações da foto</h3>
        <div className="gallery-editor-columns">
          <label className="field">Título da foto<input name="title" required maxLength={120} defaultValue={photo.title} /></label>
          <label className="field">Rótulo da foto<input name="label" required maxLength={120} defaultValue={photo.label} /></label>
          <label className="field">Legenda (opcional)<textarea name="caption" maxLength={500} defaultValue={photo.caption} /></label>
          <label className="field">Texto alternativo (opcional)<input name="alt" maxLength={160} defaultValue={photo.alt === photo.title ? '' : photo.alt} /></label>
        </div>
        <h3>Organização e exibição</h3>
        <div className="gallery-editor-columns">
          <label className="field">Álbum<select value={destination} onChange={event => { setDestination(event.target.value); setPosition(null) }}>
            {albums.filter(isEditorial).map(album => <option key={album.id} value={album.id}>{album.title}</option>)}
          </select></label>
          <Privacy label="Privacidade da foto" value={privacy} change={setPrivacy} legacy={photo.visibility === 'PUBLIC'} />
        </div>
        <p>Publicação no site · <strong>{photo.published ? 'Publicada' : 'Não publicada'}</strong></p>
        {references.error && <p role="alert">{references.error}</p>}
        <GalleryPositionPicker label="Ordem da foto" options={options} position={position} change={setPosition}
          endLabel={changedAlbum ? 'No fim do álbum de destino' : 'Manter posição atual'} />
        <div className="guest-row-actions gallery-editor-actions">
          <button className="primary" type="submit">Salvar alterações</button>
          <button type="button" disabled={!photo.mediaId} onClick={() => publication(ops, path, photo)}>{photo.published ? 'Despublicar' : 'Publicar'}</button>
          <button type="button" className="guest-danger" onClick={() => archive(ops, path, photo.version, false, close)}>Excluir foto</button>
          <button type="button" onClick={close}>Cancelar</button>
        </div>
      </fieldset></form>
    </div>
  </section>
}

export function GalleryAlbumTabs({ albums, album, select }: {
  albums: AlbumAdminRow[]; album?: AlbumAdminRow; select: (id: string) => void
}) {
  return <nav className="guest-status-filters gallery-album-tabs" aria-label="Álbuns">
    {albums.map(entry => <button type="button" key={entry.id} aria-pressed={album?.id === entry.id} onClick={() => select(entry.id)}>
      {entry.title} <span>{entry.photoCount}</span>
    </button>)}
  </nav>
}

function MovePhoto({ photo, albums, ops, trigger, close, moved }: {
  photo: PhotoAdmin; albums: AlbumAdminRow[]; ops: GalleryOps; trigger: HTMLElement; close: () => void; moved: (album: string) => void
}) {
  const [destination, choose] = useState('')
  const [position, setPosition] = useState<GalleryPosition | null>(null)
  const photos = useQuery(destination ? albumPath(destination) + '/items' : undefined, ops.revision, photoOptions)
  return <GalleryDrawer title="Mover foto para outro álbum" close={close} trigger={trigger} busy={ops.pending}>
    <p>A exibição depende da privacidade da foto e do álbum de destino. Uma foto movida para uma audiência maior precisará de nova publicação.</p>
    <form onSubmit={event => {
      event.preventDefault()
      if (!destination) return
      const confirmUnpublish = expandsAudience(photo, albums, destination)
      const move = async () => {
        const saved = await ops.run(async () => { await request(photoPath(photo.id) + '/position', 'POST',
          { version: photo.version, albumId: destination, position, ...(confirmUnpublish && { confirmUnpublish }) }) }, 'Foto movida.')
        if (saved) moved(destination)
      }
      if (confirmUnpublish) ops.confirm('Mover foto como não publicada?', unpublishOnMove, move)
      else void move()
    }}><fieldset disabled={ops.pending}>
      <label className="field">Álbum de destino<select required value={destination} onChange={event => { choose(event.target.value); setPosition(null) }}>
        <option value="">Selecione um álbum…</option>
        {albums.filter(album => !album.system && album.id !== photo.albumId)
          .map(album => <option key={album.id} value={album.id}>{album.title}</option>)}
      </select></label>
      <GalleryPositionPicker label="Posição no destino" options={photos.data ?? []} position={position} change={setPosition} endLabel="No fim do álbum" />
      <button type="submit" className="primary" disabled={!destination}>Mover foto</button>
    </fieldset></form>
  </GalleryDrawer>
}

export function GalleryPhotoList({ album, albums, ops, upload, closeUpload, editAlbum, goAlbums, goQueue, select }: {
  album: AlbumAdminRow; albums: AlbumAdminRow[]; ops: GalleryOps; upload: boolean; closeUpload: () => void
  editAlbum: () => void; goAlbums: () => void; goQueue: () => void; select: (id: string) => void
}) {
  const [query, search] = useState('')
  const [status, filterStatus] = useState('')
  const [privacy, filterPrivacy] = useState('')
  const [offset, page] = useState(0)
  const [dragging, drag] = useState<string>()
  const [editor, edit] = useState<string>()
  const [moving, setMoving] = useState<{ photo: PhotoAdmin; trigger: HTMLElement }>()
  const system = Boolean(album.system)
  const photosPath = albumPath(album.id) + '/items'
  const params = new URLSearchParams({ view: 'editorial', limit: String(galleryPageSize), offset: String(offset) })
  if (query.trim()) params.set('q', query.trim())
  if (status) params.set('published', status)
  if (privacy) params.set('privacy', privacy)
  const photos = useQuery<GalleryAdminPage<PhotoAdmin>>(system || editor ? undefined : photosPath + '?' + params, ops.revision)
  const references = useQuery(upload && !system ? photosPath : undefined, ops.revision, photoOptions)
  const detail = useQuery<PhotoAdmin>(editor ? photoPath(editor) : undefined, ops.revision)
  const rows = photos.data?.items ?? []
  const unfiltered = !query.trim() && !status && !privacy
  const busy = ops.pending || Boolean(photos.refreshing)
  useEffect(() => {
    if (offset && photos.data && offset >= photos.data.total) page(Math.max(0, offset - galleryPageSize))
  }, [offset, photos.data])

  function move(photo: PhotoAdmin, reference: PhotoAdmin, side: GalleryPosition['side']) {
    if (busy || photo.id === reference.id) return
    void ops.run(async () => { await request(photoPath(photo.id) + '/position', 'POST', {
      version: photo.version, albumId: album.id, position: { reference: reference.id, side },
    }) }, 'Ordem das fotos atualizada.')
  }

  if (editor) return <>
    <QueryFeedback {...detail} />
    {detail.data && <PhotoEditor key={detail.data.id + '-' + detail.data.version} photo={detail.data} albums={albums}
      ops={{ ...ops, pending: ops.pending || Boolean(detail.refreshing) }}
      close={() => edit(undefined)} saved={destination => { edit(undefined); select(destination) }} />}
  </>

  return <>
    <section className="guest-surface gallery-selected-album" aria-label="Álbum selecionado">
      <div><strong>{album.title}</strong><p>{album.description}</p>
        <span className="guest-muted">{album.visiblePhotoCount} de {album.photoCount} fotos visíveis para convidados</span></div>
      <div className="guest-row-actions">
        {!system && <button type="button" disabled={ops.pending} onClick={editAlbum}>Editar álbum</button>}
        <button type="button" disabled={ops.pending} onClick={goAlbums}>Voltar aos álbuns</button>
      </div>
    </section>
    {upload && !system && <GalleryUpload album={album.id} referenceOptions={references.data ?? []} run={ops.run} pending={ops.pending} close={closeUpload} />}
    {!system && <GuestMetrics stats={[
      ['Fotos no álbum', album.photoCount], ['Publicadas', album.publishedPhotoCount],
      ['Não publicadas', album.photoCount - album.publishedPhotoCount], ['Visíveis para convidados', album.visiblePhotoCount],
    ]} />}
    <section className="guest-surface gallery-photo-inventory" aria-label="Fotos do álbum">
      <header className="guest-surface-head"><h2>Fotos do álbum: {album.title}</h2></header>
      <GalleryAlbumTabs albums={albums} album={album} select={select} />
      {system ? <div className="gallery-secondary"><p>Gerencie as fotos deste álbum pela fila de moderação.</p>
        <button type="button" onClick={goQueue}>Ver envios recebidos</button></div> : <>
        <div className="gallery-photo-filters">
          <GallerySearch label="Buscar foto" value={query} change={value => { search(value); page(0) }} />
          <label>Status <select value={status} onChange={event => { filterStatus(event.target.value); page(0) }}>
            <option value="">Todos</option><option value="1">Publicadas</option><option value="0">Não publicadas</option>
          </select></label>
          <label>Privacidade <select value={privacy} onChange={event => { filterPrivacy(event.target.value); page(0) }}>
            <option value="">Todas</option><option value="0">Privadas</option><option value="1">Convidados</option>
          </select></label>
        </div>
        <QueryFeedback {...photos} />
        {photos.data && <>
          <GalleryTable columns={['Ordem','Foto','Título / rótulo','Publicação','Privacidade','Ações']}>
            {rows.map((photo,index) => <tr key={photo.id} role="row" data-dragging={dragging === photo.id}
              onDragOver={event => {
                if (unfiltered && !busy && dragging) { event.preventDefault(); event.dataTransfer.dropEffect = 'move' }
              }}
              onDrop={event => {
                event.preventDefault()
                const id = event.dataTransfer.getData('text/plain')
                const from = rows.findIndex(entry => entry.id === id)
                drag(undefined)
                if (unfiltered && from >= 0 && from !== index) move(rows[from], photo, from < index ? 'after' : 'before')
              }}>
              <td role="cell" data-label="Ordem"><span draggable={unfiltered && !busy} className="gallery-drag-handle" onDragEnd={() => drag(undefined)}
                onDragStart={event => { event.dataTransfer.setData('text/plain', photo.id); event.dataTransfer.effectAllowed = 'move'; drag(photo.id) }}
                aria-hidden="true">⠿ </span>{unfiltered ? offset + index + 1 : '—'}</td>
              <td role="cell" data-label="Foto"><Thumbnail key={photo.mediaId} mediaId={photo.mediaId} /></td>
              <td role="cell" data-label="Título / rótulo"><div><strong>{photo.title}</strong><br /><small>{photo.label}</small></div></td>
              <td role="cell" data-label="Publicação"><span className="guest-pill" data-state={photo.published ? 'ACTIVE' : 'PENDING'}>
                {photo.published ? 'Publicada' : 'Não publicada'}</span></td>
              <td role="cell" data-label="Privacidade"><span className="guest-pill">{visibilityLabels[photo.visibility]}</span></td>
              <td role="cell" data-label="Ações"><div className="guest-row-actions">
                <button type="button" className="guest-small" disabled={busy} onClick={() => edit(photo.id)}>Editar foto</button>
                <button type="button" className="guest-small" disabled={busy || !photo.mediaId} onClick={() => publication(ops, photoPath(photo.id), photo)}>
                  {photo.published ? 'Despublicar' : 'Publicar'}</button>
                <button type="button" className="guest-small" disabled={busy || !albums.some(item => !item.system && item.id !== album.id)}
                  onClick={event => setMoving({ photo, trigger: event.currentTarget })}>Mover</button>
                <button type="button" className="guest-small guest-danger" disabled={busy} onClick={() => archive(ops, photoPath(photo.id), photo.version, false)}>Excluir</button>
                {unfiltered && <>
                  <button type="button" className="guest-small" aria-label={`Subir ${photo.title}`} disabled={busy || !index}
                    onClick={() => move(photo, rows[index - 1], 'before')}>↑</button>
                  <button type="button" className="guest-small" aria-label={`Descer ${photo.title}`} disabled={busy || index + 1 >= rows.length}
                    onClick={() => move(photo, rows[index + 1], 'after')}>↓</button>
                </>}
              </div></td>
            </tr>)}
          </GalleryTable>
          {!rows.length && <p className="guest-empty">Nenhuma foto encontrada.</p>}
          <GalleryPager offset={offset} {...photos.data} move={page} />
        </>}
      </>}
    </section>
    {moving && <MovePhoto {...moving} albums={albums} ops={ops} close={() => setMoving(undefined)}
      moved={destination => { setMoving(undefined); select(destination) }} />}
  </>
}
