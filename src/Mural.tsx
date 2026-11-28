import { useEffect, useRef, useState } from 'react'
import { MURAL_API, type MuralPage, type MuralReaction } from '../shared/messages'
import { MuralEntries } from './MuralEntries'
import { invitationFetch } from './rsvp/client'

const pageSize = 24
function pageOffset() {
  const page = new URLSearchParams(location.search).get('pagina') ?? ''
  return /^\d{1,3}$/.test(page) && Number(page) > 0 ? Math.min(Number(page) - 1, 416) * pageSize : 0
}

export function Mural() {
  const [offset] = useState(pageOffset)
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
      void invitationFetch(`${MURAL_API}?offset=${offset}`, { signal: controller.signal }).then(async response => {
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
  }, [offset, revision])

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

  const page = offset / pageSize + 1
  return <section className="content-panel gift-form" aria-labelledby="mural-title">
    <h2 id="mural-title">Mural de votos</h2>
    <p>Cada curtida representa um convite, compartilhado pelo grupo.</p>
    {failed ? <div><p role="alert">O mural está indisponível no momento.</p>
      <button className="rsvp-button" onClick={() => { setFailed(false); reload(value => value + 1) }}>Tentar novamente</button></div>
      : !list ? <p role="status">Carregando mural…</p>
        : !list.items.length ? <p>Ainda não há recados publicados.</p>
          : <MuralEntries items={list.items} layout={list.layout} actions={item =>
            <button type="button" aria-pressed={item.likedByInvitation} aria-disabled={pending.has(item.id)}
              aria-label={item.likedByInvitation ? 'Desfazer curtida' : 'Curtir recado'}
              onClick={() => void change(item.id, item.likedByInvitation)}>
              <span aria-hidden="true">{item.likedByInvitation ? '♥' : '♡'}</span>
            </button>} />}
    {reactionError && <p role="alert">{reactionError}</p>}
    {(offset > 0 || list?.hasMore) && <nav className="gift-pagination" aria-label="Paginação do mural">
      {page > 1 && <a className="rsvp-button" href={`/mural?pagina=${page - 1}`}>Anterior no mural</a>}
      <span>Página {page}</span>
      {list?.hasMore && page < 417 && <a className="rsvp-button" href={`/mural?pagina=${page + 1}`}>Próxima no mural</a>}
    </nav>}
  </section>
}
