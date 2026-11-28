import type { ReactNode } from 'react'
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
import { GuestPhotoWithdrawal } from './GuestPhotos'

const highlights = [
  { href: '/nossa-historia', description: 'O espaço dedicado à história de Luzia e Marcio.' },
  { href: '/evento', description: 'Data, horário e local da celebração.' },
  { href: '/hospedagem', description: 'Orientações para planejar a viagem e a estadia.' },
  { href: '/galeria', description: 'O espaço reservado às fotografias que forem aprovadas.' },
  { href: '/presentes', description: 'Informações sobre a lista simbólica.' },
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
        <div className="hero-art" aria-hidden="true">
          <img
            src="/visual/floral-960.webp"
            srcSet="/visual/floral-560.webp 560w, /visual/floral-960.webp 960w"
            sizes="(min-width: 64rem) 28rem, (min-width: 48rem) 44vw, (min-width: 30rem) 26rem, 90vw"
            width={960}
            height={1200}
            fetchPriority="high"
            alt=""
          />
        </div>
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
  if (access.status !== 'allowed') return <InvitationGate title="O evento" status={access.status} />
  const { event } = access.data
  return (
    <Page title="O evento" intro={event?.notice || 'Consulte aqui os detalhes da celebração quando forem confirmados.'}>
      <EventInformation content={event} />
      <EventExtras />
      <SiteLink href="/hospedagem" className="text-link">Ver hospedagem e perguntas frequentes</SiteLink>
    </Page>
  )
}

function LodgingPage() {
  const access = useInvitationData<SiteContent>(INVITED_CONTENT_API)
  if (access.status !== 'allowed') return <InvitationGate title="Hospedagem" status={access.status} />
  const { lodging, faq } = access.data
  return (
    <Page title="Hospedagem" intro="Orientações para quem vai planejar a viagem e a estadia.">
      {lodging?.items.length ? <LodgingItems content={lodging} /> : <Placeholder title="Informações provisórias">
        <p>As sugestões de hospedagem e orientações de transporte serão publicadas após revisão.</p>
      </Placeholder>}
      <section className="faq" aria-labelledby="perguntas">
        <h2 id="perguntas">Perguntas frequentes</h2>
        {faq?.items.length ? <FaqItems content={faq} /> : <><p>Respostas provisórias</p>
        <details>
          <summary tabIndex={0}>Onde vou encontrar o endereço e o horário?</summary>
          <p>As informações aprovadas ficarão na página <SiteLink href="/evento">O evento</SiteLink>.</p>
        </details>
        <details>
          <summary tabIndex={0}>Haverá orientações de transporte?</summary>
          <p>As orientações de transporte estão em preparação.</p>
        </details></>}
      </section>
    </Page>
  )
}

function GalleryPage() {
  return (
    <Page title="Galeria">
      <Gallery />
    </Page>
  )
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
  return (
    <Page title="Meu convite">
      <RsvpPanel />
    </Page>
  )
}

export const pages = {
  '/': HomePage,
  '/nossa-historia': StoryPage,
  '/evento': EventPage,
  '/hospedagem': LodgingPage,
  '/galeria': GalleryPage,
  '/presentes': GiftsPage,
  '/mural': () => <Page title="Mural"><Mural /></Page>,
  '/privacidade': PrivacyPage,
  '/convite': InvitationPage,
} satisfies Record<PublicPath, () => ReactNode>

export function PreparationPage() {
  return (
    <Page title="Em preparação">
      <SiteLink href="/" className="text-link">Voltar ao início</SiteLink>
    </Page>
  )
}
