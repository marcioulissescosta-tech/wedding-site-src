import { useEffect } from 'react'
import { invitationEntry, lodgingDestination, publicPath, publicRoutes, restrictedPath, type RestrictedPath } from '../shared/publicRoutes'
import { InvitationGate, pages, PreparationPage } from './PublicPages'
import { SiteLayout } from './SiteLayout'
import { useInvitationData } from './SiteContentViews'
import { INVITATION_ACCESS_API } from '../shared/rsvp'
import { pendingInvitationDestination } from './rsvp/client'

function RestrictedPage({ path }: { path: RestrictedPath }) {
  const access = useInvitationData(INVITATION_ACCESS_API)
  const entry = invitationEntry(path === '/evento' && window.location.hash === '#hospedagem' ? lodgingDestination : path)
  useEffect(() => {
    // The navigation cookie can belong to another tab. Resume only after this tab's context is verified.
    if (access.status === 'denied') window.location.replace(entry)
  }, [access.status, entry])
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
  if (access.status !== 'allowed') return <InvitationGate title={publicRoutes[path]} status={access.status} entry={entry} />
  const Page = pages[path]
  return <Page />
}

export function App() {
  const current = publicPath(window.location.pathname)
  const CurrentPage = current ? pages[current] : PreparationPage

  useEffect(() => {
    if (current && current !== '/') {
      const label = current === '/convite' && pendingInvitationDestination() ? 'Acesso por convite' : publicRoutes[current]
      document.title = `${label} | Luzia e Marcio`
    }
  }, [current])

  return (
    <SiteLayout current={current}>
      {current && restrictedPath(current) ? <RestrictedPage path={current} /> : <CurrentPage />}
    </SiteLayout>
  )
}
