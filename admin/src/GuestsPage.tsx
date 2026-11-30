import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import { INVITE_STATES, type AdminAuditPage, type AdminGuest, type AdminInvitation, type EventOption, type InviteState, type IssuedInvitation, type Page } from '../../shared/admin'
import { RSVP_STATUSES, type RsvpStatus } from '../../shared/rsvp'
import { get, messageFor, request } from './api'
import { dateLabel, inviteNames, Pagination, pageSize, QueryFeedback, StatusOptions, statusNames, useQuery } from './components'
import { DeadlineForm, ExpirationFields, GuestEditor, InvitationForm, type Confirm, type Run } from './forms'
import { expirationLabel, readExpiration } from './expiration'
import { GuestDrawer, GuestMetrics, GuestStatusFilters } from './GuestPresentation'
import './guests.css'

interface OperationProps { revision: number; pending: boolean; run: Run; confirm: Confirm }
const listSize = 8
const participantCount = (group: AdminInvitation) => group.confirmed + group.pending + group.declined

function Invitations({ remember, filter, setFilter, link, ...ops }: OperationProps & {
  remember: (item: AdminInvitation) => void; filter: string; setFilter: (filter: string) => void; link: (value: IssuedInvitation) => void
}) {
  const [query, setQuery] = useState(filter)
  const [state, setState] = useState<InviteState | ''>('')
  const [offset, setOffset] = useState(0)
  const [open, setOpen] = useState('')
  const trigger = useRef<HTMLButtonElement>(null)
  const search = new URLSearchParams({ q: filter, limit: String(listSize), offset: String(offset) })
  if (state) search.set('state', state)
  const result = useQuery<Page<AdminInvitation>>(`/invitations?${search}`, ops.revision)
  const [notice, setNotice] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const items = result.data?.items ?? []
  const active = items.find(item => item.id === open)
  useEffect(() => {
    if (active) remember(active)
    else if (result.data && open) {
      setOpen('')
      setNotice('O grupo aberto saiu desta página ou deixou de corresponder aos filtros.')
      if (document.activeElement === document.body && !document.querySelector('dialog[open]')) heading.current?.focus()
    }
  }, [active, result.data, open, remember])
  const statusFilters: (readonly [InviteState | '', string, number?])[] = [
    ['', 'Todos', state ? undefined : items.length],
    ...INVITE_STATES.map(value => [value, inviteNames[value], state && state !== value ? undefined : items.filter(item => item.state === value).length] as const),
  ]
  return <>
    <GuestMetrics stats={[
      ['Grupos nesta página', items.length], ['Convidados', items.reduce((n, item) => n + participantCount(item), 0)],
      ['Confirmados', items.reduce((n, item) => n + item.confirmed, 0)], ['Pendentes', items.reduce((n, item) => n + item.pending, 0)],
    ]} />
    <section className="guest-surface" id="convites" aria-labelledby="convites-heading">
      <header className="guest-surface-head">
        <h2 id="convites-heading" tabIndex={-1} ref={heading}>Grupos e convites</h2>
        <p>Selecione um registro para abrir seu detalhe sem perder busca e filtros.</p>
      </header>
      <form className="guest-filters" onSubmit={event => { event.preventDefault(); setOffset(0); setFilter(query.trim()) }}>
        <input type="search" aria-label="Buscar grupo" placeholder="Buscar grupo ou convite..." maxLength={120} value={query} onChange={event => setQuery(event.target.value)} />
        <button type="submit">Buscar</button>
      </form>
      <GuestStatusFilters values={statusFilters} active={state} select={value => { setOffset(0); setState(value) }} />
      <QueryFeedback {...result} />
      {notice && <p className="guest-notice" role="status">{notice}</p>}
      {result.data && <>
        <div className="guest-table"><table><thead><tr>{['Grupo', 'Participantes', 'Estado', 'Ação'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{items.map(item => <tr key={item.id}>
            <td data-label="Grupo">{item.groupName}</td>
            <td data-label="Participantes">{participantCount(item)}</td>
            <td data-label="Estado"><span className="guest-pill" data-state={item.state}>{inviteNames[item.state]}</span></td>
            <td data-label="Ação"><button type="button" className="guest-small" aria-haspopup="dialog" aria-controls={`group-${item.id}`}
              aria-label={`Abrir grupo ${item.groupName}`}
              onClick={event => { trigger.current = event.currentTarget; setNotice(''); setOpen(item.id) }}>Abrir grupo</button></td>
          </tr>)}</tbody>
        </table></div>
        {!items.length && <p role="status" className="guest-empty">Nenhum registro encontrado. Ajuste a busca ou os filtros.</p>}
        <div className="guest-list-footer">
          <span>{items.length ? `Exibindo ${offset + 1}–${offset + items.length}${result.data.hasMore ? '' : ` de ${offset + items.length}`}` : 'Nenhum resultado'}</span>
          <div className="guest-row-actions"><button className="guest-small" disabled={!offset} onClick={() => setOffset(offset - listSize)}>Anterior</button>
            <button className="guest-small" disabled={!result.data.hasMore || offset + listSize > 10_000} onClick={() => setOffset(offset + listSize)}>Próxima</button></div>
        </div>
      </>}
    </section>
    {active && <InvitationDetails invite={active} link={link} {...ops} returnFocus={trigger.current} close={() => setOpen('')} />}
  </>
}

function AddParticipant({ pending, add }: { pending: boolean; add: (body: object) => Promise<boolean> }) {
  const [added, setAdded] = useState(false)
  return <section aria-labelledby="add-participant-title">
    <h3 id="add-participant-title">Novo participante</h3>
    <form onSubmit={async event => {
      event.preventDefault()
      const form = event.currentTarget
      const data = new FormData(form)
      setAdded(false)
      if (await add({ name: data.get('name'), type: data.get('type') })) { form.reset(); setAdded(true) }
    }}>
      <fieldset disabled={pending}>
        <div className="field-grid">
          <div className="field"><label htmlFor="new-guest">Nome do novo participante</label><input id="new-guest" name="name" required maxLength={120} /></div>
          <div className="field"><label htmlFor="new-guest-type">Tipo do novo participante</label><select id="new-guest-type" name="type">
            <option value="REGISTERED">Nominal</option><option value="ADDITIONAL">Adicional</option>
          </select></div>
        </div>
        <button>Adicionar participante</button>
      </fieldset>
    </form>
    {added && <p role="status">Participante adicionado.</p>}
  </section>
}

async function loadParticipants(path: string, signal?: AbortSignal) {
  const participants = new Map<string, AdminGuest>()
  const limit = 50
  for (let offset = 0; ; offset += limit) {
    const page = await get<Page<AdminGuest>>(`${path}?limit=${limit}&offset=${offset}`, signal)
    for (const guest of page.items) participants.set(guest.id, guest)
    if (!page.hasMore) return [...participants.values()]
  }
}

function Participants({ invite, revision, pending, run, confirm, table = false }: OperationProps & {
  invite: AdminInvitation; table?: boolean
}) {
  const base = `/invitations/${invite.id}/guests`
  const result = useQuery(base, revision, loadParticipants)
  const [editing, setEditing] = useState<{ guest: AdminGuest; button: HTMLButtonElement }>()
  const [error, setError] = useState('')
  const [status, setStatus] = useState<RsvpStatus | ''>('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const guests = result.data ?? []
  const name = (guest: AdminGuest) => guest.name ?? 'Acompanhante sem nome'
  const count = (value: RsvpStatus) => guests.filter(guest => guest.status === value).length
  const filters: (readonly [RsvpStatus | '', string, number])[] = [
    ['', 'Todos', guests.length], ...RSVP_STATUSES.map(value => [value, value === 'DECLINED' ? 'Não irá' : statusNames[value], count(value)] as const),
  ]
  const matching = guests.filter(guest => (!status || guest.status === status) &&
    `${name(guest)} ${invite.groupName}`.toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR')))
  const safePage = Math.min(page, Math.max(0, Math.ceil(matching.length / listSize) - 1))
  const offset = safePage * listSize
  const rows = matching.slice(offset, offset + listSize)
  const badge = (guest: AdminGuest) => <span className="guest-pill" data-state={guest.status}>{guest.status === 'DECLINED' ? 'Rejeitado' : statusNames[guest.status]}</span>
  function actions(guest: AdminGuest) {
    return <div className="guest-row-actions">
      <button type="button" className="guest-small" aria-label={`Editar ${name(guest)}`} disabled={pending} onClick={event => {
        setError(''); setEditing({ guest, button: event.currentTarget })
      }}>Editar</button>
      <button type="button" className="guest-small guest-danger" aria-label={`Excluir ${name(guest)}`} disabled={pending}
        onClick={() => confirm('Excluir participante?', 'O participante sairá da lista ativa do grupo.', async () => {
          await run(async () => { await request(`${base}/${guest.id}`, 'PATCH', { action: 'remove', version: guest.version }) }, 'Participante removido.')
        })}>Excluir</button>
    </div>
  }
  const feedback = <QueryFeedback {...result} />
  return <>
    {table ? <>
      <GuestMetrics stats={[[ 'Participantes', guests.length ], ['Confirmados', count('CONFIRMED')], ['Pendentes', count('PENDING')], ['Não irão', count('DECLINED')]]} />
      <section className="guest-surface" aria-labelledby="participants-title">
        <header className="guest-surface-head"><h2 id="participants-title">RSVP individual — participantes</h2>
          <p>Uma linha por participante. O acesso ao site continua vinculado ao grupo do convite.</p></header>
        <div className="guest-filters"><input type="search" aria-label="Buscar participante" placeholder="Buscar participante ou grupo..."
          value={search} onChange={event => { setPage(0); setSearch(event.target.value) }} /></div>
        <GuestStatusFilters values={filters} active={status} select={value => { setPage(0); setStatus(value) }} />
        {feedback}
        {result.data && <>
          <div className="guest-table"><table><thead><tr>{['Nome do convidado', 'Grupo do convite', 'Tipo de convidado', 'Estado', 'Ações'].map(label =>
            <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{rows.map(guest => <tr key={guest.id}>
              <td data-label="Nome do convidado">{name(guest)}</td><td data-label="Grupo do convite">{invite.groupName}</td>
              <td data-label="Tipo de convidado">{guest.type === 'REGISTERED' ? 'Nominal' : 'Acompanhante'}</td>
              <td data-label="Estado">{badge(guest)}</td><td data-label="Ação">{actions(guest)}</td>
            </tr>)}</tbody></table></div>
          {!rows.length && <p className="guest-empty" role="status">Nenhum registro encontrado. Ajuste a busca ou os filtros.</p>}
          <div className="guest-list-footer"><span>{matching.length ? `Exibindo ${offset + 1}–${offset + rows.length} de ${matching.length}` : 'Nenhum resultado'}</span>
            <div className="guest-row-actions"><button className="guest-small" disabled={!safePage} onClick={() => setPage(safePage - 1)}>Anterior</button>
              <button className="guest-small" disabled={offset + listSize >= matching.length} onClick={() => setPage(safePage + 1)}>Próxima</button></div></div>
        </>}
      </section>
    </> : <section aria-labelledby="participants-title">
      <h3 id="participants-title">Participantes e RSVP</h3>
      {feedback}
      {result.data && (guests.length ? <ul className="guest-details-list">{guests.map(guest => <li key={guest.id}>
        <span>{name(guest)} {guest.type === 'ADDITIONAL' && <small>Acompanhante</small>}</span>{badge(guest)}{actions(guest)}
      </li>)}</ul> : <p>Nenhum participante neste grupo.</p>)}
    </section>}
    {editing && <GuestDrawer title="Editar participante" close={() => setEditing(undefined)} busy={pending} returnFocus={editing.button} initialFocus="[name=name]">
      {error && <p role="alert">{error}</p>}
      <GuestEditor guest={editing.guest} pending={pending} cancel={() => setEditing(undefined)} submit={async change => {
        setError('')
        if (await run(async () => {
          try { await request(`${base}/${editing.guest.id}`, 'PATCH', change) }
          catch (failure) { setError(messageFor(failure)); throw failure }
        }, 'Participante atualizado.')) setEditing(undefined)
      }} />
    </GuestDrawer>}
  </>
}

function InvitationDetails({ invite, link, close, returnFocus, ...ops }: OperationProps & {
  invite: AdminInvitation; link: (value: IssuedInvitation) => void; close: () => void; returnFocus: HTMLButtonElement | null
}) {
  const base = `/invitations/${invite.id}`
  const [editor, setEditor] = useState<AdminInvitation>()
  const [latest, setLatest] = useState(false)
  const [rotation, setRotation] = useState(false)
  const [error, setError] = useState('')
  const [needsReview, setNeedsReview] = useState(false)
  const [reading, setReading] = useState(false)
  const edit = useRef<HTMLButtonElement>(null)
  const rotate = useRef<HTMLButtonElement>(null)
  const loading = useRef<AbortController | null>(null)
  useEffect(() => () => loading.current?.abort(), [])

  async function readEditor() {
    if (loading.current) return
    const controller = new AbortController()
    loading.current = controller
    setReading(true)
    setError('')
    try {
      const current = await get<AdminInvitation>(base, controller.signal)
      if (controller.signal.aborted) return
      setLatest(Boolean(editor))
      setNeedsReview(false)
      setEditor(current)
    } catch (failure) { if (!controller.signal.aborted) setError(messageFor(failure)) }
    finally { loading.current = null; if (!controller.signal.aborted) setReading(false) }
  }

  function closeEditor() {
    loading.current?.abort()
    setReading(false)
    setEditor(undefined)
    setError('')
  }

  async function rotateCredentials(expiresAt: string | null) {
    setError('')
    return ops.run(async () => {
      try {
        const response = await request(`${base}/rotate`, 'POST', { version: invite.version, expiresAt })
        link(await response.json() as IssuedInvitation)
      } catch (failure) { setError(messageFor(failure)); throw failure }
    }, 'Link rotacionado.')
  }

  async function rotateExpired(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    let expiresAt: string
    try { expiresAt = readExpiration(new FormData(event.currentTarget)) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Confira a expiração.'); return }
    if (await rotateCredentials(expiresAt)) setRotation(false)
  }

  const footer = <>
    <button type="button" disabled={ops.pending} onClick={close}>Fechar</button>
    <button className="primary" ref={edit} type="button" aria-disabled={ops.pending || reading}
      onClick={() => { if (!ops.pending) void readEditor() }}>Editar grupo</button>
  </>
  return <GuestDrawer id={`group-${invite.id}`} title={invite.groupName} close={close} returnFocus={returnFocus} busy={ops.pending}
    footer={footer} initialFocus=".guest-drawer-close">
    <p className="guest-muted">Resumo do grupo e participantes, com ações claras e edição sob demanda.</p>
    <dl className="guest-detail-facts">
      <div><dt>Estado</dt><dd><span className="guest-pill" data-state={invite.state}>{inviteNames[invite.state]}</span></dd></div>
      <div><dt>Convidados</dt><dd>{participantCount(invite)}</dd></div>
      <div><dt>Confirmados</dt><dd>{invite.confirmed}</dd></div>
      <div><dt>Pendentes</dt><dd>{invite.pending}</dd></div>
      <div><dt>Acompanhantes</dt><dd>{invite.additional}</dd></div>
    </dl>
    <Participants invite={invite} {...ops} />
    <p>Expiração {expirationLabel(invite.expiresAt, invite.timeZone)} · Limite de presenças {invite.maxAttendees} · Vagas adicionais {invite.maxAdditionalGuests}</p>
    <div className="guest-row-actions">
      {invite.state !== 'REVOKED' && <>
        <button ref={rotate} disabled={ops.pending} onClick={() => {
          if (invite.state === 'EXPIRED') { setError(''); setRotation(true); return }
          ops.confirm('Rotacionar link?', 'O link, o código atual e as sessões dos convidados serão invalidados.', async () => { await rotateCredentials(null) })
        }}>Rotacionar link e código</button>
        <button className="guest-danger" disabled={ops.pending} onClick={() => ops.confirm('Revogar convite?', 'O grupo perderá imediatamente o acesso por esse convite.', async () => {
          setError('')
          await ops.run(async () => {
            try { await request(`${base}/revoke`, 'POST', { version: invite.version }) }
            catch (failure) { setError(messageFor(failure)); throw failure }
          }, 'Convite revogado.')
        })}>Revogar convite</button>
      </>}
    </div>
    {!editor && !rotation && reading && <p role="status">Consultando o grupo…</p>}
    {!editor && !rotation && error && <p role="alert">{error}</p>}
    {editor && <GuestDrawer title="Editar grupo" close={closeEditor} busy={ops.pending} returnFocus={edit.current} initialFocus="[name=groupName]">
      {latest && <p role="status">Versão atual carregada. Confira o rascunho antes de salvar. Nome atual {editor.groupName}, {editor.maxAttendees} presenças, {editor.maxAdditionalGuests} vagas e expiração em {dateLabel(editor.expiresAt, editor.timeZone)}.</p>}
      {error && <p role="alert">{error}</p>}
      {needsReview && <button type="button" disabled={reading || ops.pending} onClick={() => void readEditor()}>Carregar versão atual</button>}
      <InvitationForm invitation={editor} events={[]} pending={ops.pending || reading} submitBlocked={needsReview} cancel={closeEditor} submit={async body => {
        setError('')
        const saved = await ops.run(async () => {
          try { await request(base, 'PATCH', body) }
          catch (failure) {
            setError(messageFor(failure))
            setNeedsReview(failure instanceof Error && failure.message === 'mutation_conflict')
            throw failure
          }
        }, 'Convite atualizado.')
        if (saved) closeEditor()
        return saved
      }} />
      <AddParticipant pending={ops.pending || reading} add={body => {
        setError('')
        return ops.run(async () => {
          try { await request(`${base}/guests`, 'POST', body) }
          catch (failure) { setError(messageFor(failure)); throw failure }
        }, 'Participante adicionado.')
      }} />
    </GuestDrawer>}
    {rotation && <GuestDrawer title="Rotacionar convite expirado" close={() => setRotation(false)} busy={ops.pending} returnFocus={rotate.current}>
      <p>Informe uma nova expiração. A rotação gera outro link e código e invalida as credenciais anteriores.</p>
      <form onSubmit={event => void rotateExpired(event)}>
        <fieldset disabled={ops.pending}>
          <ExpirationFields timeZone={invite.timeZone} />
          {error && <p role="alert">{error}</p>}
          <div className="actions"><button type="button" onClick={() => setRotation(false)}>Cancelar</button>
            <button className="primary">Confirmar rotação</button></div>
        </fieldset>
      </form>
    </GuestDrawer>}
  </GuestDrawer>
}

function Audit({ selected, revision }: { selected: string; revision: number }) {
  const [group, setGroup] = useState('')
  const [source, setSource] = useState('')
  const scope = `${group && selected}:${source}`
  const [navigation, setNavigation] = useState<{ scope: string; cursors: string[] }>({ scope, cursors: [''] })
  const cursors = navigation.scope === scope ? navigation.cursors : ['']
  const params = new URLSearchParams({ limit: String(pageSize) })
  if (group && selected) params.set('invitationId', selected)
  if (source) params.set('source', source)
  if (cursors.at(-1)) params.set('before', cursors.at(-1)!)
  else params.set('offset', '0')
  const result = useQuery<AdminAuditPage>(`/audit?${params}`, revision)
  return <>
    {selected && <label className="check"><input type="checkbox" checked={Boolean(group)} onChange={event => {
      setGroup(event.target.checked ? selected : ''); setNavigation({ scope: '', cursors: [''] })
    }} /> Apenas o grupo selecionado</label>}
    <div className="field"><label htmlFor="audit-source">Origem do registro</label>
      <select id="audit-source" value={source} onChange={event => { setSource(event.target.value); setNavigation({ scope: '', cursors: [''] }) }}>
        <option value="">Todas as origens</option><option value="ADMIN">Administração</option><option value="RSVP">RSVP</option>
      </select></div>
    <QueryFeedback {...result} />
    {result.data && <>
      {result.data.items.length === 0 && <p>Sem eventos de auditoria nesse filtro.</p>}
      <ul className="admin-rows audit-rows">{result.data.items.map(entry => <li key={`${entry.source}-${entry.id}`}>
        <h3>{entry.action}</h3>
        <p>{dateLabel(entry.occurredAt)} · {entry.result}</p>
        <p>{entry.actor ? `Ator ${entry.actor.slice(0, 16)}` : 'Histórico RSVP'}</p>
        {entry.invitationId && <p>Convite {entry.invitationId}</p>}
        {entry.targetId && entry.targetId !== entry.invitationId && <p>Alvo {entry.targetId}</p>}
        {entry.newStatus && <p>Resposta {entry.previousStatus ?? 'Inicial'} → {entry.newStatus}</p>}
      </li>)}</ul>
      {(cursors.length > 1 || result.data.nextCursor) && <div className="pagination">
        <button disabled={cursors.length === 1} onClick={() => setNavigation({ scope, cursors: cursors.slice(0, -1) })}>Anterior</button>
        <span>Página {cursors.length}</span>
        <button disabled={!result.data.nextCursor} onClick={() => setNavigation({ scope, cursors: [...cursors, result.data!.nextCursor!] })}>Próxima</button>
      </div>}
    </>}
  </>
}

const tabs = [
  ['grupos', 'Grupos e convites'],
  ['respostas', 'RSVP e participantes'],
  ['auditoria', 'Auditoria'],
] as const
type GuestTab = typeof tabs[number][0]
function readTab(): GuestTab {
  const value = new URLSearchParams(window.location.search).get('tab')
  return value === 'respostas' || value === 'auditoria' ? value : 'grupos'
}
const tabUrl = (tab: GuestTab) => '/convidados' + (tab === 'grupos' ? '' : `?tab=${tab}`)

function GroupPicker({ current, select, revision }: {
  current?: AdminInvitation; select: (group: AdminInvitation) => void; revision: number
}) {
  const [query, type] = useState('')
  const [search, apply] = useState('')
  const [offset, move] = useState(0)
  const params = new URLSearchParams({ q: search, limit: String(pageSize), offset: String(offset) })
  const groups = useQuery<Page<AdminInvitation>>(`/invitations?${params}`, revision)
  const options = groups.data?.items ?? []
  const choices = current && !options.some(item => item.id === current.id) ? [current, ...options] : options
  return <details className="guest-picker" open={current ? undefined : true}>
    <summary>{current ? 'Trocar grupo para RSVP' : 'Escolher grupo para RSVP'}</summary>
    <form className="guest-row-actions" onSubmit={event => { event.preventDefault(); move(0); apply(query.trim()) }}>
      <input type="search" aria-label="Buscar grupo para RSVP" placeholder="Buscar grupo..." value={query} maxLength={120} onChange={event => type(event.target.value)} />
      <button className="guest-small">Buscar grupo</button>
    </form>
    <label className="field">Grupo para consultar
      <select value={current?.id ?? ''} onChange={event => {
        const next = choices.find(group => group.id === event.target.value)
        if (next) select(next)
      }}>
        <option value="" disabled>Selecione um grupo</option>
        {choices.map(group => <option key={group.id} value={group.id}>{group.groupName}</option>)}
      </select>
    </label>
    <QueryFeedback {...groups} />
    {groups.data && <Pagination offset={offset} hasMore={groups.data.hasMore} move={move} />}
  </details>
}

export function GuestsPage({ events, revision, inviteRevision, pending, run, runInvitation, confirm, showLink }: OperationProps & {
  events: { data?: EventOption[]; error?: string }; inviteRevision: number; runInvitation: Run; showLink: (value: IssuedInvitation) => void
}) {
  const [tab, setTab] = useState(readTab)
  const [selected, setSelected] = useState<AdminInvitation>()
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const createTrigger = useRef<HTMLButtonElement>(null)
  const [filter, setFilter] = useState('')
  const [exportStatus, setExportStatus] = useState<RsvpStatus | ''>('')
  const [exportGroup, setExportGroup] = useState(false)
  const ops = { revision: inviteRevision, pending, run: runInvitation, confirm }
  useEffect(() => {
    function restore() { setTab(readTab()); setCreating(false) }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])
  function navigate(next: GuestTab, event?: MouseEvent<HTMLAnchorElement>) {
    if (event && (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return
    event?.preventDefault()
    if (tab === next) return
    window.history.pushState(null, '', tabUrl(next))
    setTab(next)
  }
  const exportResponses = () => confirm('Exportar respostas?', 'O CSV contém dados de convidados. Guarde-o em local autorizado.', async () => {
    await runInvitation(async () => {
      const response = await request('/export', 'POST', { q: exportGroup && selected ? '' : filter, invitationId: exportGroup ? selected?.id ?? null : null, status: exportStatus || null })
      const url = URL.createObjectURL(await response.blob())
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'rsvp.csv'
      document.body.append(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    }, 'Exportação gerada.')
  })

  return <div className="guests-workspace">
    <div className="guest-title-actions">
      <p className="guest-muted">Encontre convites, gerencie grupos e acompanhe respostas.</p>
      {tab === 'respostas'
        ? <button type="button" className="primary" onClick={() => navigate('grupos')}>Gerenciar grupos</button>
        : <button type="button" ref={createTrigger} className="primary" aria-haspopup="dialog" disabled={pending}
          onClick={() => { setCreateError(''); setCreating(true) }}>+ Novo convite</button>}
    </div>
    <div className="guest-context">
      <div><strong>{import.meta.env.MODE === 'demo-local' ? 'Evento de demonstração' : 'Gestão do evento'}</strong>
        <span className="guest-muted"> · {selected ? `Grupo em contexto: ${selected.groupName}` : 'Convites e respostas de presença'}</span></div>
      {import.meta.env.MODE === 'demo-local' && <span className="guest-pill">Dados fictícios</span>}
    </div>
    <nav className="guest-tabs" aria-label="Subáreas de Convidados">
      {tabs.map(([value, label]) => <a key={value} href={tabUrl(value)} aria-current={tab === value ? 'page' : undefined}
        onClick={event => navigate(value, event)}>{label}</a>)}
    </nav>
    {tab === 'grupos' && <Invitations remember={setSelected} filter={filter} setFilter={setFilter} link={showLink} {...ops} />}
    {creating && <GuestDrawer title="Novo convite" close={() => setCreating(false)} returnFocus={createTrigger.current} busy={pending} initialFocus="[name=eventId]">
        <QueryFeedback {...events} />
        {createError && <p role="alert">{createError}</p>}
        {events.data?.length === 0 && <p>Configuração de evento pendente.</p>}
        {!!events.data?.length && <InvitationForm events={events.data} pending={pending} cancel={() => setCreating(false)} submit={async body => {
          setCreateError('')
          const saved = await runInvitation(async () => {
            try {
              const response = await request('/invitations', 'POST', body)
              showLink(await response.json() as IssuedInvitation)
            } catch (failure) { setCreateError(messageFor(failure)); throw failure }
          }, 'Convite criado.')
          if (saved) setCreating(false)
          return saved
        }} />}
    </GuestDrawer>}
    {tab === 'respostas' && <>
      <GroupPicker current={selected} select={setSelected} revision={inviteRevision} />
      {selected ? <Participants key={selected.id} invite={selected} table {...ops} />
        : <p className="guest-empty">Selecione um grupo para consultar o RSVP individual.</p>}
      <section className="guest-surface guest-settings" aria-labelledby="deadline-title"><h2 id="deadline-title">Prazo do RSVP</h2>
        <QueryFeedback {...events} />
        {events.data && <DeadlineForm events={events.data} pending={pending} submit={(event, deadline) => void run(async () => {
          await request(`/events/${event.id}/deadline`, 'PATCH', { version: event.version, deadline })
        }, 'Prazo RSVP atualizado.')} />}
      </section>
      <section className="guest-surface guest-settings" aria-labelledby="export-title"><h2 id="export-title">Exportar respostas</h2>
        <div className="field"><label htmlFor="export-status">Respostas para exportar</label>
          <select id="export-status" value={exportStatus} onChange={event => setExportStatus(event.target.value as RsvpStatus | '')}><StatusOptions any /></select></div>
        {filter && !exportGroup && <p>Filtro de grupo aplicado: {filter}</p>}
        {selected && <label className="check"><input type="checkbox" checked={exportGroup} onChange={event => setExportGroup(event.target.checked)} /> Exportar somente o grupo selecionado</label>}
        <button disabled={pending} onClick={exportResponses}>Exportar CSV</button>
      </section>
    </>}
    {tab === 'auditoria' && <section className="guest-surface" id="auditoria" aria-labelledby="audit-title">
      <header className="guest-surface-head"><h2 id="audit-title">Histórico de alterações</h2>
        <p>Consulte os registros de administração e RSVP.</p></header>
      <div className="guest-settings"><Audit selected={selected?.id ?? ''} revision={revision + inviteRevision} /></div>
      </section>
    }
  </div>
}
