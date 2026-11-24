import { useEffect, useRef, useState, type RefObject } from 'react'
import { GALLERY_API, INVITED_GALLERY_API, type GalleryAlbum, type GalleryPhoto, type GalleryView } from '../shared/gallery'
import { RSVP_CONTEXT_HEADER } from '../shared/rsvp'
import { invitationContext } from './rsvp/client'

const size = 12
type Page = { items: GalleryAlbum[]; hasMore: boolean }
type Mode = { album?: string; offset: number }

function galleryRequest(path: string, signal?: AbortSignal) {
  const context = invitationContext()
  return fetch(`${context ? INVITED_GALLERY_API : GALLERY_API}${path}`, {
    signal, headers: context ? { [RSVP_CONTEXT_HEADER]: context } : undefined,
    mode: 'same-origin', credentials: 'same-origin', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
  })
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
    <h2 id="expanded-photo-title">{item.title}</h2>
    <button className="rsvp-button" onClick={close}>Fechar foto</button>
    <Photo key={item.mediaId} item={item} expanded />
    {item.caption && <p>{item.caption}</p>}
  </dialog>
}

export function Gallery() {
  const [mode, setMode] = useState<Mode>({ offset: 0 })
  const [data, setData] = useState<Page | GalleryView>()
  const [error, setError] = useState(false)
  const [opened, open] = useState<string>()
  const [carousel, setCarousel] = useState(0)
  const opener = useRef<HTMLButtonElement | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const focusHeading = useRef(false)
  useEffect(() => {
    let controller: AbortController | undefined
    let active = true
    const refresh = () => {
      controller?.abort()
      const request = new AbortController()
      controller = request
      void (async () => {
        try {
          const response = await galleryRequest(`/albums${mode.album ? '/' + mode.album : ''}?limit=${size}&offset=${mode.offset}`, request.signal)
          if (!active || request.signal.aborted) return
          if (response.status === 404 && mode.album) {
            setData(undefined); open(undefined); setMode({ offset: 0 }); return
          }
          if (!response.ok) throw new Error()
          const result = await response.json() as Page | GalleryView
          if (active && !request.signal.aborted) { setData(result); setError(false) }
        } catch {
          if (active && !request.signal.aborted) { setData(undefined); open(undefined); setError(true) }
        }
      })()
    }
    const timer = window.setInterval(() => { if (!document.hidden) refresh() }, 15_000)
    const onVisible = () => { if (document.hidden) { controller?.abort(); setData(undefined); open(undefined) } else refresh() }
    const onPageHide = () => { controller?.abort(); setData(undefined); open(undefined) }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pageshow', refresh)
    window.addEventListener('pagehide', onPageHide)
    refresh()
    return () => {
      active = false
      controller?.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [mode])
  useEffect(() => {
    if (data && focusHeading.current) { heading.current?.focus(); focusHeading.current = false }
  }, [data])

  function navigate(next: Mode) {
    focusHeading.current = true
    setData(undefined); open(undefined); setCarousel(0); setError(false); setMode(next)
  }
  const view = data && 'album' in data ? data : undefined
  const albums = data && !('album' in data) ? data.items : undefined
  const photos = view?.items ?? []
  const position = photos.length ? Math.min(carousel, photos.length - 1) : 0
  const selected = photos.find(item => item.id === opened)
  return <div className="gift-stack gallery-page">
    <p>Algumas fotos podem ser reservadas a convidados. <a href="/convite">Acesse pelo seu convite</a> para habilitar esse conteúdo.</p>
    {mode.album && <button className="rsvp-button" onClick={() => navigate({ offset: 0 })}>Voltar aos álbuns</button>}
    {error ? <p role="alert">A galeria está indisponível no momento.</p> : !data && <p role="status">Carregando galeria…</p>}
    {albums && <section className="content-panel">
      <h2 tabIndex={-1} ref={heading}>{albums.length ? 'Álbuns' : 'Em preparação'}</h2>
      {albums.length === 0 ? <p>Nenhum álbum disponível nesta página.</p> : <ul className="gallery-albums">{albums.map(album => <li key={album.id}>
        <h3>{album.title}</h3><p>{album.description}</p>
        <button className="rsvp-button" aria-label={`Abrir álbum ${album.title}`} onClick={() => navigate({ album: album.id, offset: 0 })}>Abrir álbum</button>
      </li>)}</ul>}
    </section>}
    {view && <section className="content-panel">
      <h2 tabIndex={-1} ref={heading}>{view.album.title}</h2><p>{view.album.description}</p>
      {view.layout === 'CAROUSEL' && <div className="gift-pagination">
        <button className="rsvp-button" onClick={() => setCarousel(position - 1)} disabled={position === 0}>Foto anterior</button>
        <span aria-live="polite">{position + 1} de {photos.length}</span>
        <button className="rsvp-button" onClick={() => setCarousel(position + 1)} disabled={position + 1 >= photos.length}>Próxima foto</button>
      </div>}
      <ul className={`gallery-photos gallery-${view.layout.toLowerCase()}`} aria-label="Fotografias do álbum">
        {(view.layout === 'CAROUSEL' ? photos.slice(position, position + 1) : photos).map(item => <li key={item.mediaId}>
          <figure>
            <button className="gallery-photo-button" aria-label={`Ampliar ${item.title}`}
              onClick={event => { opener.current = event.currentTarget; open(item.id) }}><Photo item={item} /></button>
            <figcaption><strong>{item.title}</strong>{item.label && <p>{item.label}</p>}{item.caption && <p>{item.caption}</p>}</figcaption>
          </figure>
        </li>)}
      </ul>
    </section>}
    {(mode.offset > 0 || data?.hasMore) && <div className="gift-pagination">
      <button className="rsvp-button" disabled={!mode.offset} onClick={() => navigate({ ...mode, offset: mode.offset - size })}>Página anterior</button>
      <button className="rsvp-button" disabled={!data?.hasMore || mode.offset + size > 10000}
        onClick={() => navigate({ ...mode, offset: mode.offset + size })}>Próxima página</button>
    </div>}
    {selected && <PhotoDialog item={selected} close={() => open(undefined)} opener={opener} />}
  </div>
}
