import { useEffect, useState } from 'react'
import { eventExtraPath, eventExtraSections, sectionNames, type ContentBySection, type EventExtraSection } from '../shared/siteContent'
import { INVITATION_CONTEXT_CHANGE, invitationFetch } from './rsvp/client'
import { EventCard } from './EventCard'

type Document = ContentBySection[EventExtraSection]

export function EventExtraContent({ section, content }: { section: EventExtraSection; content: Document }) {
  if (!content.sections.length) return <p>{section === 'playlist' ? 'Ainda não há músicas publicadas.' : 'Ainda não há orientações publicadas.'}</p>
  return <div className="event-extra-content">{content.sections.map(group => <section key={group.id}>
    <h3>{group.title}</h3>
    {'tracks' in group ? group.tracks.length ? <ol>{group.tracks.map(track => <li key={track.id}>
      <strong>{track.title}</strong> · {track.artist}
    </li>)}</ol> : <p>Nenhuma música nesta seção.</p> : <>
      {group.note && <p className="editorial-text">{group.note}</p>}
      {group.colors.length ? <ol>{group.colors.map(color => <li key={color.id}>
        <strong>{color.name}</strong>{color.note && <p className="editorial-text">{color.note}</p>}
      </li>)}</ol> : <p>Nenhuma cor nesta seção.</p>}
    </>}
  </section>)}</div>
}

type Result = { kind: 'loading' | 'absent' | 'denied' | 'error' } | { kind: 'loaded'; content: Document }

function OpenExtra({ section }: { section: EventExtraSection }) {
  const [result, show] = useState<Result>({ kind: 'loading' })
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let pending: AbortController | undefined
    let timer: number | undefined
    function clear() {
      pending?.abort()
      window.clearTimeout(timer)
      show({ kind: 'loading' })
    }
    function load() {
      clear()
      if (document.hidden) return
      const request = new AbortController()
      pending = request
      timer = window.setTimeout(load, 15_000)
      void invitationFetch(eventExtraPath(section), { signal: request.signal }).then(async response => {
        const next: Result = response.status === 204 ? { kind: 'absent' } : response.status === 404 ? { kind: 'denied' }
          : response.ok ? { kind: 'loaded', content: await response.json() as Document } : { kind: 'error' }
        if (!request.signal.aborted) show(next)
      }).catch(() => { if (!request.signal.aborted) show({ kind: 'error' }) })
    }
    window.addEventListener('pagehide', clear)
    window.addEventListener('pageshow', load)
    window.addEventListener('focus', load)
    window.addEventListener(INVITATION_CONTEXT_CHANGE, load)
    document.addEventListener('visibilitychange', load)
    load()
    return () => {
      pending?.abort()
      window.clearTimeout(timer)
      window.removeEventListener('pagehide', clear)
      window.removeEventListener('pageshow', load)
      window.removeEventListener('focus', load)
      window.removeEventListener(INVITATION_CONTEXT_CHANGE, load)
      document.removeEventListener('visibilitychange', load)
    }
  }, [section, attempt])
  if (result.kind === 'loaded') return <EventExtraContent section={section} content={result.content} />
  if (result.kind === 'loading') return <p role="status">Carregando conteúdo…</p>
  if (result.kind === 'absent') return <p>Conteúdo ainda não publicado.</p>
  if (result.kind === 'denied') return <p>Conteúdo indisponível para esta sessão.</p>
  return <div><p role="alert">Não foi possível carregar este conteúdo.</p>
    <button type="button" className="rsvp-button" onClick={() => retry(value => value + 1)}>Tentar novamente</button></div>
}

function EventExtra({ section }: { section: EventExtraSection }) {
  const [opening, setOpening] = useState<number | null>(null)
  const open = opening !== null
  const playlist = section === 'playlist'
  const action = open ? (playlist ? 'Recolher músicas' : 'Recolher orientações') : (playlist ? 'Ver músicas' : 'Ver orientações')
  return <EventCard title={playlist ? 'Playlist' : 'Dress-code'} icon={playlist ? '🎵' : '🌿'}>
    <p>{playlist ? 'As músicas que vão acompanhar nossa celebração.' : 'Orientações de cores, estilo e detalhes para nossos convidados.'}</p>
    <details className="event-extra" data-catalog={section} onToggle={event => {
      const expanded = event.currentTarget.open
      // The browser can deliver one toggle for a rapid close and reopen.
      setOpening(previous => expanded ? (previous ?? 0) + 1 : null)
    }}>
      <summary tabIndex={0} className="photo-journey-button"
        aria-label={`${action} · ${sectionNames[section]}`}>
        {action}
      </summary>
      {open && <div className="event-catalog"><OpenExtra key={opening} section={section} /></div>}
    </details>
  </EventCard>
}

export function EventExtras() {
  return <>{eventExtraSections.map(section => <EventExtra key={section} section={section} />)}</>
}
