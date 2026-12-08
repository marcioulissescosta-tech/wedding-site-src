import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import { INVITE_STATES, RSVP_TABLE_COLUMNS, type AdminAuditPage, type AdminGuest, type AdminInvitation, type AdminParticipantsPage, type DispatchStatus, type EventOption, type InviteState, type IssuedInvitation, type Page } from '../../shared/admin'
import { RSVP_STATUSES, type RsvpStatus } from '../../shared/rsvp'
import { get, messageFor, request } from './api'
import { dateLabel, inviteNames, pageSize, QueryFeedback, statusNames, useQuery } from './components'
import { ExpirationFields, GuestEditor, InvitationForm, type Confirm, type Run } from './forms'
import { expirationLabel, readExpiration } from './expiration'
import { GuestDrawer, GuestMetrics, GuestStatusFilters } from './GuestPresentation'
import { canShare, dispatchLabel, DispatchHistory, InvitationSharing } from './InvitationSharing'
import './guests.css'

interface OperationProps { revision: number; pending: boolean; run: Run; confirm: Confirm }
const listSize = 8
const participantCount = (group: AdminInvitation) => group.confirmed + group.pending + group.declined
type OpenSharing = (invitation: AdminInvitation, trigger: HTMLElement) => void

async function loadInvitations(path: string, signal?: AbortSignal): Promise<Page<AdminInvitation>> {
  const query = new URLSearchParams(path.split('?')[1])
  if (!query.get('q')) return get(path, signal)
  return (await request('/invitations/search', 'POST', Object.fromEntries(query), signal)).json() as Promise<Page<AdminInvitation>>
}

function Invitations({ remember, filter, setFilter, link, share, ...ops }: OperationProps & {
  remember: (item: AdminInvitation) => void; filter: string; setFilter: (filter: string) => void; link: (value: IssuedInvitation) => void; share: OpenSharing
}) {
  const [query, setQuery] = useState(filter)
  const [state, setState] = useState<InviteState | ''>('')
  const [dispatch, setDispatch] = useState<DispatchStatus | ''>('')
  const [sharingNotice, setSharingNotice] = useState(true)
  const [offset, setOffset] = useState(0)
  const [open, setOpen] = useState('')
  const trigger = useRef<HTMLButtonElement>(null)
  const search = new URLSearchParams({ q: filter, limit: String(listSize), offset: String(offset) })
  if (state) search.set('state', state)
  if (dispatch) search.set('dispatch', dispatch)
  const result = useQuery<Page<AdminInvitation>>(`/invitations?${search}`, ops.revision, loadInvitations)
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
        <p>Organize os grupos e acompanhe o status de envio dos convites.</p>
      </header>
      {sharingNotice && <div className="share-info share-list-notice">
        <div><strong>Envie o convite pelos seus canais preferidos</strong>
          <p>Compartilhe por WhatsApp, e-mail, Instagram ou Facebook e registre o envio após concluí-lo.</p></div>
        <button type="button" className="guest-small" aria-label="Fechar orientação de envio" onClick={() => setSharingNotice(false)}>×</button>
      </div>}
      <form className="guest-filters" onSubmit={event => { event.preventDefault(); setOffset(0); setFilter(query.trim()) }}>
        <input type="search" aria-label="Buscar grupo" placeholder="Buscar grupo por nome ou código…" maxLength={120} value={query} onChange={event => setQuery(event.target.value)} />
        <button type="submit">Buscar</button>
        <label className="share-filter">Status de envio<select value={dispatch} onChange={event => {
          setOffset(0); setDispatch(event.target.value as DispatchStatus | '')
        }}><option value="">Todos os status</option><option value="UNSENT">Não enviado</option><option value="SENT">Enviado</option></select></label>
      </form>
      <GuestStatusFilters values={statusFilters} active={state} select={value => { setOffset(0); setState(value) }} />
      <QueryFeedback {...result} />
      {notice && <p className="guest-notice" role="status">{notice}</p>}
      {result.data && <>
        <div className="guest-table"><table><thead><tr>{['Grupo', 'Participantes', 'Estado', 'Status de envio', 'Ações'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{items.map(item => <tr key={item.id}>
            <td data-label="Grupo">{item.groupName}</td>
            <td data-label="Participantes">{participantCount(item)}</td>
            <td data-label="Estado"><span className="share-badge" data-state={item.state}>{inviteNames[item.state]}</span></td>
            <td data-label="Status de envio"><span className="share-badge">{dispatchLabel(item)}</span></td>
            <td data-label="Ações"><div className="guest-row-actions">
              <button type="button" className="share-entry" aria-haspopup="dialog" disabled={ops.pending || !canShare(item)}
                onClick={event => share(item, event.currentTarget)}><span aria-hidden="true">➤</span> Enviar convite</button>
              <button type="button" className="guest-small" aria-haspopup="dialog" aria-controls={`group-${item.id}`}
              aria-label={`Abrir grupo ${item.groupName}`}
              onClick={event => { trigger.current = event.currentTarget; setNotice(''); setOpen(item.id) }}>Abrir grupo</button>
            </div></td>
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
    {active && <InvitationDetails invite={active} link={link} share={share} {...ops} returnFocus={trigger.current} close={() => setOpen('')} />}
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

function Participants({ invite, revision, pending, run, confirm }: OperationProps & {
  invite?: AdminInvitation
}) {
  const table = !invite
  const detail = useQuery(invite && `/invitations/${invite.id}/guests`, revision, loadParticipants)
  const [editing, setEditing] = useState<{ guest: AdminGuest; path: string; button: HTMLButtonElement }>()
  const [error, setError] = useState('')
  const [status, setStatus] = useState<RsvpStatus | ''>('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const offset = page * listSize
  const params = new URLSearchParams({ q: search.trim(), limit: String(listSize), offset: String(offset) })
  if (status) params.set('status', status)
  const result = useQuery<AdminParticipantsPage>(table ? `/participants?${params}` : undefined, revision)
  const { items: rows = [], matching = 0, confirmed = 0, declined = 0, pending: unanswered = 0 } = result.data ?? {}
  const total = confirmed + declined + unanswered
  useEffect(() => {
    if (result.data && page > 0 && offset >= result.data.matching) {
      setPage(Math.max(0, Math.ceil(result.data.matching / listSize) - 1))
    }
  }, [result.data, page, offset])
  const guests = detail.data ?? []
  const name = (guest: AdminGuest) => guest.name ?? 'Acompanhante sem nome'
  const counts = { CONFIRMED: confirmed, DECLINED: declined, PENDING: unanswered }
  const filters: (readonly [RsvpStatus | '', string, number])[] = [
    ['', 'Todos', total], ...RSVP_STATUSES.map(value => [value, value === 'DECLINED' ? 'Não irá' : statusNames[value], counts[value]] as const),
  ]
  const badge = (guest: AdminGuest) => <span className="guest-pill" data-state={guest.status}>{guest.status === 'DECLINED' ? table ? 'Não irá' : 'Rejeitado' : statusNames[guest.status]}</span>
  function actions(guest: AdminGuest, invitationId: string) {
    const path = `/invitations/${invitationId}/guests/${guest.id}`
    return <div className="guest-row-actions">
      <button type="button" className="guest-small" aria-label={`Editar ${name(guest)}`} disabled={pending} onClick={event => {
        setError(''); setEditing({ guest, path, button: event.currentTarget })
      }}>Editar</button>
      <button type="button" className="guest-small guest-danger" aria-label={`Excluir ${name(guest)}`} disabled={pending}
        onClick={() => confirm('Excluir participante?', 'O participante sairá da lista ativa do grupo.', async () => {
          await run(async () => { await request(path, 'PATCH', { action: 'remove', version: guest.version }) }, 'Participante removido.')
        })}>Excluir</button>
    </div>
  }
  return <>
    {table ? <>
      <GuestMetrics stats={[[ 'Participantes', total ], ['Confirmados', confirmed], ['Pendentes', unanswered], ['Não irão', declined]]} />
      <section className="guest-surface" aria-labelledby="participants-title">
        <header className="guest-surface-head"><h2 id="participants-title">RSVP individual — participantes</h2>
          <p>Uma linha por participante. O acesso ao site continua vinculado ao grupo do convite.</p></header>
        <div className="guest-filters"><input type="search" aria-label="Buscar participante ou grupo" placeholder="Buscar participante ou grupo..." maxLength={120}
          value={search} onChange={event => { setPage(0); setSearch(event.target.value) }} /></div>
        <GuestStatusFilters values={filters} active={status} select={value => { setPage(0); setStatus(value) }} />
        <QueryFeedback {...result} />
        {result.data && <>
          <div className="guest-table"><table><thead><tr>{[...RSVP_TABLE_COLUMNS, 'Ações'].map(label =>
            <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{rows.map(guest => <tr key={guest.id}>
              <td data-label="Nome do convidado">{name(guest)}</td><td data-label="Grupo do convite">{guest.groupName}</td>
              <td data-label="Tipo de convidado">{guest.type === 'REGISTERED' ? 'Nominal' : 'Acompanhante'}</td>
              <td data-label="Estado">{badge(guest)}</td><td data-label="Ação">{actions(guest, guest.invitationId)}</td>
            </tr>)}</tbody></table></div>
          {!rows.length && <p className="guest-empty" role="status">Nenhum registro encontrado. Ajuste a busca ou os filtros.</p>}
          <div className="guest-list-footer"><span>{rows.length ? `Exibindo ${offset + 1}–${offset + rows.length} de ${matching}` : 'Nenhum resultado'}</span>
            <div className="guest-row-actions"><button className="guest-small" disabled={!page} onClick={() => setPage(page - 1)}>Anterior</button>
              <button className="guest-small" disabled={offset + listSize >= matching} onClick={() => setPage(page + 1)}>Próxima</button></div></div>
        </>}
      </section>
    </> : <section aria-labelledby="participants-title">
      <h3 id="participants-title">Participantes e RSVP</h3>
      <QueryFeedback {...detail} />
      {detail.data && (guests.length ? <ul className="guest-details-list">{guests.map(guest => <li key={guest.id}>
        <span>{name(guest)} {guest.type === 'ADDITIONAL' && <small>Acompanhante</small>}</span>{badge(guest)}{actions(guest, invite.id)}
      </li>)}</ul> : <p>Nenhum participante neste grupo.</p>)}
    </section>}
    {editing && <GuestDrawer title="Editar participante" close={() => setEditing(undefined)} busy={pending} returnFocus={editing.button} initialFocus="[name=name]">
      {error && <p role="alert">{error}</p>}
      <GuestEditor guest={editing.guest} pending={pending} cancel={() => setEditing(undefined)} submit={async change => {
        setError('')
        if (await run(async () => {
          try { await request(editing.path, 'PATCH', change) }
          catch (failure) { setError(messageFor(failure)); throw failure }
        }, 'Participante atualizado.')) setEditing(undefined)
      }} />
    </GuestDrawer>}
  </>
}

function InvitationDetails({ invite, link, share, close, returnFocus, ...ops }: OperationProps & {
  invite: AdminInvitation; link: (value: IssuedInvitation) => void; share: OpenSharing; close: () => void; returnFocus: HTMLButtonElement | null
}) {
  const base = `/invitations/${invite.id}`
  const [editor, setEditor] = useState<AdminInvitation>()
  const [latest, setLatest] = useState(false)
  const [rotation, setRotation] = useState(false)
  const [error, setError] = useState('')
  const [needsReview, setNeedsReview] = useState(false)
  const [reading, setReading] = useState(false)
  const [editDirty, markEditDirty] = useState(false)
  const [savedGroup, setSavedGroup] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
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
      if (!editor) { markEditDirty(false); setSavedGroup(false) }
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
  const shareEntry = (disabled = false) => <button type="button" className="share-entry" aria-haspopup="dialog"
    disabled={disabled || ops.pending || !canShare(invite)} onClick={event => share(invite, event.currentTarget)}>
    <span aria-hidden="true">➤</span> {invite.dispatchStatus === 'SENT' ? 'Reenviar convite' : 'Enviar convite'}
  </button>
  return <GuestDrawer id={`group-${invite.id}`} title={invite.groupName} close={close} returnFocus={returnFocus} busy={ops.pending}
    footer={footer} initialFocus=".guest-drawer-close">
    <p className="guest-muted">Resumo do grupo e participantes, com ações claras e edição sob demanda.</p>
    <dl className="guest-detail-facts">
      <div><dt>Estado</dt><dd><span className="share-badge" data-state={invite.state}>{inviteNames[invite.state]}</span></dd></div>
      <div><dt>Convidados</dt><dd>{participantCount(invite)}</dd></div>
      <div><dt>Confirmados</dt><dd>{invite.confirmed}</dd></div>
      <div><dt>Pendentes</dt><dd>{invite.pending}</dd></div>
      <div><dt>Acompanhantes</dt><dd>{invite.additional}</dd></div>
    </dl>
    <div className="share-card">
      <h3>Convite <span className="share-badge">{dispatchLabel(invite)}</span></h3>
      {shareEntry()}
      <details onToggle={event => setHistoryOpen(event.currentTarget.open)}>
        <summary>Consultar histórico de envios</summary>
        {historyOpen && <DispatchHistory invitation={invite} revision={ops.revision} />}
      </details>
    </div>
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
      {savedGroup && <p className="share-info" role="status">Grupo salvo. Você já pode enviar o convite.</p>}
      <div className="share-group-layout">
      <section aria-label="Dados do grupo" onChange={() => { markEditDirty(true); setSavedGroup(false) }}>
      <InvitationForm invitation={editor} events={[]} pending={ops.pending || reading} submitBlocked={needsReview} cancel={closeEditor} submit={async body => {
        setError('')
        const saved = await ops.run(async () => {
          try { await request(base, 'PATCH', body); setEditor(await get<AdminInvitation>(base)) }
          catch (failure) {
            setError(messageFor(failure))
            setNeedsReview(failure instanceof Error && failure.message === 'mutation_conflict')
            throw failure
          }
        }, 'Convite atualizado.')
        if (saved) { markEditDirty(false); setSavedGroup(true); setLatest(false) }
        return saved
      }} />
      </section>
      <section className="share-card">
        <h3>Convite</h3><p><span className="share-badge">{dispatchLabel(invite)}</span></p>
        {editDirty && <p>Salve as alterações para continuar.</p>}
        {shareEntry(editDirty || reading || needsReview)}
      </section>
      </div>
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

export function GuestsPage({ events, revision, inviteRevision, pending, runInvitation, confirm, showLink }: OperationProps & {
  events: { data?: EventOption[]; error?: string }; inviteRevision: number; runInvitation: Run; showLink: (value: IssuedInvitation) => void
}) {
  const [tab, setTab] = useState(readTab)
  const [selected, setSelected] = useState<AdminInvitation>()
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const createTrigger = useRef<HTMLButtonElement>(null)
  const [filter, setFilter] = useState('')
  const [sharing, setSharing] = useState<{ invitation: AdminInvitation; trigger: HTMLElement }>()
  const ops = { revision: inviteRevision, pending, run: runInvitation, confirm }
  useEffect(() => {
    function restore() { setTab(readTab()); setCreating(false); setSharing(undefined) }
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
  const exportResponses = () => confirm('Exportar respostas?', 'O arquivo contém todos os participantes e suas situações de RSVP. Guarde-o em local autorizado.', async () => {
    await runInvitation(async () => {
      const response = await request('/export-table', 'POST', {})
      const url = URL.createObjectURL(await response.blob())
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'respostas-rsvp.html'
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
        ? <button type="button" className="primary" disabled={pending} onClick={exportResponses}>Exportar Respostas</button>
        : <button type="button" ref={createTrigger} className="primary" aria-haspopup="dialog" disabled={pending}
          onClick={() => { setCreateError(''); setCreating(true) }}>+ Novo convite</button>}
    </div>
    <div className="guest-context">
      <div><strong>{import.meta.env.MODE === 'demo-local' ? 'Evento de demonstração' : 'Gestão do evento'}</strong>
        <span className="guest-muted"> · {tab !== 'respostas' && selected ? `Grupo em contexto: ${selected.groupName}` : 'Convites e respostas de presença'}</span></div>
      {import.meta.env.MODE === 'demo-local' && <span className="guest-pill">Dados fictícios</span>}
    </div>
    <nav className="guest-tabs" aria-label="Subáreas de Convidados">
      {tabs.map(([value, label]) => <a key={value} href={tabUrl(value)} aria-current={tab === value ? 'page' : undefined}
        onClick={event => navigate(value, event)}>{label}</a>)}
    </nav>
    {tab === 'grupos' && <Invitations remember={setSelected} filter={filter} setFilter={setFilter} link={showLink}
      share={(invitation, trigger) => setSharing({ invitation, trigger })} {...ops} />}
    {tab === 'grupos' && sharing && <InvitationSharing invitation={sharing.invitation} returnFocus={sharing.trigger}
      run={runInvitation} close={() => setSharing(undefined)} />}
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
    {tab === 'respostas' && <Participants {...ops} />}
    {tab === 'auditoria' && <section className="guest-surface" id="auditoria" aria-labelledby="audit-title">
      <header className="guest-surface-head"><h2 id="audit-title">Histórico de alterações</h2>
        <p>Consulte os registros de administração e RSVP.</p></header>
      <div className="guest-settings"><Audit selected={selected?.id ?? ''} revision={revision + inviteRevision} /></div>
      </section>
    }
  </div>
}
