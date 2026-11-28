import { useEffect, useRef, useState, type RefObject } from 'react'
import { INVITED_GALLERY_API, type GalleryAlbum, type GalleryPhoto, type GalleryView } from '../shared/gallery'
import { invitationFetch } from './rsvp/client'
import { SiteLink } from './SiteLayout'

function galleryRequest(path: string, signal?: AbortSignal) {
  return invitationFetch(INVITED_GALLERY_API + path, { signal })
}

function Photo({ item, expanded = false }: { item: GalleryPhoto; expanded?: boolean }) {
  const slot = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(expanded)
  const [source, setSource] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (visible || !slot.current) return
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setVisible(true) }, { rootMargin: '200px' })
    observer.observe(slot.current)
    return () => observer.disconnect()
  }, [visible])
  useEffect(() => {
    if (!visible) return
    const controller = new AbortController()
    let object = ''
    void (async () => {
      try {
        const response = await galleryRequest(`/media/${item.mediaId}`, controller.signal)
        if (!response.ok) throw new Error()
        const data = await response.blob()
        if (controller.signal.aborted) return
        object = URL.createObjectURL(data)
        setSource(object)
      } catch { if (!controller.signal.aborted) setFailed(true) }
    })()
    return () => { controller.abort(); if (object) URL.revokeObjectURL(object) }
  }, [item.mediaId, visible])
  return <div ref={slot} className="gallery-photo">
    {source ? <img src={source} alt={item.alt} width={item.width} height={item.height} decoding="async" />
      : <p aria-live={expanded ? 'polite' : undefined}>{failed ? 'Foto indisponível.' : 'Carregando foto…'}</p>}
  </div>
}

function PhotoDialog({ item, close, opener }: { item: GalleryPhoto; close: () => void; opener: RefObject<HTMLButtonElement | null> }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    const button = opener.current
    element?.showModal()
    return () => {
      if (element?.open) element.close()
      button?.focus()
    }
  }, [opener])
  return <dialog ref={dialog} className="gallery-dialog" aria-labelledby="expanded-photo-title" onClose={() => { if (!dialog.current?.open) close() }}>
    <header className="book-dialog-heading"><h2 id="expanded-photo-title">{item.title}</h2>
      <button type="button" aria-label="Fechar foto" onClick={close}>×</button></header>
    <Photo key={item.mediaId} item={item} expanded />
    {item.label && <p>{item.label}</p>}{item.caption && <p>{item.caption}</p>}
    <div className="photo-journey-actions"><button type="button" className="photo-journey-button" onClick={close}>Fechar</button></div>
  </dialog>
}

type AlbumPage = { items: GalleryAlbum[]; hasMore: boolean }
const albumLimit = 12
const photoLimit = 6
const lastOffset = 9996

async function readGallery<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await galleryRequest(path, signal)
  if (!response.ok) throw new Error('gallery_unavailable')
  return response.json() as Promise<T>
}

type GalleryData = { albums: AlbumPage; view?: GalleryView; lead?: number }

export function Gallery() {
  const [mode, setMode] = useState({ offset: 0, album: '', count: photoLimit, previous: false })
  const [data, setData] = useState<GalleryData>()
  const [error, setError] = useState(false)
  const [opened, open] = useState<string>()
  const [carousel, setCarousel] = useState(0)
  const opener = useRef<HTMLButtonElement | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const focusHeading = useRef(false)
  const touch = useRef<{ x: number; y: number } | undefined>(undefined)
  const lastSwipe = useRef(0)
  useEffect(() => {
    let pending: AbortController | undefined
    let active = true
    const clear = () => { pending?.abort(); setData(undefined); open(undefined) }
    const refresh = () => {
      pending?.abort()
      const request = new AbortController()
      pending = request
      const { signal } = request
      void (async () => {
        try {
          const albums = await readGallery<AlbumPage>(`/albums?limit=${albumLimit}&offset=${mode.offset}`, signal)
          const lead = albums.items.findIndex(album => album.id === mode.album)
          const index = lead >= 0 ? lead : mode.previous ? albums.items.length - 1 : 0
          const selected = albums.items[index]
          if (!selected && mode.offset) { if (active && !signal.aborted) setMode({ offset: 0, album: '', count: photoLimit, previous: false }); return }
          let view: GalleryView | undefined
          if (selected) {
            const prefix = '/albums/' + selected.id
            const first = await galleryRequest(prefix + `?limit=${Math.min(mode.count, 48)}&offset=0`, signal)
            if (!first.ok) throw new Error('gallery_unavailable')
            view = await first.json() as GalleryView
            for (let offset = 48; offset < mode.count && view.hasMore; offset += 48) {
              const next = await readGallery<GalleryView>(prefix + `?limit=${Math.min(48, mode.count - offset)}&offset=${offset}`, signal)
              view = { ...view, hasMore: next.hasMore, items: [...view.items, ...next.items] }
            }
          }
          if (active && !signal.aborted) { setData({ albums, view, lead: index }); setError(false) }
        } catch {
          if (active && !signal.aborted) { clear(); setError(true) }
        }
      })()
    }
    const timer = window.setInterval(() => { if (!document.hidden) refresh() }, 15_000)
    const visible = () => { if (document.hidden) clear(); else refresh() }
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('pageshow', refresh)
    window.addEventListener('pagehide', clear)
    refresh()
    return () => {
      active = false
      pending?.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener('pagehide', clear)
    }
  }, [mode])
  useEffect(() => {
    if (data?.view && focusHeading.current) { heading.current?.focus(); focusHeading.current = false }
  }, [data])

  const view = data?.view
  const albums = data?.albums.items ?? []
  const lead = data?.lead ?? 0
  const wraps = albums.length > 1 && mode.offset === 0 && !data?.albums.hasMore
  const canGoForward = wraps || lead < albums.length - 1 || Boolean(data?.albums.hasMore && mode.offset < lastOffset)
  const canGoBack = wraps || lead > 0 || mode.offset > 0
  const photos = view?.items ?? []
  const position = photos.length ? Math.min(carousel, photos.length - 1) : 0
  const selected = photos.find(item => item.id === opened)

  function select(album: string, offset = mode.offset, previous = false) {
    focusHeading.current = true
    setData(undefined); open(undefined); setCarousel(0); setError(false)
    setMode({ offset, album, count: photoLimit, previous })
  }

  function turn(delta: 1 | -1) {
    if (!data || (delta === 1 ? !canGoForward : !canGoBack)) return
    const next = albums[lead + delta]
    if (next) select(next.id)
    else if (wraps) select(albums[delta === 1 ? 0 : albums.length - 1].id)
    else select('', mode.offset + delta * albumLimit, delta === -1)
  }

  return <div className="photo-album-journey">
    {error ? <p role="alert">A galeria está indisponível no momento.</p> : !data && <p role="status">Carregando galeria…</p>}
    {data && !albums.length && <section className="photo-journey-card"><h2>Em preparação</h2><p>Nenhum álbum disponível.</p></section>}
    {data && view && <>
      <div className="book-toolbar" role="group" aria-label="Selecionar álbum">
        {albums.map(album => <button key={album.id} type="button" className="book-pill" aria-label={`Abrir álbum ${album.title}`}
          aria-pressed={album.id === view.album.id} onClick={() => {
            if (album.id === view.album.id) heading.current?.focus()
            else select(album.id)
          }}>{album.title}</button>)}
      </div>
      <div className="book-shell" onPointerDown={event => {
        if (event.pointerType === 'touch' && event.isPrimary) touch.current = { x: event.clientX, y: event.clientY }
      }} onPointerCancel={() => { touch.current = undefined }} onPointerUp={event => {
        const start = touch.current
        touch.current = undefined
        if (event.pointerType !== 'touch' || !event.isPrimary || !start) return
        const x = event.clientX - start.x
        const y = event.clientY - start.y
        if (Math.abs(x) > 80 && Math.abs(x) > Math.abs(y) * 1.5) { lastSwipe.current = Date.now(); turn(x < 0 ? 1 : -1) }
      }} onClickCapture={event => {
        if (Date.now() - lastSwipe.current < 400) { event.preventDefault(); event.stopPropagation() }
      }}>
        <section className="book-page" key={view.album.id} aria-labelledby="book-title" aria-describedby={view.album.description ? 'book-description' : undefined}>
          <header className="book-head">
            <span className="photo-journey-eyebrow">Nosso livro de memórias</span>
            <h2 id="book-title" tabIndex={-1} ref={heading}>{view.album.title}</h2>
            <p>Folheie e explore as fotos do álbum</p>
          </header>
          {view.album.description && <p id="book-description" className="sr-only">{view.album.description}</p>}
          {view.layout === 'CAROUSEL' && <div className="photo-journey-actions photo-actions-centered">
            <button className="photo-journey-button" onClick={() => setCarousel(position - 1)} disabled={position === 0}>Foto anterior</button>
            <span aria-live="polite">{position + 1} de {photos.length}</span>
            <button className="photo-journey-button" onClick={() => setCarousel(position + 1)} disabled={position + 1 >= photos.length}>Próxima foto</button>
          </div>}
          <ul className={`book-mosaic book-${view.layout.toLowerCase()}`} aria-label="Fotografias do álbum">
            {(view.layout === 'CAROUSEL' ? photos.slice(position, position + 1) : photos).map(item => <li key={item.mediaId}>
              <button className="gallery-photo-button" aria-label={`Ampliar ${item.title}`}
                onClick={event => { opener.current = event.currentTarget; open(item.id) }}><Photo item={item} /></button>
            </li>)}
          </ul>
          <div className="photo-journey-actions photo-actions-centered">
            <button className="photo-journey-button photo-journey-soft" disabled={!view.hasMore || mode.count >= lastOffset}
              onClick={() => setMode(previous => ({ ...previous, album: view.album.id, count: previous.count + photoLimit }))}>Ver mais fotos deste álbum</button>
          </div>
        </section>
      </div>
      <div className="book-pager">
        <button className="photo-journey-button" disabled={!canGoBack} onClick={() => turn(-1)}>← Álbum anterior</button>
        <span aria-live="polite">Página {mode.offset + lead + 1}{!data.albums.hasMore && ` de ${mode.offset + albums.length}`}</span>
        <button className="photo-journey-button" disabled={!canGoForward} onClick={() => turn(1)}>Próximo álbum →</button>
      </div>
      <p className="photo-note">Você também pode deslizar para os lados para trocar de álbum. A rolagem vertical mostra mais fotografias da página atual.</p>
    </>}
    <div className="photo-send-link"><SiteLink href="/enviar-fotos" className="photo-journey-button photo-journey-primary">Enviar minhas fotos</SiteLink></div>
    <p className="photo-send-note">O envio é feito em uma página própria, sem formulário dentro da galeria.</p>
    {selected && <PhotoDialog item={selected} close={() => open(undefined)} opener={opener} />}
  </div>
}
