import type { ReactNode } from 'react'
import { publicRoutes, type PublicPath } from '../shared/publicRoutes'
import { SiteLink } from './SiteLayout'

const highlights = [
  { href: '/nossa-historia', description: 'O espaço dedicado à história de Luzia e Marcio.' },
  { href: '/evento', description: 'Data, horário e local da celebração.' },
  { href: '/hospedagem', description: 'Orientações para planejar a viagem e a estadia.' },
  { href: '/galeria', description: 'O espaço reservado às fotografias que forem aprovadas.' },
  { href: '/presentes', description: 'Informações sobre a lista simbólica.' },
  { href: '/convite', description: 'Consulta e confirmação de presença em preparação.' },
] as const

export function HomePage() {
  return (
    <>
      <section className="site-container hero" aria-labelledby="nomes">
        <div className="hero-copy">
          <p className="eyebrow">Nosso casamento</p>
          <h1 id="nomes" aria-label="Luzia e Marcio">
            <span>Luzia</span>
            <span><em>&amp;</em> Marcio</span>
          </h1>
          <p className="hero-welcome">Que alegria ter você aqui!</p>
          <p className="hero-note">Mensagem de boas-vindas provisória</p>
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
  return (
    <Page title="Nossa história">
      <Placeholder title="Texto provisório">
        <p>Este espaço está reservado à história de Luzia e Marcio. O texto será publicado depois da revisão dos noivos.</p>
      </Placeholder>
    </Page>
  )
}

function EventPage() {
  return (
    <Page title="O evento" intro="Consulte aqui os detalhes da celebração quando forem confirmados.">
      <section className="content-panel" aria-labelledby="detalhes">
        <h2 id="detalhes">Informações do evento</h2>
        <dl className="event-details">
          <div><dt>Data e horário</dt><dd>A definir</dd></div>
          <div><dt>Local</dt><dd>A definir</dd></div>
        </dl>
        <p>O mapa ficará disponível após a aprovação do endereço.</p>
      </section>
      <SiteLink href="/hospedagem" className="text-link">Ver hospedagem e perguntas frequentes</SiteLink>
    </Page>
  )
}

function LodgingPage() {
  return (
    <Page title="Hospedagem" intro="Orientações para quem vai planejar a viagem e a estadia.">
      <Placeholder title="Informações provisórias">
        <p>As sugestões de hospedagem e orientações de transporte serão publicadas após revisão.</p>
      </Placeholder>
      <section className="faq" aria-labelledby="perguntas">
        <h2 id="perguntas">Perguntas frequentes</h2>
        <p>Respostas provisórias</p>
        <details>
          <summary tabIndex={0}>Onde vou encontrar o endereço e o horário?</summary>
          <p>As informações aprovadas ficarão na página <SiteLink href="/evento">O evento</SiteLink>.</p>
        </details>
        <details>
          <summary tabIndex={0}>Haverá orientações de transporte?</summary>
          <p>As orientações de transporte estão em preparação.</p>
        </details>
      </section>
    </Page>
  )
}

function GalleryPage() {
  return (
    <Page title="Galeria">
      <Placeholder><p>As fotografias aparecerão aqui após aprovação para publicação.</p></Placeholder>
    </Page>
  )
}

function GiftsPage() {
  return (
    <Page title="Presentes" intro="Este espaço será dedicado à lista de presentes simbólicos.">
      <Placeholder><p>A apresentação da lista e as instruções para convidados serão publicadas após revisão.</p></Placeholder>
    </Page>
  )
}

function PrivacyPage() {
  return (
    <Page title="Privacidade" intro="Informações provisórias. O aviso de privacidade será publicado antes da coleta de dados.">
      <section className="content-panel" aria-labelledby="encerramento">
        <h2 id="encerramento">Encerramento e retenção</h2>
        <p>O site será desativado logo após o casamento. Os dados pessoais sob controle do projeto serão excluídos em até três meses de calendário após a data efetiva do evento, observadas as obrigações legais aplicáveis.</p>
      </section>
    </Page>
  )
}

function InvitationPage() {
  return (
    <Page title="Meu convite">
      <Placeholder><p>A consulta ao convite e a confirmação de presença ainda estão indisponíveis.</p></Placeholder>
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
