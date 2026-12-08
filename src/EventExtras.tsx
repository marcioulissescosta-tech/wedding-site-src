import { useEffect, useId, useState } from 'react'
import { eventExtraPath, eventExtraSections, sectionNames, type ContentBySection, type DressCodeContent,
  type EventExtraSection, type PlaylistContent } from '../shared/siteContent'
import { INVITATION_CONTEXT_CHANGE, invitationFetch } from './rsvp/client'
import { EventCard } from './EventCard'
import { EventDialog } from './EventDialog'

type Document = ContentBySection[EventExtraSection]

const tracksPerPage = 10

export function DressSwatches({ colors }: { colors?: string[] }) {
  if (!colors?.length) return null
  return <span className="dress-swatches" aria-hidden="true">{colors.map((color, index) =>
    <span key={index} style={{ backgroundColor: color }} />)}</span>
}

function DressSections({ content }: { content: DressCodeContent }) {
  return <div className="event-extra-content">{content.sections.map(group => <section key={group.id}>
    <h3>{group.title}</h3>
    {group.note && <p className="editorial-text">{group.note}</p>}
    {group.colors.length ? <ul className="dress-colors" role="list">{group.colors.map(color => <li className="event-paper-row" key={color.id}>
      <span className="event-paper-seal" aria-hidden="true">◇</span>
      <div className="event-dress-details">
        <div><strong>{color.name}</strong>{color.note && <p className="editorial-text">{color.note}</p>}</div>
        <DressSwatches colors={color.swatches} />
      </div>
    </li>)}</ul> : <p>Nenhuma cor nesta seção.</p>}
  </section>)}</div>
}

export function EventExtraContent({ section, content }: { section: EventExtraSection; content?: Document }) {
  const id = useId()
  const [view, setView] = useState({ sectionId: '', page: 0 })
  if (!content) return null
  if (!content.sections.length) return <p>{section === 'playlist' ? 'Ainda não há músicas publicadas.' : 'Ainda não há orientações publicadas.'}</p>
  if (section === 'dress-code') return <DressSections content={content as DressCodeContent} />

  const { sections } = content as PlaylistContent
  const active = sections.find(group => group.id === view.sectionId) ?? sections[0]
  const pages = Math.max(1, Math.ceil(active.tracks.length / tracksPerPage))
  const page = view.sectionId === active.id ? Math.min(view.page, pages - 1) : 0
  const start = page * tracksPerPage
  return <div className="event-extra-content">
    <div role="tablist" aria-label="Seções da playlist" className="event-playlist-tabs">
      {sections.map((group, index) => <button key={group.id} type="button" role="tab" id={id + '-tab-' + index}
        aria-selected={group === active} aria-controls={id + '-panel-' + index} tabIndex={group === active ? 0 : -1}
        onClick={() => { if (group !== active) setView({ sectionId: group.id, page: 0 }) }}
        onKeyDown={event => {
          let next: number
          switch (event.key) {
            case 'ArrowLeft': next = (index + sections.length - 1) % sections.length; break
            case 'ArrowRight': next = (index + 1) % sections.length; break
            case 'Home': next = 0; break
            case 'End': next = sections.length - 1; break
            default: return
          }
          event.preventDefault()
          setView({ sectionId: sections[next].id, page: 0 })
          document.getElementById(id + '-tab-' + next)?.focus()
        }}>{group.title}</button>)}
    </div>
    {sections.map((group, index) => <section role="tabpanel" id={id + '-panel-' + index} aria-labelledby={id + '-tab-' + index}
      hidden={group !== active} key={group.id} tabIndex={0}>
      {group === active && (group.tracks.length ? <>
        <ol start={start + 1} className="event-track-list" role="list">
          {group.tracks.slice(start, start + tracksPerPage).map((track, offset) => <li className="event-paper-row" key={track.id}>
            <span className="event-paper-seal" aria-hidden="true">{String(start + offset + 1).padStart(2, '0')}</span>
            <div><strong>{track.title}</strong><p>{track.artist}</p></div>
          </li>)}
        </ol>
        {pages > 1 && <nav className="event-playlist-pages" aria-label="Paginação de músicas">
          <button type="button" aria-label="Página anterior" disabled={page === 0}
            onClick={() => setView({ sectionId: active.id, page: page - 1 })}>‹</button>
          <span role="status">Página {page + 1} de {pages}</span>
          <button type="button" aria-label="Próxima página" disabled={page + 1 === pages}
            onClick={() => setView({ sectionId: active.id, page: page + 1 })}>›</button>
        </nav>}
      </> : <p>Nenhuma música nesta seção.</p>)}
    </section>)}
  </div>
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
  return <>
    <EventExtraContent section={section} content={result.kind === 'loaded' ? result.content : undefined} />
    {result.kind === 'loading' && <p role="status">Carregando conteúdo…</p>}
    {result.kind === 'absent' && <p>Conteúdo ainda não publicado.</p>}
    {result.kind === 'denied' && <p>Conteúdo indisponível para esta sessão.</p>}
    {result.kind === 'error' && <div><p role="alert">Não foi possível carregar este conteúdo.</p>
      <button type="button" className="event-catalog-retry" onClick={() => retry(value => value + 1)}>Tentar novamente</button></div>}
  </>
}

function EventExtra({ section }: { section: EventExtraSection }) {
  const playlist = section === 'playlist'
  const title = sectionNames[section]
  const action = playlist ? 'Ver músicas' : 'Ver orientações'
  return <EventCard id={section} title={playlist ? 'Playlist' : title} icon={playlist ? '🎵' : '🌿'}>
    <p>{playlist ? 'As músicas que vão acompanhar nossa celebração.' : 'Orientações de cores, estilo e detalhes para nossos convidados.'}</p>
    <EventDialog title={title} subtitle={playlist ? 'As músicas da celebração, por seção.' : 'As cores reservadas para cada grupo.'}
      seal={playlist ? '♫' : '◇'} action={action} actionLabel={`${action} · ${title}`} closeLabel={`Fechar ${title}`}>
      <div className="event-catalog"><OpenExtra section={section} /></div>
    </EventDialog>
  </EventCard>
}

export function EventExtras() {
  return <>{eventExtraSections.map(section => <EventExtra key={section} section={section} />)}</>
}
