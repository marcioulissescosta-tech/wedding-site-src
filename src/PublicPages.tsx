import { useEffect, useRef, type ReactNode } from 'react'
import { publicRoutes, type PublicPath } from '../shared/publicRoutes'
import { SiteLink } from './SiteLayout'
import { EventExtras } from './EventExtras'
import { RsvpPanel } from './rsvp/RsvpPanel'
import { GiftsPanel } from './gifts/GiftsPanel'
import { Gallery } from './Gallery'
import { Mural } from './Mural'
import { EventInformation, FaqItems, LodgingItems, StoryBlocks, useInvitationData, useSiteContent } from './SiteContentViews'
import { INVITED_CONTENT_API, type SiteContent } from '../shared/siteContent'
import { GIFTS_API, type GiftProtection } from '../shared/gifts'
import { Revocation } from './gifts/Messages'
import { GuestPhotoUpload, GuestPhotoWithdrawal } from './GuestPhotos'
import './photo-journey.css'
import { HomeArtwork } from './HomeArtwork'

const highlights = [
  { href: '/historia', description: 'O espaço dedicado à história de Luzia e Marcio.' },
  { href: '/evento', description: 'A celebração, hospedagem, transporte e perguntas frequentes.' },
  { href: '/presentes', description: 'Informações sobre a lista simbólica.' },
  { href: '/mural', description: 'Recados publicados para os noivos.' },
  { href: '/galeria', description: 'As fotografias aprovadas do evento.' },
  { href: '/convite', description: 'Use o código ou o link para consultar seu grupo e responder.' },
] as const

export function HomePage() {
  const { home } = useSiteContent()
  return (
    <>
      <section className="site-container hero" aria-labelledby="nomes">
        <div className="hero-copy">
          <p className="eyebrow editorial-text">{home?.headline || 'Nosso casamento'}</p>
          <h1 id="nomes" aria-label="Luzia e Marcio">
            <span>Luzia</span>
            <span><em>&amp;</em> Marcio</span>
          </h1>
          <p className="hero-welcome editorial-text">{home?.welcome || 'Que alegria ter você aqui!'}</p>
          <p className="hero-note editorial-text">{home?.introduction || 'Mensagem de boas-vindas provisória'}</p>
          <SiteLink href="/evento" className="button-primary">Informações do evento</SiteLink>
        </div>
        <HomeArtwork hero={home?.hero} />
      </section>
      <section className="home-overview" aria-labelledby="explorar">
        <div className="site-container">
          <h2 id="explorar">Explore o site</h2>
          <ul className="overview-grid">
            {highlights.map(({ href, description }) => (
              <li key={href}>
                <SiteLink href={href} className="overview-link">
                  <strong>{publicRoutes[href]}</strong>
                  <span>{description}</span>
                </SiteLink>
              </li>
            ))}
          </ul>
        </div>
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

function StoryPage() {
  const access = useInvitationData<SiteContent>(INVITED_CONTENT_API)
  if (access.status !== 'allowed') return <InvitationGate title="Nossa história" status={access.status} />
  const { story } = access.data
  return (
    <Page title="Nossa história">
      {story?.blocks.length ? <StoryBlocks content={story} /> : <Placeholder title="Texto provisório">
        <p>Este espaço está reservado à história de Luzia e Marcio. O texto será publicado depois da revisão dos noivos.</p>
      </Placeholder>}
    </Page>
  )
}

function EventPage() {
  const access = useInvitationData<SiteContent>(INVITED_CONTENT_API)
  const lodgingAnchor = useRef<HTMLElement>(null)
  useEffect(() => {
    if (access.status !== 'allowed' || location.hash !== '#hospedagem') return
    lodgingAnchor.current?.focus({ preventScroll: true })
    lodgingAnchor.current?.scrollIntoView()
  }, [access.status])
  if (access.status !== 'allowed') return <InvitationGate title="O evento" status={access.status} />
  const { event, lodging, faq } = access.data
  return (
    <Page title="O evento" intro={event?.notice || 'Consulte aqui os detalhes da celebração quando forem confirmados.'}>
      <div className="event-sections">
        <EventInformation content={event} />
        <section ref={lodgingAnchor} id="hospedagem" tabIndex={-1} className="content-panel" aria-labelledby="hospedagem-titulo">
          <h2 id="hospedagem-titulo">Hospedagem e transporte</h2>
          {lodging?.items.length ? <LodgingItems content={lodging} /> : <p>As orientações serão publicadas após revisão.</p>}
        </section>
        <section className="content-panel faq" aria-labelledby="perguntas">
          <h2 id="perguntas">Perguntas frequentes</h2>
          {faq?.items.length ? <FaqItems content={faq} /> : <p>As respostas serão publicadas após revisão.</p>}
        </section>
        <EventExtras />
      </div>
    </Page>
  )
}

function GalleryPage() {
  return <PhotoJourney title="Nosso álbum de recordações" intro="Cada página guarda um capítulo. Passe para outro álbum como quem vira as páginas de um livro.">
    <Gallery />
  </PhotoJourney>
}

function PhotoJourney({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return <div className="photo-journey">
    <header className="photo-journey-heading">
      <span className="photo-journey-eyebrow">Luzia &amp; Marcio</span>
      <h1>{title}</h1><p>{intro}</p>
    </header>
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
        <p><strong>4.</strong> Você recebe <strong>um comprovante privado por foto</strong> e pode solicitar retirada em <SiteLink href="/privacidade">Privacidade</SiteLink>.</p>
        <p className="photo-journey-notice">As fotos são enviadas para análise. Guarde os comprovantes para solicitar a retirada quando precisar.</p>
      </section>
    </div>
  </PhotoJourney>
}

function GiftsPage() {
  const access = useInvitationData<GiftProtection>(`${GIFTS_API}/protection`)
  if (access.status !== 'allowed') return <InvitationGate title="Presentes" status={access.status} />
  return (
    <Page title="Presentes" intro="Escolha um presente simbólico. O mesmo item pode ser escolhido por mais de uma pessoa.">
      <GiftsPanel />
    </Page>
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
  return (
    <Page title="Privacidade" intro="Informações provisórias. O aviso de privacidade será publicado antes da coleta de dados.">
      <section className="content-panel" aria-labelledby="encerramento">
        <h2 id="encerramento">Encerramento e retenção</h2>
        <p>O site será desativado logo após o casamento. Os dados pessoais sob controle do projeto serão excluídos em até três meses de calendário após a data efetiva do evento, observadas as obrigações legais aplicáveis.</p>
        <Revocation />
        <GuestPhotoWithdrawal />
      </section>
    </Page>
  )
}

function InvitationPage() {
  return <div className="site-container invitation-journey"><RsvpPanel mode="invitation" /></div>
}

export const pages = {
  '/': HomePage,
  '/historia': StoryPage,
  '/evento': EventPage,
  '/galeria': GalleryPage,
  '/enviar-fotos': SendPhotosPage,
  '/presentes': GiftsPage,
  '/mural': () => <Page title="Mural"><Mural /></Page>,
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
