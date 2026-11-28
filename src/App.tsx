import { useEffect } from 'react'
import { invitationEntry, publicPath, publicRoutes, restrictedPath, type RestrictedPath } from '../shared/publicRoutes'
import { InvitationGate, pages, PreparationPage } from './PublicPages'
import { SiteLayout } from './SiteLayout'
import { useInvitationData } from './SiteContentViews'
import { INVITATION_ACCESS_API } from '../shared/rsvp'

function RestrictedPage({ path }: { path: RestrictedPath }) {
  const access = useInvitationData(INVITATION_ACCESS_API)
  useEffect(() => {
    // The navigation cookie can belong to another tab. Resume only after this tab's context is verified.
    if (path === '/rsvp' && access.status === 'denied') window.location.replace(invitationEntry(path))
  }, [access.status, path])
  useEffect(() => {
    const hide = () => document.getElementById('root')?.setAttribute('hidden', '')
    const revalidate = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload() }
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', revalidate)
    return () => {
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', revalidate)
    }
  }, [])
  if (access.status !== 'allowed') return <InvitationGate title={publicRoutes[path]} status={access.status} entry={invitationEntry(path)} />
  const Page = pages[path]
  return <Page />
}

export function App() {
  const current = publicPath(window.location.pathname)
  const CurrentPage = current ? pages[current] : PreparationPage

  useEffect(() => {
    if (current && current !== '/') {
      document.title = `${publicRoutes[current]} | Luzia e Marcio`
    }
  }, [current])

  return (
    <SiteLayout current={current}>
      {import.meta.env.MODE === 'demo-local' && <p className="demo-notice" role="status">DEMONSTRAÇÃO LOCAL — DADOS FICTÍCIOS</p>}
      {current && restrictedPath(current) ? <RestrictedPage path={current} /> : <CurrentPage />}
    </SiteLayout>
  )
}
