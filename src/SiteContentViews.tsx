import { useEffect, useState, type ReactNode } from 'react'
import { CONTENT_API, eventDate, type EventPublic, type FaqContent, type LodgingContent, type SiteContent, type StoryBlock, type StoryContent, type StoryImage } from '../shared/siteContent'
import { INVITATION_ACCESS_API } from '../shared/rsvp'
import { INVITATION_CONTEXT_CHANGE, invitationFetch } from './rsvp/client'

export function useInvitationData<T>(path: string, clearWhenHidden = path === INVITATION_ACCESS_API) {
  const [state, setState] = useState<{ status: 'loading' | 'denied' | 'error' } | { status: 'allowed'; data: T }>({ status: 'loading' })
  useEffect(() => {
    let pending: AbortController | undefined
    function refresh() {
      pending?.abort()
      const request = new AbortController()
      pending = request
      void invitationFetch(path, { signal: request.signal }).then(async response => {
        if (!response.ok) {
          if (!request.signal.aborted) setState({ status: response.status === 404 ? 'denied' : 'error' })
          return
        }
        const data = await response.json() as T
        if (!request.signal.aborted) setState({ status: 'allowed', data })
      }).catch(() => { if (!request.signal.aborted) setState({ status: 'error' }) })
    }
    function hide() { pending?.abort(); setState({ status: 'loading' }) }
    function visible() { if (!document.hidden) refresh(); else if (clearWhenHidden) hide() }
    function contextChanged() { hide(); if (!document.hidden) refresh() }
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', refresh)
    window.addEventListener(INVITATION_CONTEXT_CHANGE, contextChanged)
    document.addEventListener('visibilitychange', visible)
    refresh()
    return () => {
      pending?.abort()
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener(INVITATION_CONTEXT_CHANGE, contextChanged)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [path, clearWhenHidden])
  return state
}

export function useSiteContent() {
  const [site, setSite] = useState<SiteContent>({})
  useEffect(() => {
    let active = true
    let pending: AbortController | undefined
    function refresh() {
      pending?.abort()
      const request = new AbortController()
      pending = request
      void fetch(CONTENT_API, { signal: request.signal, cache: 'no-store', credentials: 'omit', mode: 'same-origin', redirect: 'error' })
        .then(response => response.ok ? response.json() as Promise<SiteContent> : {})
        .then(result => { if (active && !request.signal.aborted) setSite(result) })
        .catch(() => { if (active && !request.signal.aborted) setSite({}) })
    }
    const visible = () => { if (!document.hidden) refresh() }
    window.addEventListener('pageshow', refresh)
    document.addEventListener('visibilitychange', visible)
    refresh()
    return () => {
      active = false
      pending?.abort()
      window.removeEventListener('pageshow', refresh)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [])
  return site
}

export function StoryBlocks({ content, illustration, renderImage, editorial = Boolean(illustration) }: {
  content: StoryContent; illustration?: ReactNode; renderImage?: (image: StoryImage) => ReactNode; editorial?: boolean
}) {
  function chapter({ title, body }: StoryBlock, index: number) {
    return <section className={editorial ? 'story-chapter-text' : 'content-panel'} key={index}>
      {editorial && index === 0 && <span className="photo-journey-eyebrow">O começo de tudo</span>}
      <h2>{title}</h2><p className="editorial-text">{body}</p>
    </section>
  }
  if (renderImage && content.blocks.some(block => block.image)) {
    return <div className="story-chapters">{content.blocks.map((block, index) =>
      <div className={block.image ? 'story-chapter' : 'story-chapter story-chapter-without-photo'} key={index}>
        {block.image && <div className="story-photo">{renderImage(block.image)}</div>}
        {chapter(block, index)}
      </div>)}</div>
  }
  return <div className={illustration ? 'story-chapter' : 'content-sections'}>
    {illustration}
    {content.blocks.map(chapter)}
  </div>
}

export function EventInformation({ content }: { content?: EventPublic }) {
  const details = content?.details
  return <section className="content-panel" aria-label="Informações do evento">
    <h2>Informações do evento</h2>
    <dl className="event-details">
      <div><dt>Data e horário</dt><dd>{details ? <time dateTime={new Date(details.eventAt).toISOString()}>
        {eventDate(details.eventAt, details.timeZone)} ({details.timeZone})
      </time> : 'A definir'}</dd></div>
      <div><dt>Local</dt><dd>{details?.venue && details.address ? <>{details.venue}<br />{details.address}</> : 'A definir'}</dd></div>
    </dl>
    {details?.mapUrl ? <a className="text-link" href={details.mapUrl} target="_blank" rel="noopener noreferrer">Abrir endereço no mapa (link externo)</a>
      : <p>O mapa ficará disponível após a aprovação do endereço.</p>}
    {content?.instructions && <p className="editorial-text">{content.instructions}</p>}
  </section>
}

export function LodgingItems({ content }: { content: LodgingContent }) {
  return <div className="content-sections">{(['LODGING', 'TRANSPORT'] as const).map(kind => {
    const items = content.items.filter(item => item.kind === kind)
    return items.length ? <section className="content-panel" key={kind}>
      <h3>{kind === 'LODGING' ? 'Opções de hospedagem' : 'Orientações de transporte'}</h3>
      {items.map(({ title, body, url }, index) => <article className="event-paper-row" key={index}>
        <span className="event-paper-seal" aria-hidden="true">{kind === 'LODGING' ? '⌂' : '↗'}</span>
        <div>
          <h4>{title}</h4><p className="editorial-text">{body}</p>
          {url && <a className="text-link event-lodging-link" href={url} target="_blank" rel="noopener noreferrer">
            Abrir site de {title} (link externo)<span aria-hidden="true">&nbsp;↗</span>
          </a>}
        </div>
      </article>)}
    </section> : null
  })}</div>
}

export function FaqItems({ content }: { content: FaqContent }) {
  return <>{content.items.map(({ question, answer }) => <details key={question}>
    <summary tabIndex={0}>{question}</summary><p className="editorial-text">{answer}</p>
  </details>)}</>
}
