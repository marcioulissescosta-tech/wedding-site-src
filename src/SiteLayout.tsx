import { useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { publicRoutes, type PublicPath } from '../shared/publicRoutes'
import { EventCountdown } from './EventCountdown'
import './site-shell.css'

type SiteLinkProps = Omit<ComponentPropsWithoutRef<'a'>, 'href'> & { href: PublicPath }
const navigationLinks = ['/', '/historia', '/evento', '/galeria', '/presentes', '/mural', '/privacidade', '/convite'] as const

export function SiteLink(props: SiteLinkProps) {
  // Explicit tabindex keeps native links in WebKit's default keyboard navigation.
  return <a tabIndex={0} {...props} />
}

function SiteHeader({ current }: { current: PublicPath | undefined }) {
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
          <span aria-hidden="true">☰</span> Menu
        </button>
        <nav id="site-navigation" className="site-nav" data-open={open} aria-label="Principal">
          <ul>
            {navigationLinks.map((href) => (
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
        <SiteLink href="/convite" className="site-invitation-shortcut" aria-current={current === '/convite' ? 'page' : undefined}>Meu Convite</SiteLink>
      </div>
    </header>
  )
}

function SiteFooter() {
  return (
    <footer className="site-public-footer">
      <p>Luzia &amp; Marcio · <SiteLink href="/privacidade">Privacidade e retirada de autorização</SiteLink></p>
      {import.meta.env.MODE === 'demo-local' && (
        <p>Demonstração local com dados e imagens fictícios. As imagens são usadas apenas para homologação.</p>
      )}
      <EventCountdown />
    </footer>
  )
}

export function SiteLayout({ current, children }: { current: PublicPath | undefined; children: ReactNode }) {
  const invitation = current === '/convite' || current === '/rsvp'
  const editorial = current === '/historia' || current === '/evento' || current === '/galeria' || current === '/enviar-fotos'
    || current === '/presentes' || current === '/mural' || current === '/privacidade'
  const home = current === '/'
  return (
    <div className="site-layout" data-home={home || undefined} data-invitation-journey={invitation || undefined} data-editorial-layout={editorial || undefined}>
      <a className="skip-link" href="#conteudo" tabIndex={0}>Pular para o conteúdo</a>
      {import.meta.env.MODE === 'demo-local' && <p className="demo-notice" role="status">
        DEMONSTRAÇÃO LOCAL · DADOS E IMAGENS FICTÍCIOS · NENHUM DADO É ENVIADO PARA SERVIÇOS EXTERNOS
      </p>}
      <SiteHeader current={current} />
      <main id="conteudo" tabIndex={-1}>{children}</main>
      <SiteFooter />
    </div>
  )
}
