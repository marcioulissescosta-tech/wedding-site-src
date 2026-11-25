import { useEffect } from 'react'
import { publicPath, publicRoutes } from '../shared/publicRoutes'
import { pages, PreparationPage } from './PublicPages'
import { SiteLayout } from './SiteLayout'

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
      <CurrentPage />
    </SiteLayout>
  )
}
