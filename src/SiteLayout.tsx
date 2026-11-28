import { useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { publicRoutes, type PublicPath } from '../shared/publicRoutes'
import { EventCountdown } from './EventCountdown'

const primaryLinks = ['/', '/nossa-historia', '/evento', '/hospedagem', '/galeria', '/presentes', '/mural', '/convite'] as const

type SiteLinkProps = Omit<ComponentPropsWithoutRef<'a'>, 'href'> & { href: PublicPath }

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
          Menu <span className="menu-glyph" aria-hidden="true" />
        </button>
        <nav id="site-navigation" className="site-nav" data-open={open} aria-label="Principal">
          <ul>
            {primaryLinks.map((href) => (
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
      </div>
    </header>
  )
}

function SiteFooter({ current }: { current: PublicPath | undefined }) {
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
  return (
    <div className="site-layout">
      <a className="skip-link" href="#conteudo" tabIndex={0}>Pular para o conteúdo</a>
      <SiteHeader current={current} />
      <main id="conteudo" tabIndex={-1}>{children}</main>
      <SiteFooter current={current} />
    </div>
  )
}
