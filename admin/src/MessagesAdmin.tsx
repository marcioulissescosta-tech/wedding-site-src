import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { EventOption } from '../../shared/admin'
import type { AdminMuralPage } from '../../shared/messages'
import { messageFor, request } from './api'
import { QueryFeedback, useQuery } from './components'
import type { Confirm, Run } from './forms'
import { MuralPresentationAdmin } from './MuralPresentationAdmin'
import { MuralAdminDrawer } from './MuralAdminDrawer'
import './mural-admin.css'

type Counts = AdminMuralPage['counts']
type Message = AdminMuralPage['items'][number]
interface Operations { revision: number; pending: boolean; run: Run; confirm: Confirm }
const pageSize = 9
const filters = [
  ['queue', 'Fila de moderação'], ['all', 'Todos'], ['PENDING_REVIEW', 'Pendente'],
  ['APPROVED', 'Aprovada'], ['REJECTED', 'Rejeitada'], ['PRIVATE', 'Privada'], ['UNPUBLISHED', 'Despublicada'],
] as const
const statusNames = { PRIVATE: 'Privada', PENDING_REVIEW: 'Pendente', APPROVED: 'Aprovada', REJECTED: 'Rejeitada', UNPUBLISHED: 'Despublicada' }
const actions = {
  APPROVE: { label: 'Aprovar', prompt: 'Aprovar publicação no mural?', text: 'O mural poderá mostrar o texto e a inicial autorizados.' },
  REJECT: { label: 'Rejeitar', prompt: 'Rejeitar publicação?', text: 'A mensagem ficará disponível no painel.' },
  UNPUBLISH: { label: 'Despublicar', prompt: 'Despublicar do mural?', text: 'A mensagem será retirada do mural e ficará disponível no painel.' },
}
const tabs = [
  { label: 'Moderação', href: '/mural' },
  { label: 'Apresentação do mural', href: '/mural?tab=apresentacao' },
] as const
const layoutSelected = () => new URLSearchParams(location.search).get('tab') === 'apresentacao'

function MessageStatus({ item }: { item: Message }) {
  return <span className="mural-admin-pill" data-tone={item.revokedAt !== null ? 'gray' :
    item.status === 'APPROVED' ? 'green' : item.status === 'PENDING_REVIEW' ? 'yellow' : 'gray'}>
    {item.revokedAt !== null ? 'Autorização retirada' : statusNames[item.status]}
  </span>
}

function Review({ item, fresh, fetching, trigger, close, completed, ...ops }: Operations & {
  item: Message; fresh: boolean; fetching?: boolean; trigger: HTMLElement; close: () => void; completed: () => void
}) {
  const [error, setError] = useState('')
  const allowed = item.consent && item.revokedAt === null
  const options: (keyof typeof actions)[] = !allowed || !fresh ? []
    : item.status === 'PENDING_REVIEW' ? [...(item.canApprove ? ['APPROVE'] as const : []), 'REJECT']
      : item.status === 'APPROVED' ? ['UNPUBLISH', 'REJECT'] : []
  return <MuralAdminDrawer title={'Mensagem · ' + item.sender} trigger={trigger} close={close} footer="Voltar à fila" busy={ops.pending}>
    <p className="mural-admin-quiet mural-admin-review-gift">Presente associado: {item.title}</p>
    <p><MessageStatus item={item} /></p>
    <p className="mural-admin-notice" data-authorized={allowed}>{item.revokedAt !== null ? 'Autorização retirada pelo remetente.'
      : allowed ? 'Publicação autorizada pelo remetente.' : 'Mensagem privada: não pode ser publicada sem autorização.'}</p>
    <blockquote className="mural-admin-message">{item.body}</blockquote>
    {error && <p role="alert">{error}</p>}
    {allowed && item.status === 'PENDING_REVIEW' && !item.canApprove && <p className="mural-admin-quiet">O presente associado precisa estar publicável para aprovar este recado.</p>}
    {options.length ? <>
      <h3>Decisão de moderação</h3><p className="mural-admin-quiet">A decisão exige confirmação e fica registrada na auditoria.</p>
      <div className="mural-admin-actions">{options.map(action => {
        const option = actions[action]
        return <button type="button" className={'mural-admin-button ' + (action === 'APPROVE' ? 'primary' : 'danger')}
          disabled={ops.pending || fetching} key={action} onClick={() => ops.confirm(option.prompt, option.text, async () => {
            setError('')
            const success = await ops.run(async () => {
              try { await request('/gifts/messages/' + item.id + '/moderation', 'POST', { action, version: item.version }) }
              catch (cause) { setError(messageFor(cause)); throw cause }
            }, 'Decisão de moderação registrada.')
            if (success) completed()
          })}>{option.label}</button>
      })}</div>
    </> : <p className="mural-admin-quiet">Nenhuma ação de publicação disponível para este estado.</p>}
  </MuralAdminDrawer>
}

function Moderation({ search, filter, offset, updateSearch, updateFilter, move, query, ...ops }: Operations & {
  search: string; filter: keyof Counts; offset: number; updateSearch: (value: string) => void
  updateFilter: (value: keyof Counts) => void; move: (value: number) => void; query: ReturnType<typeof useQuery<AdminMuralPage>>
}) {
  const [review, setReview] = useState<{ item: Message; trigger: HTMLElement }>()
  const searchInput = useRef<HTMLInputElement>(null)
  const data = query.data
  const reviewed = data?.items.find(item => item.id === review?.item.id)
  const limit = Math.max(1, Math.ceil((data?.total ?? 0) / pageSize))
  const close = () => setReview(undefined)
  useEffect(() => {
    if (data && offset && offset >= data.total && !query.refreshing) move((limit - 1) * pageSize)
  }, [data, limit, move, offset, query.refreshing])
  return <section className="mural-admin-surface" aria-labelledby="mural-review-heading">
    <header className="mural-admin-surface-head">
      <h2 id="mural-review-heading">Fila de moderação</h2>
      <p>Somente mensagens com autorização podem ser aprovadas.</p>
    </header>
    <div className="mural-admin-search"><input type="search" ref={searchInput} value={search} maxLength={120} aria-label="Buscar mensagem ou remetente"
      placeholder="Buscar mensagem ou remetente…" onChange={event => updateSearch(event.target.value)} /></div>
    <div className="mural-admin-filters" role="group" aria-label="Filtrar por estado">
      {filters.map(([id, label]) => <button type="button" key={id} aria-pressed={id === filter}
        onClick={() => updateFilter(id)}>{label} {data && <span aria-hidden="true">{data.counts[id]}</span>}</button>)}
    </div>
    <QueryFeedback {...query} />
    {data && <>
      {data.items.length ? <div className="mural-admin-table">
        <table role="table"><thead role="rowgroup"><tr role="row">{['Remetente', 'Presente', 'Trecho', 'Estado', 'Ações'].map(label =>
          <th key={label} scope="col" role="columnheader">{label}</th>)}</tr></thead>
          <tbody role="rowgroup">{data.items.map(item => <tr key={item.id} role="row">
            <td role="cell" data-label="Remetente"><strong>{item.sender}</strong></td>
            <td role="cell" data-label="Presente">{item.title}</td><td role="cell" data-label="Trecho">{item.body.slice(0, 68)}…</td>
            <td role="cell" data-label="Estado"><MessageStatus item={item} /></td>
            <td role="cell" data-label="Ações"><button type="button" className="mural-admin-button small"
              onClick={event => setReview({ item, trigger: event.currentTarget })}>Revisar</button></td>
          </tr>)}</tbody></table>
      </div> : <p className="mural-admin-empty" role="status">Nenhum registro neste filtro.</p>}
      <nav className="mural-admin-pagination" aria-label="Paginação da moderação" tabIndex={-1}>
        <span className="mural-admin-quiet">{data.total > offset ? offset + 1 : 0}–{Math.min(data.total, offset + pageSize)} de {data.total} registros</span>
        <span className="mural-admin-actions">
          <button type="button" className="mural-admin-button" disabled={!offset} onClick={() => move(offset - pageSize)}>Anterior</button>
          {offset / pageSize + 1} / {limit}
          <button type="button" className="mural-admin-button" disabled={!data.hasMore || offset + pageSize > 10000}
            onClick={() => move(offset + pageSize)}>Próxima</button>
        </span>
      </nav>
    </>}
    {review && <Review {...ops} item={reviewed ?? review.item} fresh={Boolean(reviewed)} fetching={query.refreshing}
      trigger={review.trigger} close={close} completed={() => {
        close()
        requestAnimationFrame(() => searchInput.current?.focus())
      }} />}
  </section>
}

export function MessagesAdmin({ events, dirty, mark, notice, ...ops }: Operations & {
  events: EventOption[]; dirty: boolean; mark: (value: boolean) => void; notice?: ReactNode
}) {
  const [layout, setLayout] = useState(layoutSelected)
  const [filter, setFilter] = useState<keyof Counts>('all')
  const [offset, move] = useState(0)
  const [search, setSearch] = useState('')
  function reset() { setFilter('all'); setSearch(''); move(0) }

  useEffect(() => {
    const restore = () => {
      if (location.pathname !== '/mural' || layoutSelected() === layout) return
      if (dirty && !window.confirm('Descartar alterações sem salvar?')) {
        window.history.pushState(null, '', tabs[Number(layout)].href)
        return
      }
      mark(false)
      reset()
      setLayout(layoutSelected())
    }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [layout, dirty, mark])

  const params = new URLSearchParams({ view: 'mural', limit: String(pageSize), offset: String(offset) })
  if (search.trim()) params.set('q', search.trim())
  if (filter === 'queue') params.set('queue', '1')
  else if (filter !== 'all') params.set('status', filter)
  const list = useQuery<AdminMuralPage>(layout ? undefined : '/gifts/messages?' + params, ops.revision)
  const stats = useQuery<Counts>(layout ? '/gifts/messages?view=metrics' : undefined, ops.revision)
  const counts = layout ? stats.data : list.data?.counts
  const renderHeader = (action?: ReactNode) => <>
    <div className="mural-admin-intro"><p>Revise mensagens e controle a apresentação do mural.</p>{action}</div>
    {notice}
    {import.meta.env.MODE === 'demo-local' && <div className="mural-admin-context">
      <div><strong>Evento de demonstração</strong> <span className="mural-admin-quiet">· Exercite os fluxos com dados fictícios</span></div>
      <span className="mural-admin-pill">Somente simulação</span>
    </div>}
    <nav className="mural-admin-tabs" aria-label="Áreas do Mural">
      {tabs.map(({ href, label }, index) => <a key={href} href={href} aria-current={Boolean(index) === layout ? 'page' : undefined}
        onClick={event => {
          if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
          event.preventDefault()
          if (Boolean(index) === layout || ops.pending || (dirty && !window.confirm('Descartar alterações sem salvar?'))) return
          mark(false)
          reset()
          window.history.pushState(null, '', href)
          setLayout(Boolean(index))
        }}>{label}</a>)}
    </nav>
    {stats.error && <p role="alert">{stats.error}</p>}
    {counts && <dl className="mural-admin-metrics">
      {[[counts.all, 'Mensagens'], [counts.queue, 'Aguardando análise'], [counts.APPROVED, 'Aprovadas'], [counts.PRIVATE, 'Privadas']].map(([value, label]) =>
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>}
  </>
  return <div className="mural-admin">
    {layout ? <MuralPresentationAdmin events={events} dirty={dirty} mark={mark} renderHeader={renderHeader} {...ops} />
      : <>{renderHeader()}<Moderation {...ops} search={search} filter={filter} offset={offset} move={move} query={list}
        updateSearch={value => { setSearch(value); move(0) }} updateFilter={value => { setFilter(value); move(0) }} /></>}
  </div>
}
