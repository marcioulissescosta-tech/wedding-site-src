import { useId, useState, type FormEvent } from 'react'
import type { EventOption, Page } from '../../shared/admin'
import { ADMIN_GALLERY_API, GALLERY_IMAGE_BYTES, GALLERY_IMAGE_RATIO, GALLERY_IMAGE_SIDE, GALLERY_SOURCE_BYTES,
  effectiveVisibility, galleryLayouts, galleryVisibilities, layoutLabels, visibilityLabels,
  type AlbumAdmin, type GalleryPresentation, type PhotoAdmin } from '../../shared/gallery'
import { request } from './api'
import { dateLabel, pageSize, Pagination, QueryFeedback, useQuery } from './components'
import type { Confirm, Run } from './forms'
import { GuestPhotoQueue } from './GuestPhotoQueue'

type Ops = { revision: number; pending: boolean; run: Run; confirm: Confirm }
type Record = AlbumAdmin | PhotoAdmin
type GalleryAudit = { id: number; action: string; targetId: string; actor: string; occurredAt: number; result: string }
const key = (target: Record) => `${target.id}-${target.version}`

async function compatiblePng(file: File) {
  if (file.type !== 'image/png' || file.size < 33 || file.size > GALLERY_IMAGE_BYTES) return false
  const header = new DataView(await file.arrayBuffer())
  if (header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a
    || header.getUint32(8) !== 13 || header.getUint32(12) !== 0x49484452) return false
  const width = header.getUint32(16)
  const height = header.getUint32(20)
  if (!width || !height || Math.max(width, height) > GALLERY_IMAGE_SIDE
    || Math.max(width, height) > Math.min(width, height) * GALLERY_IMAGE_RATIO
    || header.getUint8(24) !== 8 || ![2, 6].includes(header.getUint8(25))
    || header.getUint8(26) || header.getUint8(27) || header.getUint8(28)) return false
  let offset = 33
  while (offset + 12 <= header.byteLength) {
    const end = offset + 12 + header.getUint32(offset)
    const chunk = header.getUint32(offset + 4)
    if (end > header.byteLength || chunk === 0x65584966) return false
    if (chunk === 0x49454e44) return end === header.byteLength
    offset = end
  }
  return false
}

async function normalizedImage(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size < 1 || file.size > GALLERY_SOURCE_BYTES)
    throw new Error('invalid_gallery_image')
  const url = URL.createObjectURL(file)
  try {
    // The server still checks CRC, structure and limits, and strips metadata.
    if (await compatiblePng(file)) return file
    const image = new Image()
    image.src = url
    await image.decode()
    const { naturalWidth: width, naturalHeight: height } = image
    if (!width || !height || Math.max(width, height) / Math.min(width, height) > GALLERY_IMAGE_RATIO) throw new Error('invalid_gallery_image')
    const scale = Math.min(1, GALLERY_IMAGE_SIDE / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('invalid_gallery_image')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
    if (!blob || blob.size > GALLERY_IMAGE_BYTES) throw new Error('invalid_gallery_image')
    return blob
  } catch { throw new Error('invalid_gallery_image') }
  finally { URL.revokeObjectURL(url) }
}

function MetadataForm({ type, path, eventId, target, ops, created }: {
  type: 'album' | 'photo'; path: string; eventId?: string; target?: Record; ops: Ops; created?: (id: string) => void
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
    if (success && !target) form.reset()
  }
  return <form onSubmit={event => void submit(event)}><fieldset disabled={ops.pending}>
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
    <button className="primary">{target ? `Salvar ${label}` : `Criar ${label}`}</button>
  </fieldset></form>
}

function Controls({ target, path, ops, album, first, last, archived }: {
  target: Record; path: string; ops: Ops; album?: AlbumAdmin; first: boolean; last: boolean; archived?: () => void
}) {
  const [level, setLevel] = useState(target.visibility)
  const id = useId()
  const audience = album ? effectiveVisibility(album.visibility, target.visibility) : target.visibility
  const displayed = target.published && (!album || album.published)
  const system = 'system' in target && Boolean(target.system)

  const update = (suffix: string, body: object, method = 'POST') => ops.run(async () => {
    await request(path + suffix, method, { version: target.version, ...body })
    if (method === 'DELETE') archived?.()
  }, 'Galeria atualizada.')

  return <div className="gallery-admin-controls">
    <p>Fotos e álbuns publicados como Convidados ou PUBLIC legado são acessíveis somente com convite válido do mesmo evento. Privado é exclusivo da administração.</p>
    <p>Entrega atual {displayed ? visibilityLabels[audience] : 'Despublicado'}</p>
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
      <button disabled={ops.pending || ('mediaId' in target && !target.mediaId) || (system && !target.published && target.visibility !== 'INVITED')}
        onClick={() => ops.confirm(target.published ? 'Ocultar da galeria?' : 'Publicar na galeria?',
          'O acesso seguirá a visibilidade do álbum e da fotografia.', async () => { await update('/publication', { published: !target.published }) })}>
        {target.published ? 'Ocultar' : 'Publicar'}</button>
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

function Photos({ album, ops }: { album: AlbumAdmin; ops: Ops }) {
  const [offset, setOffset] = useState(0)
  const path = `/gallery/albums/${album.id}/items`
  const photos = useQuery<Page<PhotoAdmin>>(`${path}?limit=${pageSize}&offset=${offset}`, ops.revision)
  const page = photos.data
  return <section aria-label="Fotos do álbum" className="panel">
    <h3>Fotos do álbum</h3>
    <details><summary>Nova foto</summary><MetadataForm type="photo" path={path} ops={ops} /></details>
    <QueryFeedback {...photos} />
    {page && page.items.map((item, index) => <details key={item.id}>
      <summary tabIndex={0}>{item.title}</summary>
      <MetadataForm key={key(item)} type="photo" path={`/gallery/items/${item.id}`} target={item} ops={ops} />
      <ImageForm key={'image-' + key(item)} item={item} ops={ops} />
      <Controls key={'controls-' + key(item)} path={`/gallery/items/${item.id}`} album={album} target={item}
        first={offset + index === 0} last={index === page.items.length - 1 && !page.hasMore} ops={ops} />
    </details>)}
    {page && <Pagination offset={offset} hasMore={page.hasMore} move={setOffset} />}
  </section>
}

function Settings({ event, ops }: { event: string; ops: Ops }) {
  const path = `/gallery/settings/${event}`
  const settings = useQuery<GalleryPresentation & { version: number }>(path, ops.revision)
  const id = useId()
  return <section className="panel" aria-labelledby={id + '-title'}>
    <h3 id={id + '-title'}>Layout da galeria</h3>
    <QueryFeedback {...settings} />
    {settings.data && <form key={`${event}-${settings.data.version}`} onSubmit={event => {
      event.preventDefault()
      const fields = new FormData(event.currentTarget)
      void ops.run(async () => {
        await request(path, 'PATCH', { version: settings.data?.version, layout: fields.get('layout'), displayLabels: fields.has('labels') })
      }, 'Apresentação da galeria atualizada.')
    }}><fieldset disabled={ops.pending}>
      <div className="field"><label htmlFor={id}>Preset provisório</label>
        <select id={id} name="layout" defaultValue={settings.data.layout}>
          {galleryLayouts.map(layout => <option key={layout} value={layout}>{layoutLabels[layout]}</option>)}
        </select></div>
      <label className="check"><input name="labels" type="checkbox" defaultChecked={settings.data.displayLabels} /> Exibir rótulos das fotos</label>
      <button>Salvar layout</button>
    </fieldset></form>}
  </section>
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

export function GalleryAdmin({ events, ...ops }: Ops & { events: EventOption[] }) {
  const [selectedEvent, selectEvent] = useState('')
  const [selectedAlbum, selectAlbum] = useState('')
  const [offset, setOffset] = useState(0)
  const event = selectedEvent || events[0]?.id
  const albums = useQuery<Page<AlbumAdmin>>(event ? `/gallery/albums?eventId=${event}&limit=${pageSize}&offset=${offset}` : undefined, ops.revision)
  const album = useQuery<AlbumAdmin>(selectedAlbum ? `/gallery/albums/${selectedAlbum}` : undefined, ops.revision)
  const position = albums.data?.items.findIndex(item => item.id === selectedAlbum) ?? -1
  return <section className="panel" id="galeria-admin" aria-labelledby="gallery-admin-title">
    <h2 id="gallery-admin-title">Galeria</h2>
    <p>O nível Convidados inclui qualquer grupo com convite válido para o evento, mesmo após o prazo RSVP.</p>
    {!event ? <p>Configure um evento para gerenciar álbuns.</p> : <>
      <div className="field"><label htmlFor="gallery-event">Evento da galeria</label>
        <select id="gallery-event" value={event} onChange={change => { selectEvent(change.target.value); selectAlbum(''); setOffset(0) }}>
          {events.map(item => <option key={item.id} value={item.id}>{dateLabel(item.deadline)} · {item.id}</option>)}
        </select></div>
      <details><summary>Novo álbum</summary><MetadataForm type="album" path="/gallery/albums" eventId={event} ops={ops} created={selectAlbum} /></details>
      <QueryFeedback {...albums} />
      {albums.data && <>
        <ul className="cards">{albums.data.items.map(item => <li key={item.id}>
          <button aria-pressed={selectedAlbum === item.id} onClick={() => selectAlbum(item.id)}>Editar álbum {item.title}</button>
          <p>{visibilityLabels[item.visibility]} · {item.published ? 'Publicado' : 'Despublicado'}</p>
        </li>)}</ul>
        <Pagination offset={offset} hasMore={albums.data.hasMore} move={setOffset} />
      </>}
      {selectedAlbum && <QueryFeedback {...album} />}
      {album.data && <section className="panel" aria-label="Editar álbum">
        <h3>{album.data.title}</h3>
        {album.data.system ? <p>Álbum exclusivo dos envios. Revise cada foto na fila de moderação.</p>
          : <MetadataForm key={key(album.data)} type="album" path={`/gallery/albums/${album.data.id}`} target={album.data} ops={ops} />}
        <Controls key={'controls-' + key(album.data)} path={`/gallery/albums/${album.data.id}`} target={album.data} ops={ops}
          first={position === 0 && offset === 0} last={position === (albums.data?.items.length ?? 0) - 1 && !albums.data?.hasMore} archived={() => selectAlbum('')} />
        {!album.data.system && <Photos key={album.data.id} album={album.data} ops={ops} />}
      </section>}
      <Settings event={event} ops={ops} />
      <GuestPhotoQueue key={event} event={event} ops={ops} />
    </>}
    <button disabled={ops.pending} onClick={() => void ops.run(async () => {
      const result = await (await request('/gallery/media/cleanup', 'POST', {})).json() as { pending: number }
      if (result.pending) throw new Error('media_cleanup_pending')
    }, 'Limpeza da galeria executada.')}>Repetir limpeza da galeria</button>
    <Audit revision={ops.revision} />
  </section>
}
