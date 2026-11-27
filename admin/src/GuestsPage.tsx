import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { AdminAuditPage, AdminGuest, AdminInvitation, EventOption, IssuedInvitation, Page } from '../../shared/admin'
import type { RsvpStatus } from '../../shared/rsvp'
import { get, messageFor, request } from './api'
import { dateLabel, Dialog, inviteNames, Pagination, pageSize, QueryFeedback, StatusOptions, statusNames, useQuery } from './components'
import { DeadlineForm, ExpirationFields, GuestEditor, InvitationForm, type Confirm, type Run } from './forms'
import { expirationLabel, readExpiration } from './expiration'

interface OperationProps { revision: number; pending: boolean; run: Run; confirm: Confirm }

function Invitations({ selected, select, filter, setFilter, link, ...ops }: OperationProps & {
  selected: string; select: (id: string) => void; filter: string; setFilter: (filter: string) => void; link: (value: IssuedInvitation) => void
}) {
  const [query, setQuery] = useState(filter)
  const [state, setState] = useState('')
  const [offset, setOffset] = useState(0)
  const search = new URLSearchParams({ q: filter, limit: String(pageSize), offset: String(offset) })
  if (state) search.set('state', state)
  const result = useQuery<Page<AdminInvitation>>(`/invitations?${search}`, ops.revision)
  const [notice, setNotice] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (result.data && selected && !result.data.items.some(item => item.id === selected)) {
      select('')
      setNotice('O grupo aberto saiu desta página ou deixou de corresponder aos filtros.')
      if (document.activeElement === document.body) heading.current?.focus()
    }
  }, [result.data, selected, select])
  return <section className="panel" id="convites" aria-labelledby="convites-heading">
    <h2 id="convites-heading" tabIndex={-1} ref={heading}>Convites e grupos</h2>
    <form onSubmit={event => { event.preventDefault(); setOffset(0); setFilter(query.trim()) }}>
      <div className="field-grid">
        <div className="field"><label htmlFor="group-filter">Buscar grupo</label><input id="group-filter" maxLength={120} value={query} onChange={event => setQuery(event.target.value)} /></div>
        <div className="field"><label htmlFor="state-filter">Estado do convite</label><select id="state-filter" value={state} onChange={event => { setOffset(0); setState(event.target.value) }}>
          <option value="">Todos os estados</option><option value="ACTIVE">Ativo</option><option value="FINALIZED">Finalizado</option>
          <option value="EXPIRED">Expirado</option><option value="REVOKED">Revogado</option>
        </select></div>
      </div>
      <button>Buscar</button>
    </form>
    <QueryFeedback {...result} />
    {notice && <p role="status">{notice}</p>}
    {result.data && <>
      {result.data.items.length === 0 && <p>Nenhum convite encontrado.</p>}
      <ul className="admin-rows">{result.data.items.map(item => {
        const expanded = selected === item.id
        const panelId = `group-${item.id}`
        return <li key={item.id}>
          <button type="button" className="group-toggle" aria-expanded={expanded} aria-controls={panelId}
            aria-label={`${expanded ? 'Recolher' : 'Abrir'} grupo ${item.groupName}`} aria-describedby={`${panelId}-summary`}
            onClick={event => { event.currentTarget.focus(); setNotice(''); select(expanded ? '' : item.id) }}>
            <strong>{item.groupName}</strong>
            <span id={`${panelId}-summary`}>
              {inviteNames[item.state]} - Convidados {item.confirmed + item.pending + item.declined} - Confirmados {item.confirmed} - Acompanhantes {item.additional}
            </span>
          </button>
          <div id={panelId} hidden={!expanded}>{expanded && <InvitationDetails invite={item} link={link} {...ops} />}</div>
        </li>
      })}</ul>
      <Pagination offset={offset} hasMore={result.data.hasMore} move={setOffset} />
    </>}
  </section>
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

function Participants({ invite, revision, pending, run, confirm }: OperationProps & { invite: AdminInvitation }) {
  const base = `/invitations/${invite.id}/guests`
  const result = useQuery(base, revision, loadParticipants)
  const [editing, setEditing] = useState<{ guest: AdminGuest; button: HTMLButtonElement }>()
  const [error, setError] = useState('')
  return <section aria-labelledby="participants-title">
    <h3 id="participants-title">Participantes e RSVP</h3>
    <QueryFeedback {...result} />
    {result.data && <>
      {result.data.length ? <ul className="admin-rows participant-rows">{result.data.map(guest => {
        const name = guest.name ?? 'Acompanhante sem nome'
        return <li key={guest.id}>
          <div className="participant-label"><strong>{name}</strong>
            <span className="participant-status" data-status={guest.status}>{guest.status === 'DECLINED' ? 'Rejeitado' : statusNames[guest.status]}</span>
            {guest.type === 'ADDITIONAL' && <small>Acompanhante</small>}
          </div>
          <div className="actions">
            <button type="button" aria-label={`Editar ${name}`} disabled={pending} onClick={event => {
              setError(''); setEditing({ guest, button: event.currentTarget })
            }}>Editar</button>
            <button type="button" aria-label={`Excluir ${name}`} disabled={pending} onClick={() => confirm('Excluir participante?', 'O participante sairá da lista ativa do grupo.', async () => {
              await run(async () => { await request(`${base}/${guest.id}`, 'PATCH', { action: 'remove', version: guest.version }) }, 'Participante removido.')
            })}>Excluir</button>
          </div>
        </li>
      })}</ul> : <p>Nenhum participante neste grupo.</p>}
    </>}
    {editing && <Dialog title="Editar participante" close={() => setEditing(undefined)} busy={pending} returnFocus={editing.button}>
      {error && <p role="alert">{error}</p>}
      <GuestEditor guest={editing.guest} pending={pending} cancel={() => setEditing(undefined)} submit={async change => {
        setError('')
        if (await run(async () => {
          try { await request(`${base}/${editing.guest.id}`, 'PATCH', change) }
          catch (failure) { setError(messageFor(failure)); throw failure }
        }, 'Participante atualizado.')) setEditing(undefined)
      }} />
    </Dialog>}
  </section>
}

function InvitationDetails({ invite, link, ...ops }: OperationProps & {
  invite: AdminInvitation; link: (value: IssuedInvitation) => void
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
    return ops.run(async () => {
      try {
        const response = await request(`${base}/rotate`, 'POST', { version: invite.version, expiresAt })
        link(await response.json() as IssuedInvitation)
      } catch (failure) { if (rotation) setError(messageFor(failure)); throw failure }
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

  return <div className="group-expanded">
    <Participants invite={invite} {...ops} />
    <p>Expiração {expirationLabel(invite.expiresAt, invite.timeZone)} · Limite de presenças {invite.maxAttendees} · Vagas adicionais {invite.maxAdditionalGuests}</p>
    <div className="actions">
      {invite.state !== 'REVOKED' && <>
        <button ref={rotate} disabled={ops.pending} onClick={() => {
          if (invite.state === 'EXPIRED') { setError(''); setRotation(true); return }
          ops.confirm('Rotacionar link?', 'O link, o código atual e as sessões dos convidados serão invalidados.', async () => { await rotateCredentials(null) })
        }}>Rotacionar link e código</button>
        <button disabled={ops.pending} onClick={() => ops.confirm('Revogar convite?', 'O grupo perderá imediatamente o acesso por esse convite.', async () => {
          await ops.run(async () => { await request(`${base}/revoke`, 'POST', { version: invite.version }) }, 'Convite revogado.')
        })}>Revogar convite</button>
      </>}
      <button ref={edit} type="button" aria-disabled={ops.pending || reading} onClick={() => { if (!ops.pending) void readEditor() }}>Editar grupo</button>
    </div>
    {!editor && !rotation && reading && <p role="status">Consultando o grupo…</p>}
    {!editor && !rotation && error && <p role="alert">{error}</p>}
    {editor && <Dialog title="Editar grupo" close={closeEditor} busy={ops.pending} returnFocus={edit.current}>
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
    </Dialog>}
    {rotation && <Dialog title="Rotacionar convite expirado" close={() => setRotation(false)} busy={ops.pending} returnFocus={rotate.current}>
      <p>Informe uma nova expiração. A rotação gera outro link e código e invalida as credenciais anteriores.</p>
      <form onSubmit={event => void rotateExpired(event)}>
        <fieldset disabled={ops.pending}>
          <ExpirationFields timeZone={invite.timeZone} />
          {error && <p role="alert">{error}</p>}
          <div className="actions"><button type="button" onClick={() => setRotation(false)}>Cancelar</button>
            <button className="primary">Confirmar rotação</button></div>
        </fieldset>
      </form>
    </Dialog>}
  </div>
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
    }} /> Apenas o grupo aberto</label>}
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

export function GuestsPage({ events, revision, inviteRevision, pending, run, runInvitation, confirm, showLink }: OperationProps & {
  events: { data?: EventOption[]; error?: string }; inviteRevision: number; runInvitation: Run; showLink: (value: IssuedInvitation) => void
}) {
  const [auditOpen, setAuditOpen] = useState(false)
  const [selected, setSelected] = useState('')
  const [filter, setFilter] = useState('')
  const [exportStatus, setExportStatus] = useState<RsvpStatus | ''>('')
  const [exportGroup, setExportGroup] = useState(false)
  const exportResponses = () => confirm('Exportar respostas?', 'O CSV contém dados de convidados. Guarde-o em local autorizado.', async () => {
    await runInvitation(async () => {
      const response = await request('/export', 'POST', { q: filter, invitationId: exportGroup && selected ? selected : null, status: exportStatus || null })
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

  return <>
      <Invitations revision={inviteRevision} selected={selected} select={setSelected} filter={filter} setFilter={setFilter}
        link={showLink} pending={pending} run={runInvitation} confirm={confirm} />
      <section className="panel" aria-labelledby="create-title"><h2 id="create-title">Novo convite</h2>
        <QueryFeedback {...events} />
        {events.data?.length === 0 && <p>Configuração de evento pendente.</p>}
        {!!events.data?.length && <InvitationForm events={events.data} pending={pending} submit={body => runInvitation(async () => {
          const response = await request('/invitations', 'POST', body)
          showLink(await response.json() as IssuedInvitation)
        }, 'Convite criado.')} />}
      </section>
      <section className="panel" aria-labelledby="deadline-title"><h2 id="deadline-title">Prazo do RSVP</h2>
        <QueryFeedback {...events} />
        {events.data && <DeadlineForm events={events.data} pending={pending} submit={(event, deadline) => void run(async () => {
          await request(`/events/${event.id}/deadline`, 'PATCH', { version: event.version, deadline })
        }, 'Prazo RSVP atualizado.')} />}
      </section>
      <section className="panel" aria-labelledby="export-title"><h2 id="export-title">Exportar respostas</h2>
        <div className="field"><label htmlFor="export-status">Respostas para exportar</label>
          <select id="export-status" value={exportStatus} onChange={event => setExportStatus(event.target.value as RsvpStatus | '')}><StatusOptions any /></select></div>
        {filter && <p>Filtro de grupo aplicado: {filter}</p>}
        {selected && <label className="check"><input type="checkbox" checked={exportGroup} onChange={event => setExportGroup(event.target.checked)} /> Exportar somente o grupo aberto</label>}
        <button disabled={pending} onClick={exportResponses}>Exportar CSV</button>
      </section>
      <section className="panel" id="auditoria" aria-labelledby="audit-title">
        <h2 id="audit-title">Auditoria</h2>
        <button type="button" aria-expanded={auditOpen} aria-controls="audit-records" onClick={() => setAuditOpen(open => !open)}>
          {auditOpen ? 'Fechar auditoria' : 'Abrir auditoria'}
        </button>
        <div id="audit-records" hidden={!auditOpen}>{auditOpen && <Audit selected={selected} revision={revision + inviteRevision} />}</div>
      </section>
  </>
}
