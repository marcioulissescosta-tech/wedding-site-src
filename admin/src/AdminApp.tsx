import { useEffect, useRef, useState } from 'react'
import type { AdminAuditEntry, AdminGuest, AdminInvitation, AdminSummary, EventOption, IssuedInvitation, Page } from '../../shared/admin'
import type { RsvpStatus } from '../../shared/rsvp'
import { messageFor, request } from './api'
import { dateLabel, Dialog, inviteNames, Pagination, pageSize, QueryFeedback, StatusOptions, useQuery } from './components'
import { DeadlineForm, GuestEditor, InvitationForm, type Confirm, type Run } from './forms'
import { GiftsAdmin } from './GiftsAdmin'
import { MessagesAdmin } from './MessagesAdmin'
import { GalleryAdmin } from './GalleryAdmin'
import { SiteContentAdmin } from './SiteContentAdmin'

type Modal = { type: 'confirm'; title: string; description: string; action: () => Promise<void> }
  | { type: 'link'; value: IssuedInvitation }

interface OperationProps { revision: number; pending: boolean; run: Run; confirm: Confirm }

function Invitations({ revision, selected, select, filter, setFilter }: {
  revision: number; selected: string; select: (id: string) => void; filter: string; setFilter: (filter: string) => void
}) {
  const [query, setQuery] = useState(filter)
  const [state, setState] = useState('')
  const [offset, setOffset] = useState(0)
  const search = new URLSearchParams({ q: filter, limit: String(pageSize), offset: String(offset) })
  if (state) search.set('state', state)
  const result = useQuery<Page<AdminInvitation>>(`/invitations?${search}`, revision)
  return <section className="panel" id="convites" aria-labelledby="convites-heading">
    <h2 id="convites-heading">Convites e grupos</h2>
    <form onSubmit={event => { event.preventDefault(); setOffset(0); setFilter(query.trim()) }}>
      <div className="field-grid">
        <div className="field"><label htmlFor="group-filter">Buscar grupo</label><input id="group-filter" maxLength={120} value={query} onChange={event => setQuery(event.target.value)} /></div>
        <div className="field"><label htmlFor="state-filter">Estado do convite</label><select id="state-filter" value={state} onChange={event => { setOffset(0); setState(event.target.value) }}>
          <option value="">Todos os estados</option><option value="ACTIVE">Ativo</option><option value="EXPIRED">Expirado</option><option value="REVOKED">Revogado</option>
        </select></div>
      </div>
      <button>Buscar</button>
    </form>
    <QueryFeedback {...result} />
    {result.data && <>
      {result.data.items.length === 0 && <p>Nenhum convite encontrado.</p>}
      <ul className="cards">{result.data.items.map(item => <li key={item.id}>
        <h3>{item.groupName}</h3>
        <p>{inviteNames[item.state]} · Expiração {dateLabel(item.expiresAt)}</p>
        <p>Confirmados {item.confirmed}/{item.maxAttendees} · Pendentes {item.pending} · Recusados {item.declined}</p>
        <p>Acompanhantes {item.additional}/{item.maxAdditionalGuests}</p>
        <button aria-pressed={selected === item.id} onClick={() => select(item.id)}>Abrir grupo {item.groupName}</button>
      </li>)}</ul>
      <Pagination offset={offset} hasMore={result.data.hasMore} move={setOffset} />
    </>}
  </section>
}

function Participants({ invite, revision, pending, run, confirm }: OperationProps & { invite: AdminInvitation }) {
  const [status, setStatus] = useState('')
  const [offset, setOffset] = useState(0)
  const base = `/invitations/${invite.id}/guests`
  const result = useQuery<Page<AdminGuest>>(`${base}?limit=${pageSize}&offset=${offset}${status ? `&status=${status}` : ''}`, revision)
  return <section aria-labelledby="participants-title">
    <h3 id="participants-title">Participantes e RSVP</h3>
    <form onSubmit={event => {
      event.preventDefault()
      const form = event.currentTarget
      const data = new FormData(form)
      void run(async () => { await request(base, 'POST', { name: data.get('name'), type: data.get('type') }); form.reset() }, 'Participante adicionado.')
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
    <div className="field"><label htmlFor="status-filter">Filtrar respostas do grupo</label>
      <select id="status-filter" value={status} onChange={event => { setStatus(event.target.value); setOffset(0) }}><StatusOptions any /></select></div>
    <QueryFeedback {...result} />
    {result.data && <>
      {result.data.items.length === 0 && <p>Nenhum participante nesse filtro.</p>}
      {result.data.items.map(guest => <GuestEditor key={`${guest.id}-${guest.version}`} guest={guest} pending={pending}
        submit={change => void run(async () => { await request(`${base}/${guest.id}`, 'PATCH', change) }, 'Participante atualizado.')}
        remove={() => confirm('Remover participante?', 'O participante sairá da lista ativa do grupo.', async () => {
          await run(async () => { await request(`${base}/${guest.id}`, 'PATCH', { action: 'remove', version: guest.version }) }, 'Participante removido.')
        })} />)}
      <Pagination offset={offset} hasMore={result.data.hasMore} move={setOffset} />
    </>}
  </section>
}

function InvitationDetails({ id, events, link, ...ops }: OperationProps & {
  id: string; events: EventOption[]; link: (value: IssuedInvitation) => void
}) {
  const base = `/invitations/${id}`
  const { data, error } = useQuery<AdminInvitation>(base, ops.revision)
  const rotationField = useRef<HTMLInputElement>(null)
  useEffect(() => { document.getElementById('grupo-heading')?.focus() }, [])
  return <section className="panel" id="grupo" aria-labelledby="grupo-heading">
    <h2 id="grupo-heading" tabIndex={-1}>Editar grupo</h2>
    <QueryFeedback data={data} error={error} />
    {data && <>
      <h3>{data.groupName}</h3>
      <InvitationForm key={data.version} invitation={data} events={events} pending={ops.pending} submit={body =>
        ops.run(async () => { await request(base, 'PATCH', body) }, 'Convite atualizado.')} />
      {data.state !== 'REVOKED' && <>
        {data.state === 'EXPIRED' && <div className="field"><label htmlFor="new-expiry">Nova expiração para rotacionar (ISO)</label>
          <input id="new-expiry" ref={rotationField} maxLength={30} /></div>}
        <div className="actions">
          <button disabled={ops.pending} onClick={() => ops.confirm('Rotacionar link?', 'O link, o código atual e as sessões dos convidados serão invalidados. Use esta opção também para reemitir um convite antigo.', async () => {
            await ops.run(async () => {
              const response = await request(`${base}/rotate`, 'POST', { version: data.version, expiresAt: rotationField.current?.value || null })
              link(await response.json() as IssuedInvitation)
            }, 'Link rotacionado.')
          })}>Rotacionar link e código</button>
          <button disabled={ops.pending} onClick={() => ops.confirm('Revogar convite?', 'O grupo perderá imediatamente o acesso por esse convite.', async () => {
            await ops.run(async () => { await request(`${base}/revoke`, 'POST', { version: data.version }) }, 'Convite revogado.')
          })}>Revogar convite</button>
        </div>
      </>}
      <Participants key={id} invite={data} {...ops} />
    </>}
  </section>
}

function Audit({ selected, revision }: { selected: string; revision: number }) {
  const [groupOnly, setGroupOnly] = useState(false)
  const [offset, setOffset] = useState(0)
  const result = useQuery<Page<AdminAuditEntry>>(`/audit?limit=${pageSize}&offset=${offset}${groupOnly && selected ? `&invitationId=${selected}` : ''}`, revision)
  return <section className="panel" id="auditoria" aria-labelledby="audit-title">
    <h2 id="audit-title">Auditoria</h2>
    {selected && <label className="check"><input type="checkbox" checked={groupOnly} onChange={event => { setGroupOnly(event.target.checked); setOffset(0) }} /> Apenas o grupo aberto</label>}
    <QueryFeedback {...result} />
    {result.data && <>
      {result.data.items.length === 0 && <p>Sem eventos de auditoria nesse filtro.</p>}
      <ul className="cards">{result.data.items.map(entry => <li key={`${entry.source}-${entry.id}`}>
        <h3>{entry.action}</h3>
        <p>{dateLabel(entry.occurredAt)} · {entry.result}</p>
        <p>{entry.actor ? `Ator ${entry.actor.slice(0, 16)}` : 'Histórico RSVP'}</p>
        {entry.invitationId && <p>Convite {entry.invitationId}</p>}
        {entry.targetId && entry.targetId !== entry.invitationId && <p>Alvo {entry.targetId}</p>}
        {entry.newStatus && <p>Resposta {entry.previousStatus ?? 'Inicial'} → {entry.newStatus}</p>}
      </li>)}</ul>
      <Pagination offset={offset} hasMore={result.data.hasMore} move={setOffset} />
    </>}
  </section>
}

export function AdminApp() {
  const [revision, revise] = useState(0)
  const [selected, setSelected] = useState('')
  const [filter, setFilter] = useState('')
  const [exportStatus, setExportStatus] = useState<RsvpStatus | ''>('')
  const [exportGroup, setExportGroup] = useState(false)
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>()
  const [modal, setModal] = useState<Modal>()
  const busy = useRef(false)
  const summary = useQuery<AdminSummary>('/summary', revision)
  const events = useQuery<EventOption[]>('/events', revision)

  useEffect(() => {
    function clearOnLeave() {
      for (const field of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('#issued-link, #issued-code, #issued-invitation-text')) field.value = ''
      document.getElementById('root')?.setAttribute('hidden', '')
      setModal(undefined)
    }
    function revalidate(event: PageTransitionEvent) { if (event.persisted) window.location.reload() }
    window.addEventListener('pagehide', clearOnLeave)
    window.addEventListener('pageshow', revalidate)
    return () => {
      window.removeEventListener('pagehide', clearOnLeave)
      window.removeEventListener('pageshow', revalidate)
    }
  }, [])

  const run: Run = async (task, success) => {
    if (busy.current) return false
    busy.current = true
    setPending(true)
    setFeedback(undefined)
    try { await task(); setFeedback({ text: success, error: false }); return true }
    catch (error) { setFeedback({ text: messageFor(error), error: true }); return false }
    finally { revise(value => value + 1); setPending(false); busy.current = false }
  }
  const confirm: Confirm = (title, description, action) => setModal({ type: 'confirm', title, description, action })
  const showLink = (value: IssuedInvitation) => setModal({ type: 'link', value })
  const exportResponses = () => confirm('Exportar respostas?', 'O CSV contém dados de convidados. Guarde-o em local autorizado.', async () => {
    await run(async () => {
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
    <a href="#painel" className="skip" tabIndex={0}>Pular para o painel</a>
    <header className="header"><div className="frame"><p className="brand">Luzia &amp; Marcio</p>
      <nav aria-label="Administração"><a href="#resumo" tabIndex={0}>Resumo</a><a href="#convites" tabIndex={0}>Convites</a>
        <a href="#auditoria" tabIndex={0}>Auditoria</a><a href="#presentes-admin" tabIndex={0}>Presentes e Pix</a>
        <a href="#mensagens-admin" tabIndex={0}>Mensagens</a><a href="#galeria-admin" tabIndex={0}>Galeria</a>
        <a href="#conteudo-admin" tabIndex={0}>Conteúdo do site</a><a href="/cdn-cgi/access/logout" tabIndex={0}>Sair pelo Access</a></nav>
    </div></header>
    <main className="frame" id="painel" tabIndex={-1}>
      {import.meta.env.MODE === 'demo-local' && <p role="status"><strong>DEMONSTRAÇÃO LOCAL — DADOS FICTÍCIOS</strong></p>}
      <h1>Administração do casamento</h1>
      {summary.data && <p>Sessão administrativa autenticada</p>}
      {feedback && <p className="feedback" role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
      <section className="panel" id="resumo" aria-labelledby="summary-title">
        <h2 id="summary-title">Resumo RSVP</h2><QueryFeedback {...summary} />
        {summary.data && <dl className="metrics"><div><dt>Convites</dt><dd>{summary.data.invitations}</dd></div>
          <div><dt>Confirmados</dt><dd>{summary.data.confirmed}</dd></div>
          <div><dt>Pendentes</dt><dd>{summary.data.pending}</dd></div>
          <div><dt>Recusados</dt><dd>{summary.data.declined}</dd></div></dl>}
      </section>
      <Invitations revision={revision} selected={selected} select={setSelected} filter={filter} setFilter={setFilter} />
      {selected && <InvitationDetails key={selected} id={selected} events={events.data ?? []} link={showLink}
        revision={revision} pending={pending} run={run} confirm={confirm} />}
      <section className="panel" aria-labelledby="create-title"><h2 id="create-title">Novo convite</h2>
        <QueryFeedback {...events} />
        {events.data?.length === 0 && <p>Configuração de evento pendente.</p>}
        {!!events.data?.length && <InvitationForm events={events.data} pending={pending} submit={body => run(async () => {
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
      <Audit selected={selected} revision={revision} />
      <GiftsAdmin events={events.data ?? []} revision={revision} pending={pending} run={run} confirm={confirm} />
      <MessagesAdmin revision={revision} pending={pending} run={run} confirm={confirm} />
      <GalleryAdmin events={events.data ?? []} revision={revision} pending={pending} run={run} confirm={confirm} />
      <SiteContentAdmin events={events.data ?? []} revision={revision} pending={pending} run={run} confirm={confirm} />
    </main>
    {modal?.type === 'confirm' && <Dialog key="confirm" title={modal.title} close={() => setModal(undefined)}>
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
