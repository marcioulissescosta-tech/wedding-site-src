import { useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { primaryLinks, publicRoutes, type PublicPath } from '../shared/publicRoutes'
import { EventCountdown } from './EventCountdown'

type SiteLinkProps = Omit<ComponentPropsWithoutRef<'a'>, 'href'> & { href: PublicPath }
const photoLinks = ['/', '/historia', '/evento', '/galeria', '/presentes', '/mural', '/privacidade'] as const

export function SiteLink(props: SiteLinkProps) {
  // Explicit tabindex keeps native links in WebKit's default keyboard navigation.
  return <a tabIndex={0} {...props} />
}

function SiteHeader({ current, photoJourney }: { current: PublicPath | undefined; photoJourney: boolean }) {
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
          {photoJourney && <span aria-hidden="true">☰</span>} Menu {!photoJourney && <span className="menu-glyph" aria-hidden="true" />}
        </button>
        <nav id="site-navigation" className="site-nav" data-open={open} aria-label="Principal">
          <ul>
            {(photoJourney ? photoLinks : primaryLinks).map((href) => (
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
        {photoJourney && <SiteLink href="/convite" className="photo-journey-shortcut" aria-current={current === '/convite' ? 'page' : undefined}>Meu Convite</SiteLink>}
      </div>
    </header>
  )
}

function SiteFooter({ current, photoJourney }: { current: PublicPath | undefined; photoJourney: boolean }) {
  if (photoJourney) return <footer className="photo-journey-footer">
    <p>Luzia &amp; Marcio · <SiteLink href="/privacidade">Privacidade e retirada de autorização</SiteLink></p>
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
  const photoJourney = current === '/galeria' || current === '/enviar-fotos'
  const demo = import.meta.env.MODE === 'demo-local' && <p className="demo-notice" role="status">{photoJourney
    ? 'DEMONSTRAÇÃO LOCAL · DADOS E IMAGENS FICTÍCIOS · NENHUM DADO É ENVIADO PARA SERVIÇOS EXTERNOS'
    : 'DEMONSTRAÇÃO LOCAL — DADOS FICTÍCIOS'}</p>
  return (
    <div className="site-layout" data-photo-journey={photoJourney || undefined}>
      <a className="skip-link" href="#conteudo" tabIndex={0}>Pular para o conteúdo</a>
      {photoJourney && demo}
      <SiteHeader current={current} photoJourney={photoJourney} />
      <main id="conteudo" tabIndex={-1}>{!photoJourney && demo}{children}</main>
      <SiteFooter current={current} photoJourney={photoJourney} />
    </div>
  )
}
