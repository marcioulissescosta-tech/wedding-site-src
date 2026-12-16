import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import type { AdminSummary, EventOption, IssuedInvitation } from '../../shared/admin'
import { ADMIN_PAGES, adminPage, type AdminPagePath } from '../../shared/admin-pages'
import { messageFor } from './api'
import { Dialog, QueryFeedback, useQuery } from './components'
import type { Confirm, Run } from './forms'
import { GiftsAdmin } from './GiftsAdmin'
import { MessagesAdmin } from './MessagesAdmin'
import { GalleryAdmin } from './GalleryAdmin'
import { SiteContentAdmin } from './SiteContentAdmin'
import { GuestsPage } from './GuestsPage'
import { GuestMetrics } from './GuestPresentation'
import { GamesAdmin } from './GamesAdmin'

type Modal = { type: 'confirm'; title: string; description: string; action: () => Promise<void> }
  | { type: 'link'; value: IssuedInvitation }

const navIcons: Record<AdminPagePath, string> = {
  '/resumo': '◫',
  '/conteudo': '▤',
  '/convidados': '♧',
  '/presentes': '♡',
  '/mural': '☰',
  '/galeria': '▧',
  '/games': '◇',
}

function revealNavigationItem(item: HTMLAnchorElement) {
  const nav = item.closest<HTMLElement>('.admin-nav')!
  const sidebar = nav.parentElement!
  const scroller = [nav, sidebar].find(element => getComputedStyle(element).overflowX === 'auto')
  if (!scroller || scroller.scrollWidth <= scroller.clientWidth) return
  const link = item.getBoundingClientRect()
  const left = scroller.getBoundingClientRect().left + scroller.clientLeft
  const right = left + scroller.clientWidth
  if (link.left < left) scroller.scrollLeft += link.left - left
  else if (link.right > right) scroller.scrollLeft += link.right - right
}

function SummaryPage() {
  const [revision, retry] = useState(0)
  const summary = useQuery<AdminSummary>('/summary', revision)
  const totals = summary.data
  return <section className="guests-workspace rsvp-summary" id="resumo" aria-labelledby="summary-title">
    <header className="guest-context">
      <h2 id="summary-title">Resumo RSVP</h2>
    </header>
    {!totals && <div className="guest-surface">
      <div className="guest-surface-head">
        <QueryFeedback {...(summary.refreshing ? {} : summary)} />
        {summary.error && !summary.refreshing &&
          <button type="button" onClick={() => retry(current => current + 1)}>Tentar novamente</button>}
      </div>
    </div>}
    {totals && <>
      {totals.nominal === 0 && totals.additionalSlots === 0 && <p className="guest-muted">Ainda não há convidados ou vagas para acompanhar.</p>}
      <GuestMetrics stats={[
        ['Convidados', totals.nominal],
        ['Acompanhantes', totals.additionalSlots],
        ['A confirmar', totals.pendingNominal, `${totals.availableAdditionalSlots} vagas de acompanhante a preencher`],
        ['Rejeitados', totals.declined],
        ['Confirmados', totals.confirmed, `Nominais ${totals.confirmedNominal} · Acompanhantes ${totals.confirmedAdditional}`],
      ]} />
    </>}
  </section>
}

function AdminPage({ path, dirty, mark }: { path: AdminPagePath; dirty: boolean; mark: (value: boolean) => void }) {
  const [revision, revise] = useState(0)
  const [inviteRevision, reviseInvites] = useState(0)
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>()
  const [modal, setModal] = useState<Modal>()
  const busy = useRef(false)
  useEffect(() => {
    if (path !== '/convidados') return
    const dismiss = () => setModal(undefined)
    window.addEventListener('popstate', dismiss)
    return () => window.removeEventListener('popstate', dismiss)
  }, [path])
  const needsEvents = path !== '/resumo'
  const events = useQuery<EventOption[]>(needsEvents ? '/events' : undefined, revision)

  function runScoped(reviseScope: typeof revise): Run { return async (task, success) => {
    if (busy.current) return false
    busy.current = true
    setPending(true)
    setFeedback(undefined)
    try { await task(); setFeedback({ text: success, error: false }); return true }
    catch (error) { setFeedback({ text: messageFor(error), error: true }); return false }
    finally { reviseScope(value => value + 1); setPending(false); busy.current = false }
  } }
  const run = runScoped(revise)
  const runInvitation = runScoped(reviseInvites)
  const confirm: Confirm = (title, description, action) => setModal({ type: 'confirm', title, description, action })
  const showLink = (value: IssuedInvitation) => setModal({ type: 'link', value })

  const operations = { revision, pending, run, confirm }
  const notice = feedback && <p className="feedback" role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>

  return <>
    {path !== '/mural' && path !== '/galeria' && notice}
    {path === '/resumo' && <SummaryPage />}
    {path === '/conteudo' && <SiteContentAdmin events={events.data ?? []} {...operations} dirty={dirty} mark={mark} />}
    {path === '/convidados' && <GuestsPage events={events} inviteRevision={inviteRevision} runInvitation={runInvitation}
      showLink={showLink} {...operations} />}
    {path === '/presentes' && <GiftsAdmin events={events.data ?? []} {...operations} />}
    {path === '/mural' && <MessagesAdmin events={events.data ?? []} {...operations} dirty={dirty} mark={mark} notice={notice} />}
    {path === '/galeria' && <GalleryAdmin events={events.data ?? []} {...operations} notice={notice} />}
    {path === '/games' && <GamesAdmin events={events} {...operations} dirty={dirty} mark={mark} />}
    {modal?.type === 'confirm' && <Dialog key="confirm" title={modal.title} close={() => setModal(undefined)}
      className={path === '/mural' ? 'mural-admin-confirmation' : path === '/games' ? 'games-admin-confirm' : undefined}>
      <p>{modal.description}</p><div className="actions"><button autoFocus onClick={() => setModal(undefined)}>Cancelar</button>
        <button className="primary" onClick={() => { setModal(undefined); void modal.action() }}>Confirmar</button></div>
    </Dialog>}
    {modal?.type === 'link' && <Dialog key="link" title="Link do convite" close={() => setModal(undefined)}>
      <p>Compartilhe o link ou o código somente com o grupo. Ambos aparecem apenas nesta janela.</p>
      <div className="field"><label htmlFor="issued-link">Link de acesso</label><textarea id="issued-link" readOnly value={modal.value.link} rows={3} /></div>
      <div className="field"><label htmlFor="issued-code">Código do convite</label><input id="issued-code" readOnly value={modal.value.code} /></div>
      <div className="actions"><button onClick={() => {
        const field = document.getElementById('issued-link') as HTMLTextAreaElement
        field.focus(); field.select()
        void navigator.clipboard?.writeText(modal.value.link).catch(() => undefined)
      }}>Copiar ou selecionar link</button><button onClick={() => {
        const field = document.getElementById('issued-code') as HTMLInputElement
        field.focus(); field.select()
        void navigator.clipboard?.writeText(modal.value.code).catch(() => undefined)
      }}>Copiar ou selecionar código</button><button className="primary" onClick={() => setModal(undefined)}>Fechar link</button></div>
      <details>
        <summary>Texto para envio manual</summary>
        <div className="field"><label htmlFor="issued-invitation-text">Mensagem de convite</label>
          <textarea id="issued-invitation-text" readOnly rows={5} value={['Olá! Você recebeu um convite para o casamento de Luzia e Marcio. Abra o link ou digite o código na página Meu convite.', modal.value.link, `Código ${modal.value.code}`].join('\n\n')} />
        </div>
        <button onClick={() => {
          const field = document.getElementById('issued-invitation-text') as HTMLTextAreaElement
          field.focus(); field.select()
          void navigator.clipboard?.writeText(field.value).catch(() => undefined)
        }}>Copiar ou selecionar mensagem</button>
      </details>
    </Dialog>}
  </>
}

export function AdminApp() {
  const [page, setPage] = useState(() => adminPage(window.location.pathname) ?? ADMIN_PAGES[0])
  const shell = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const navigation = useRef<HTMLElement>(null)
  const previousPage = useRef(page.path)
  const [leaving, setLeaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const editingUrl = useRef('')
  const mark = useCallback((value: boolean) => {
    editingUrl.current = value ? window.location.href : ''
    setDirty(value)
  }, [])

  useEffect(() => {
    const restore = () => {
      const next = adminPage(window.location.pathname) ?? ADMIN_PAGES[0]
      if (page.path === next.path) return
      if (dirty && !window.confirm('Descartar alterações sem salvar?')) {
        window.history.pushState(null, '', editingUrl.current)
        return
      }
      mark(false)
      setPage(next)
    }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [dirty, mark, page.path])

  useLayoutEffect(() => {
    const clearOnLeave = () => {
      // Hide private content before the browser can freeze or paint this document again.
      if (shell.current) shell.current.hidden = true
      flushSync(() => setLeaving(true))
    }
    function revalidate(event: PageTransitionEvent) { if (event.persisted) window.location.reload() }
    window.addEventListener('pagehide', clearOnLeave)
    window.addEventListener('pageshow', revalidate)
    return () => {
      window.removeEventListener('pagehide', clearOnLeave)
      window.removeEventListener('pageshow', revalidate)
    }
  }, [])

  useEffect(() => {
    document.title = page.label + ' | Administração do casamento'
    const active = navigation.current?.querySelector<HTMLAnchorElement>('a[aria-current="page"]')
    if (active) revealNavigationItem(active)
    if (previousPage.current !== page.path) {
      previousPage.current = page.path
      heading.current?.focus({ preventScroll: true })
      window.scrollTo(0, 0)
    }
    const revealAfterResize = () => {
      const focused = navigation.current?.querySelector<HTMLAnchorElement>('a:focus')
      const item = focused ?? active
      if (item) revealNavigationItem(item)
    }
    window.addEventListener('resize', revealAfterResize)
    return () => window.removeEventListener('resize', revealAfterResize)
  }, [page])

  function navigate(event: MouseEvent<HTMLAnchorElement>, next: typeof page) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    if (page.path === next.path) return
    if (dirty && !window.confirm('Descartar alterações sem salvar?')) return
    mark(false)
    window.history.pushState(null, '', next.path)
    setPage(next)
  }

  if (leaving) return null

  return <div className="admin-shell" ref={shell}>
    <a href="#painel" className="skip" tabIndex={0}>Pular para o painel</a>
    <aside className="admin-sidebar" tabIndex={-1}>
      <div>
        <p className="admin-brand">Luzia &amp; Marcio</p>
        <p className="admin-subtitle">Administração do casamento</p>
      </div>
      <nav className="admin-nav" aria-label="Administração" ref={navigation} tabIndex={-1} onFocus={event => {
        if (event.target instanceof HTMLAnchorElement) revealNavigationItem(event.target)
      }}>
        <p className="admin-nav-label">Gerenciar</p>
        {ADMIN_PAGES.map(item => <a key={item.path} href={item.path} tabIndex={0} aria-current={page.path === item.path ? 'page' : undefined}
          onClick={event => navigate(event, item)}><span className="admin-nav-icon" aria-hidden="true" data-icon={navIcons[item.path]} />{item.label}</a>)}
        <a href="/cdn-cgi/access/logout" tabIndex={0}>Sair</a>
      </nav>
    </aside>
    <div className="admin-workspace">
      <header className="admin-context">
        <span>Administração / {page.label}</span>
        {import.meta.env.MODE === 'demo-local' && <span className="admin-demo-label" role="status">DEMONSTRAÇÃO LOCAL — DADOS FICTÍCIOS</span>}
      </header>
      <main className="frame" id="painel" tabIndex={-1}>
        <p className="admin-session">Sessão administrativa autenticada</p>
        <h1 ref={heading} tabIndex={-1}>{page.label}</h1>
        <AdminPage key={page.path} path={page.path} dirty={dirty} mark={mark} />
      </main>
    </div>
  </div>
}
