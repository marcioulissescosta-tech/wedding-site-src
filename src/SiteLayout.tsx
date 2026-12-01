import { useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { primaryLinks, publicRoutes, type PublicPath } from '../shared/publicRoutes'
import { EventCountdown } from './EventCountdown'

type SiteLinkProps = Omit<ComponentPropsWithoutRef<'a'>, 'href'> & { href: PublicPath }
const invitationLinks = ['/', '/historia', '/evento', '/galeria', '/presentes', '/mural', '/privacidade'] as const
const homeLinks = [...invitationLinks, '/convite'] as const

export function SiteLink(props: SiteLinkProps) {
  // Explicit tabindex keeps native links in WebKit's default keyboard navigation.
  return <a tabIndex={0} {...props} />
}

function SiteHeader({ current, invitation, editorial }: { current: PublicPath | undefined; invitation: boolean; editorial: boolean }) {
  const themed = invitation || editorial
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)

  return (
    <header
      className="site-header"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open && toggle.current?.getClientRects().length) {
          event.preventDefault()
          setOpen(false)
          toggle.current.focus()
        }
      }}
    >
      <div className="site-container header-inner">
        <SiteLink
          href="/"
          className="wordmark"
          aria-label="Luzia e Marcio — início"
          onClick={() => setOpen(false)}
        >
          Luzia <span>&amp;</span> Marcio
        </SiteLink>
        <button
          ref={toggle}
          type="button"
          className="menu-toggle"
          aria-controls="site-navigation"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {themed && <span aria-hidden="true">☰</span>} Menu {!themed && <span className="menu-glyph" aria-hidden="true" />}
        </button>
        <nav id="site-navigation" className="site-nav" data-open={open} aria-label="Principal">
          <ul>
            {(current === '/' ? homeLinks : themed ? invitationLinks : primaryLinks).map((href) => (
              <li key={href}>
                <SiteLink
                  href={href}
                  aria-current={current === href ? 'page' : undefined}
                  className={href === '/convite' ? 'invitation-link' : undefined}
                  onClick={() => setOpen(false)}
                >
                  {publicRoutes[href]}
                </SiteLink>
              </li>
            ))}
          </ul>
        </nav>
        {themed && <SiteLink href="/convite" className={invitation ? 'invitation-shortcut' : 'photo-journey-shortcut'} aria-current={current === '/convite' ? 'page' : undefined}>Meu Convite</SiteLink>}
        {current === '/' && <SiteLink href="/convite" className="home-invitation-shortcut">Meu Convite</SiteLink>}
      </div>
    </header>
  )
}

function SiteFooter({ current, invitation, editorial }: { current: PublicPath | undefined; invitation: boolean; editorial: boolean }) {
  if (invitation || editorial || current === '/') return <footer className={invitation ? 'invitation-footer' : 'photo-journey-footer'}>
    <p>Luzia &amp; Marcio · <SiteLink href="/privacidade">Privacidade e retirada de autorização</SiteLink></p>
    {current === '/' && import.meta.env.MODE === 'demo-local' && <p>Demonstração local com dados e imagens fictícios. As imagens são usadas apenas para homologação.</p>}
    {current === '/historia' && import.meta.env.MODE === 'demo-local' && <p>Demonstração local com dados e imagens fictícios.</p>}
    <EventCountdown />
  </footer>
  return (
    <footer className="site-footer">
      <div className="site-container footer-inner">
        <p className="wordmark">Luzia <span>&amp;</span> Marcio</p>
        <EventCountdown />
        <SiteLink href="/privacidade" aria-current={current === '/privacidade' ? 'page' : undefined}>
          Privacidade
        </SiteLink>
      </div>
    </footer>
  )
}

export function SiteLayout({ current, children }: { current: PublicPath | undefined; children: ReactNode }) {
  const invitation = current === '/convite' || current === '/rsvp'
  const editorial = current === '/historia' || current === '/evento' || current === '/galeria' || current === '/enviar-fotos'
    || current === '/presentes' || current === '/mural' || current === '/privacidade'
  const home = current === '/'
  const topNotice = invitation || editorial || home
  const demo = import.meta.env.MODE === 'demo-local' && <p className="demo-notice" role="status">{topNotice
    ? 'DEMONSTRAÇÃO LOCAL · DADOS E IMAGENS FICTÍCIOS · NENHUM DADO É ENVIADO PARA SERVIÇOS EXTERNOS'
    : 'DEMONSTRAÇÃO LOCAL — DADOS FICTÍCIOS'}</p>
  return (
    <div className="site-layout" data-home={home || undefined} data-invitation-journey={invitation || undefined} data-editorial-layout={editorial || undefined}>
      <a className="skip-link" href="#conteudo" tabIndex={0}>Pular para o conteúdo</a>
      {topNotice && demo}
      <SiteHeader current={current} invitation={invitation} editorial={editorial} />
      <main id="conteudo" tabIndex={-1}>{!topNotice && demo}{children}</main>
      <SiteFooter current={current} invitation={invitation} editorial={editorial} />
    </div>
  )
}
