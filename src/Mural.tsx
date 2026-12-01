import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { MURAL_API, type MuralPage, type MuralReaction } from '../shared/messages'
import { MuralEntries } from './MuralEntries'
import { SiteLink } from './SiteLayout'
import { invitationFetch } from './rsvp/client'

function readPageLocation() {
  const cursor = new URLSearchParams(location.search).get('cursor')
  const from = history.state?.muralFrom
  return { cursor, previous: cursor && typeof from === 'string' && /^\/mural(?:\?cursor=[\w-]+)?$/.test(from) ? from : null }
}

const nextPageUrl = (cursor: string) => `/mural?cursor=${encodeURIComponent(cursor)}`

export function Mural() {
  const [current, setCurrent] = useState(readPageLocation)
  const title = useRef<HTMLHeadingElement>(null)

  function restorePage() {
    setCurrent(readPageLocation())
    title.current?.focus()
  }

  useEffect(() => {
    window.addEventListener('popstate', restorePage)
    return () => window.removeEventListener('popstate', restorePage)
  }, [])

  function navigate(event: MouseEvent<HTMLAnchorElement>, previous: boolean) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    event.preventDefault()
    if (previous) history.back()
    else {
      history.pushState({ muralFrom: current.cursor ? nextPageUrl(current.cursor) : '/mural' }, '', event.currentTarget.href)
      restorePage()
    }
  }

  return <section className="photo-journey mural-page" aria-labelledby="mural-title" aria-describedby="mural-reaction-scope">
    <header className="photo-journey-heading">
      <span className="photo-journey-eyebrow">Luzia &amp; Marcio</span>
      <h1 id="mural-title" ref={title} tabIndex={-1}>Mural de carinho</h1>
      <p>Palavras dos convidados que autorizaram sua publicação e foram aprovadas pelos noivos.</p>
    </header>
    <p className="sr-only" id="mural-reaction-scope">Cada curtida representa um convite, compartilhado pelo grupo.</p>
    <MuralPageContent key={current.cursor ?? ''} cursor={current.cursor} previous={current.previous} navigate={navigate} />
    <div className="mural-call-to-action">
      <SiteLink href="/presentes" className="photo-journey-button photo-journey-primary">Deixar um recado</SiteLink>
    </div>
  </section>
}

function MuralPageContent({ cursor, previous, navigate }: {
  cursor: string | null; previous: string | null; navigate: (event: MouseEvent<HTMLAnchorElement>, previous: boolean) => void
}) {
  const [list, setList] = useState<MuralPage>()
  const [failed, setFailed] = useState(false)
  const [revision, reload] = useState(0)
  const [reactionError, setReactionError] = useState('')
  const [pending, setPending] = useState<Set<string>>(() => new Set())
  const busy = useRef(new Set<string>())
  const reading = useRef<AbortController | undefined>(undefined)

  useEffect(() => {
    const refresh = () => {
      if (document.hidden || busy.current.size) return
      reading.current?.abort()
      const controller = new AbortController()
      reading.current = controller
      const path = cursor === null ? MURAL_API : `${MURAL_API}?cursor=${encodeURIComponent(cursor)}`
      void invitationFetch(path, { signal: controller.signal }).then(async response => {
        if (!response.ok) throw new Error()
        const data = await response.json() as MuralPage
        if (!controller.signal.aborted) { setList(data); setFailed(false) }
      }).catch(() => {
        if (!controller.signal.aborted) { setList(undefined); setFailed(true) }
      })
    }
    const restore = () => {
      reading.current?.abort()
      setList(undefined)
      if (!document.hidden) refresh()
    }
    const timer = window.setInterval(refresh, 15_000)
    document.addEventListener('visibilitychange', restore)
    window.addEventListener('pageshow', restore)
    refresh()
    return () => {
      reading.current?.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', restore)
      window.removeEventListener('pageshow', restore)
    }
  }, [cursor, revision])

  async function change(id: string, isLiked: boolean) {
    if (busy.current.has(id)) return
    busy.current.add(id)
    setPending(new Set(busy.current))
    setReactionError('')
    reading.current?.abort()
    try {
      const response = await invitationFetch(`${MURAL_API}/${id}/like`, { method: isLiked ? 'DELETE' : 'POST' })
      if (response.status === 404) {
        setList(current => current && { ...current, items: current.items.filter(item => item.id !== id) })
        throw new Error()
      }
      if (!response.ok) throw new Error()
      const reaction = await response.json() as MuralReaction
      setList(current => current && { ...current, items: current.items.map(item => item.id === id ? { ...item, ...reaction } : item) })
    } catch { setReactionError('Não foi possível atualizar a curtida. Tente novamente.') }
    finally {
      busy.current.delete(id)
      setPending(new Set(busy.current))
      if (!busy.current.size) reload(value => value + 1)
    }
  }

  return <>
    {failed ? <div><p role="alert">O mural está indisponível no momento.</p>
      <button className="photo-journey-button" onClick={() => { setFailed(false); reload(value => value + 1) }}>Tentar novamente</button></div>
      : !list ? <p role="status">Carregando mural…</p>
        : !list.items.length ? <p>Ainda não há recados publicados.</p>
          : <MuralEntries items={list.items} layout={list.layout} editorialCards actions={item =>
            <button type="button" aria-pressed={item.likedByInvitation} aria-disabled={pending.has(item.id)}
              aria-label={item.likedByInvitation ? 'Desfazer curtida' : 'Curtir recado'}
              onClick={() => void change(item.id, item.likedByInvitation)}>
              <span aria-hidden="true">{item.likedByInvitation ? '♥' : '♡'}</span>
            </button>} />}
    {reactionError && <p role="alert">{reactionError}</p>}
    {(cursor !== null || list?.nextCursor) && <nav className="mural-pagination" aria-label="Paginação do mural">
      {previous && <a className="photo-journey-button" href={previous} onClick={event => navigate(event, true)}>Anterior no mural</a>}
      {cursor !== null && (!previous || failed) && <a className="photo-journey-button" href="/mural">Início do mural</a>}
      {list?.nextCursor && <a className="photo-journey-button photo-journey-primary" href={nextPageUrl(list.nextCursor)}
        onClick={event => navigate(event, false)}>Próxima no mural</a>}
    </nav>}
  </>
}
