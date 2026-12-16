import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { invitationEntry, type PublicPath } from '../shared/publicRoutes'
import { SiteLink } from './SiteLayout'
import { EventCards } from './EventCards'
import { RsvpPanel } from './rsvp/RsvpPanel'
import { GiftsPanel } from './gifts/GiftsPanel'
import { Gallery } from './Gallery'
import { Mural } from './Mural'
import { FaqItems, StoryBlocks, useInvitationData, useSiteContent } from './SiteContentViews'
import { INVITED_CONTENT_API, STORY_MEDIA_API, type SiteContent, type StoryContent, type StoryImage } from '../shared/siteContent'
import { invitationFetch } from './rsvp/client'
import { GIFTS_API, type GiftProtection } from '../shared/gifts'
import { Revocation } from './gifts/Messages'
import { GuestPhotoUpload, GuestPhotoWithdrawal } from './GuestPhotos'
import './photo-journey.css'
import './home.css'
import './story.css'
import './event.css'
import './privacy.css'
import { HomeArtwork } from './HomeArtwork'
import { GamesCards } from './GamesCards'
import { GAMES_API, type GameId } from '../shared/games'

const highlights = [
  { href: '/historia', title: 'Nossa história', label: 'Conheça', description: 'De onde viemos e para onde vamos.' },
  { href: '/evento', title: 'O evento', label: 'Planeje', description: 'Cerimônia, recepção e hospedagem.' },
  { href: '/galeria', title: 'Nosso álbum', label: 'Recorde', description: 'As fotos e memórias desse dia.' },
] as const

export function HomePage() {
  const { home } = useSiteContent()
  const welcome = home?.welcome || 'Que alegria ter você aqui!'
  const welcomeTitle = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    const heading = welcomeTitle.current
    if (!heading) return
    const text = document.createRange()
    text.selectNodeContents(heading)
    const fitWelcome = () => {
      // Keep the prototype's natural wrapping unless the published title would leave the viewport.
      heading.removeAttribute('data-wrap-long-word')
      const width = document.documentElement.clientWidth
      const right = heading.getBoundingClientRect().left + heading.scrollWidth
      heading.toggleAttribute('data-wrap-long-word', text.getBoundingClientRect().left < 0 || right > width)
    }
    fitWelcome()
    const observer = new ResizeObserver(fitWelcome)
    observer.observe(heading)
    return () => observer.disconnect()
  }, [welcome])
  return (
    <>
      <section className="home-hero" aria-labelledby="nomes">
        <HomeArtwork hero={home?.hero} />
        <div className="hero-copy">
          <p className="home-eyebrow editorial-text">{home?.headline || 'Nosso casamento'}</p>
          <h1 id="nomes" aria-label="Luzia e Marcio">Luzia <em>&amp;</em> Marcio</h1>
          <p className="hero-note editorial-text">{home?.introduction || 'Mensagem de boas-vindas provisória'}</p>
          <div className="home-hero-actions">
            <SiteLink href="/convite">Abrir meu convite</SiteLink>
            <SiteLink href="/evento">Conhecer o evento</SiteLink>
          </div>
        </div>
      </section>
      <section className="home-overview" aria-labelledby="boas-vindas">
        <div className="home-welcome">
          <span className="home-eyebrow">Com carinho</span>
          <h2 id="boas-vindas" ref={welcomeTitle}>{welcome}</h2>
        </div>
        <ul className="overview-grid">
          {highlights.map(({ href, title, label, description }, index) => (
            <li key={href}>
              <SiteLink href={href} className="overview-link">
                <span aria-hidden="true">{String(index + 1).padStart(2, '0')} / {label}</span>
                <strong>{title}</strong>
                <small>{description}</small>
              </SiteLink>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

function Page({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return (
    <div className="site-container inner-page">
      <header className="page-heading">
        <h1>{title}</h1>
        {intro && <p>{intro}</p>}
      </header>
      {children}
    </div>
  )
}

function Placeholder({ title = 'Em preparação', children }: { title?: string; children: ReactNode }) {
  return (
    <section className="content-panel placeholder">
      <h2>{title}</h2>
      {children}
    </section>
  )
}

function StoryPhoto({ image }: { image: StoryImage }) {
  const [source, setSource] = useState<string>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const request = new AbortController()
    let objectUrl: string | undefined
    void invitationFetch(STORY_MEDIA_API + '/' + image.id, { signal: request.signal }).then(async response => {
      if (!response.ok) throw new Error('Foto indisponível')
      const body = await response.blob()
      if (request.signal.aborted) return
      objectUrl = URL.createObjectURL(body)
      setSource(objectUrl)
    }).catch(() => { if (!request.signal.aborted) setFailed(true) })
    return () => {
      request.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [image.id])
  return !failed && source ? <img src={source} alt={image.alt} decoding="async" onError={() => setFailed(true)} />
    : <div className="story-photo-placeholder">{failed ? 'Foto indisponível.' : 'Carregando foto…'}</div>
}

function PublishedStory({ content }: { content: StoryContent }) {
  const { home } = useSiteContent()
  return <>
    <StoryBlocks content={content} illustration={<div className="story-photo"><HomeArtwork hero={home?.hero} /></div>}
      renderImage={image => <StoryPhoto key={image.id} image={image} />} />
    <section className="story-ending">
      <h2>O melhor ainda está por vir</h2>
      <p>Vamos celebrar juntos</p>
    </section>
  </>
}

function StoryPage() {
  const access = useInvitationData<SiteContent>(INVITED_CONTENT_API, true)
  if (access.status !== 'allowed') return <InvitationGate title="Nossa história" status={access.status} />
  const { story } = access.data
  return (
    <div className="story-page">
      <EditorialHeading title="Nossa história" intro="Alguns capítulos que nos trouxeram até aqui." />
      {story?.blocks.length ? <PublishedStory content={story} /> : <Placeholder title="Texto provisório">
        <p>Este espaço está reservado à história de Luzia e Marcio. O texto será publicado depois da revisão dos noivos.</p>
      </Placeholder>}
    </div>
  )
}

function EventPage() {
  const access = useInvitationData<SiteContent>(INVITED_CONTENT_API)
  if (access.status !== 'allowed') return <InvitationGate title="O evento" status={access.status} />
  const { event, lodging, faq } = access.data
  return (
    <div className="event-page">
      <EditorialHeading title="O evento" intro="Tudo o que você precisa saber para comemorar com a gente." />
      {event?.notice && <p className="event-lead editorial-text">{event.notice}</p>}
      <EventCards event={event} lodging={lodging} />
      <section className="event-faq faq" aria-labelledby="perguntas">
        <h2 id="perguntas">Perguntas frequentes</h2>
        {faq?.items.length ? <FaqItems content={faq} /> : <p>As respostas serão publicadas após revisão.</p>}
      </section>
    </div>
  )
}

const gameArtwork: Record<GameId, string> = {
  melvin: '/visual/games-melvin.webp', quiz: '/visual/games-quiz.webp',
  bouquet: '/visual/games-bouquet.webp', tie: '/visual/games-tie.webp',
}

function GamesPage() {
  const access = useInvitationData<{ items: GameId[] }>(GAMES_API, true)
  if (access.status !== 'allowed') return <InvitationGate title="Games" status={access.status} entry={invitationEntry('/games')} />
  return <div className="event-page">
    <EditorialHeading title="Games" intro="Brincadeiras para entrar no clima do casamento." />
    <GamesCards items={access.data.items} artwork={gameArtwork} />
  </div>
}

function GalleryPage() {
  return <PhotoJourney title="Nosso álbum de recordações" intro="Cada página guarda um capítulo. Passe para outro álbum como quem vira as páginas de um livro.">
    <Gallery />
  </PhotoJourney>
}

function EditorialHeading({ title, intro }: { title: string; intro: string }) {
  return <header className="photo-journey-heading">
    <span className="photo-journey-eyebrow">Luzia &amp; Marcio</span>
    <h1>{title}</h1><p>{intro}</p>
  </header>
}

function PhotoJourney({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return <div className="photo-journey">
    <EditorialHeading title={title} intro={intro} />
    {children}
  </div>
}

function SendPhotosPage() {
  return <PhotoJourney title="Enviar fotos" intro="Ajude a preencher nosso livro de memórias. As fotos serão avaliadas antes de aparecer na galeria.">
    <div className="photo-upload-grid">
      <GuestPhotoUpload />
      <section className="photo-journey-card" aria-labelledby="photo-instructions">
        <h2 id="photo-instructions">Como funciona?</h2>
        <p><strong>1.</strong> Escolha as fotos e autorize o compartilhamento.</p>
        <p><strong>2.</strong> Os noivos analisam cada imagem.</p>
        <p><strong>3.</strong> Apenas fotos aprovadas entram no álbum.</p>
        <p><strong>4.</strong> Você recebe <strong>um comprovante privado por foto</strong>. Para solicitar a retirada, abra Privacidade pelo rodapé.</p>
        <p className="photo-journey-notice">As fotos são enviadas para análise. Guarde os comprovantes para solicitar a retirada quando precisar.</p>
      </section>
    </div>
  </PhotoJourney>
}

function GiftsPage() {
  const access = useInvitationData<GiftProtection>(`${GIFTS_API}/protection`)
  if (access.status !== 'allowed') return <InvitationGate title="Presentes" status={access.status} />
  return (
    <PhotoJourney title="Presentes" intro="Nossa lista é simbólica e feita com carinho. Você pode escolher um presente e deixar um recado para os noivos.">
      <GiftsPanel />
    </PhotoJourney>
  )
}

export function InvitationGate({ title, status, entry }: { title: string; entry?: string; status: 'loading' | 'denied' | 'error' }) {
  return <Page title={title}>
    {status === 'loading' ? <p role="status">Verificando convite…</p> : <section className="content-panel">
      <h2>{status === 'denied' ? 'Acesso restrito' : 'Acesso indisponível'}</h2>
      <p>Abra o link enviado pelos noivos ou informe o código do convite para acessar esta página.</p>
      <a href={entry ?? "/convite"} className="text-link">Ir para meu convite</a>
    </section>}
  </Page>
}

function PrivacyPage() {
  useLayoutEffect(() => {
    const focusWithdrawal = () => {
      if (window.location.hash !== '#retirar-autorizacao') return
      const heading = document.getElementById('retirar-autorizacao')
      heading?.focus({ preventScroll: true })
      heading?.scrollIntoView({ block: 'start' })
    }
    focusWithdrawal()
    window.addEventListener('hashchange', focusWithdrawal)
    return () => window.removeEventListener('hashchange', focusWithdrawal)
  }, [])
  return (
    <PhotoJourney title="Privacidade" intro="Seus dados e autorizações devem estar sob seu controle.">
      <div className="privacy-panels">
        <GuestPhotoWithdrawal />
        <Revocation />
      </div>
      <section className="photo-journey-card privacy-protection" aria-labelledby="protecao-de-dados">
        <h2 id="protecao-de-dados">Proteção de dados</h2>
        <p>Informações provisórias. O aviso de privacidade será publicado antes da coleta de dados.</p>
        <p>O canal de atendimento para terceiros ou pessoas sem comprovante será definido na revisão do aviso de privacidade.</p>
        <h3 id="encerramento">Encerramento e retenção</h3>
        <p>O site será desativado logo após o casamento. Os dados pessoais sob controle do projeto serão excluídos em até três meses de calendário após a data efetiva do evento, observadas as obrigações legais aplicáveis.</p>
      </section>
    </PhotoJourney>
  )
}

function InvitationPage() {
  return <div className="site-container invitation-journey"><RsvpPanel mode="invitation" /></div>
}

export const pages = {
  '/': HomePage,
  '/historia': StoryPage,
  '/evento': EventPage,
  '/games': GamesPage,
  '/galeria': GalleryPage,
  '/enviar-fotos': SendPhotosPage,
  '/presentes': GiftsPage,
  '/mural': Mural,
  '/privacidade': PrivacyPage,
  '/convite': InvitationPage,
  '/rsvp': () => <div className="site-container invitation-journey">
    <SiteLink href="/convite" className="rsvp-back">← Voltar ao Meu Convite</SiteLink>
    <RsvpPanel mode="rsvp" />
  </div>,
} satisfies Record<PublicPath, () => ReactNode>

export function PreparationPage() {
  return (
    <Page title="Em preparação">
      <SiteLink href="/" className="text-link">Voltar ao início</SiteLink>
    </Page>
  )
}
