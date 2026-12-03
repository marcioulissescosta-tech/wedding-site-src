import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { RSVP_STATUSES, type InvitationView, type RsvpStatus } from '../../shared/rsvp'
import { invitationEntry, lodgingDestination, publicRoutes } from '../../shared/publicRoutes'
import { INVITED_CONTENT_API, type EventDetails, type SiteContent } from '../../shared/siteContent'
import { useInvitationData } from '../SiteContentViews'
import { continueInvitation, pendingInvitationDestination, enterShortCode, leaveInvitation, loadInvitation, prepareInvitationEntry, RsvpError } from './client'
import { CompanionList, NominalList, type RsvpMutation } from './RsvpGuests'
import { hasNominalResponses, InvitationCard } from './InvitationCard'

const filterLabels: Record<'all' | RsvpStatus, string> = {
  all: 'Todos', PENDING: 'Pendente', CONFIRMED: 'Confirmado', DECLINED: 'Não irá',
}

const messages: Record<string, string> = {
  invitation_unavailable: 'Convite indisponível. Abra o link original enviado pelos noivos ou entre em contato com eles.',
  code_unavailable: 'A entrada por código está indisponível. Você pode usar o link original do convite.',
  rsvp_closed: 'O prazo para confirmar presença terminou. Para alterar uma resposta, fale com os noivos.',
  attendee_limit: 'O limite total de presenças confirmadas do grupo foi atingido.',
  additional_limit: 'Todas as vagas adicionais estão ocupadas.',
  stale_participant: 'A resposta ou o acompanhante mudou em outra aba. Confira os dados atualizados antes de tentar novamente.',
  stale_slots: 'As vagas mudaram em outra aba. Confira a lista atualizada antes de confirmar novamente.',
  invalid_full_name: 'Informe o nome completo do acompanhante, com pelo menos duas partes separadas por espaço.',
  invalid_input: 'Confira os campos e tente novamente.',
  additional_immutable: 'Para corrigir um acompanhante, remova o registro e cadastre-o novamente.',
  participant_unavailable: 'Participante indisponível. Confira a lista atualizada.',
  temporarily_unavailable: 'Não foi possível atualizar o convite agora. Confira a lista antes de tentar novamente.',
}

function errorCode(error: unknown) {
  return error instanceof RsvpError ? error.code : 'temporarily_unavailable'
}

function PublishedDetails({ children }: { children: (details?: EventDetails) => ReactNode }) {
  const content = useInvitationData<SiteContent>(INVITED_CONTENT_API, true)
  return children(content.status === 'allowed' ? content.data.event?.details ?? undefined : undefined)
}

export function RsvpPanel({ mode }: { mode: 'invitation' | 'rsvp' }) {
  const entry = mode === 'invitation'
  const destination = entry ? pendingInvitationDestination() : undefined
  const destinationName = destination === lodgingDestination ? 'Hospedagem e transporte' : destination && publicRoutes[destination]
  const [view, setView] = useState<InvitationView | null>(null)
  const nominalCount = view?.guests.filter(guest => guest.type === 'REGISTERED').length ?? 0
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [shortCode, setShortCode] = useState('')
  const [filter, setFilter] = useState<'all' | RsvpStatus>('all')
  const codeField = useRef<HTMLInputElement>(null)
  const challenge = useRef<HTMLDivElement>(null)
  const privatePanel = useRef<HTMLDivElement>(null)
  const activeFilter = useRef<HTMLButtonElement>(null)
  const busy = useRef(false)
  const latest = useRef(0)

  useEffect(() => {
    let active = true
    const reload = (showLoading = true) => {
      const sequence = ++latest.current
      const current = () => active && latest.current === sequence
      if (showLoading) setLoading(true)
      void loadInvitation().then(data => {
        if (current() && !(entry && data && continueInvitation())) { setView(data); setError('') }
      }, failure => {
        if (current()) {
          const code = errorCode(failure)
          if (entry || showLoading || code === 'invitation_unavailable') setView(null)
          setError(code)
        }
      }).finally(() => {
        if (current()) {
          setLoading(false)
          if (!document.hidden) privatePanel.current?.removeAttribute('hidden')
        }
      })
    }
    const hide = () => privatePanel.current?.setAttribute('hidden', '')
    const restore = (event: PageTransitionEvent) => { if (event.persisted) reload() }
    const visible = () => {
      if (document.hidden) { if (entry && !busy.current) hide() }
      else if (!busy.current) reload(false)
    }
    const switchLink = () => {
      if (!window.location.hash || window.location.hash === '#conteudo') return
      prepareInvitationEntry()
      setNotice('')
      setShortCode('')
      setView(null)
      reload()
    }
    reload()
    const refresh = entry ? window.setInterval(() => {
      if (!document.hidden && !busy.current) reload(false)
    }, 30_000) : undefined
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', restore)
    if (entry) window.addEventListener('hashchange', switchLink)
    document.addEventListener('visibilitychange', visible)
    return () => {
      active = false
      window.clearInterval(refresh)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', restore)
      window.removeEventListener('hashchange', switchLink)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [entry])

  const mutate: RsvpMutation = async (perform, success, reconciled) => {
    if (busy.current) return false
    busy.current = true
    const sequence = ++latest.current
    setPending(true)
    setError('')
    setNotice('')
    let failureCode = ''
    try { await perform() } catch (failure) { failureCode = errorCode(failure) }
    try {
      if (latest.current !== sequence) return false
      const updated = await loadInvitation()
      if (latest.current !== sequence) return false
      setView(updated)
      if (updated && (!failureCode || reconciled?.(updated))) {
        setNotice(success)
        return true
      }
      setError(failureCode)
    } catch (failure) {
      if (latest.current === sequence) {
        const code = errorCode(failure)
        if (code === 'invitation_unavailable') setView(null)
        setError(code)
      }
    } finally {
      setPending(false)
      busy.current = false
    }
    return false
  }

  async function enter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current || !challenge.current) return
    busy.current = true
    const sequence = ++latest.current
    setPending(true)
    setError('')
    try {
      const data = await enterShortCode(shortCode, challenge.current)
      if (latest.current !== sequence) return
      if (!(data && continueInvitation())) setView(data)
      setShortCode('')
    } catch (failure) {
      if (latest.current !== sequence) return
      setError(errorCode(failure))
      codeField.current?.focus()
    } finally {
      setPending(false)
      busy.current = false
    }
  }

  function leave() {
    ++latest.current
    setView(null)
    setError('')
    setNotice('')
    void leaveInvitation().catch(() => setError('temporarily_unavailable'))
  }

  function reviewResponses() {
    setFilter(view?.guests.some(guest => guest.type === 'REGISTERED' && guest.status === 'PENDING') ? 'PENDING' : 'all')
    requestAnimationFrame(() => {
      activeFilter.current?.scrollIntoView({ block: 'center' })
      activeFilter.current?.focus({ preventScroll: true })
    })
  }

  function renderPanel(details?: EventDetails) {
    const month = details && new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: details.timeZone }).format(details.eventAt)
    return <>
    <header className="invitation-heading">
      <span className="invitation-identity">Luzia &amp; Marcio{month && ` · ${month}`}</span>
      <h1>{destinationName ? 'Acesso por convite' : entry ? 'Meu Convite' : view?.readOnly ? 'Minhas confirmações' : 'Confirmar presença'}</h1>
      <p>{destinationName ? `Para acessar “${destinationName}”, informe o código do seu convite.`
        : entry ? view ? 'Preparamos este convite com muito carinho para você e sua família.'
        : 'O convite especial que preparamos para receber você e sua família.'
        : view?.readOnly ? 'Confira as respostas de cada pessoa do seu grupo.'
          : 'Confira os participantes e registre as respostas de cada pessoa do seu grupo.'}</p>
    </header>
    {loading && <p role="status">Carregando convite…</p>}
    {error && <p className="rsvp-message" role="alert">{messages[error] ?? messages.temporarily_unavailable}</p>}
    {notice && <p className="rsvp-message" role="status">{notice}</p>}
    {!loading && !view && !entry && <p><a tabIndex={0} className="text-link" href={invitationEntry('/rsvp')}>Acessar com convite</a></p>}
    {!loading && !view && entry && <div className="content-panel invitation-entry">
      {!destinationName && <><h2>Abra seu convite</h2>
        <p>Use seu link ou código para visualizar o convite da sua família.</p></>}
      <form className="rsvp-form" onSubmit={event => void enter(event)}>
        <label htmlFor="invite-code">Código do convite</label>
        <input ref={codeField} id="invite-code" value={shortCode} onChange={event => setShortCode(event.target.value)} required
          autoComplete="off" autoCapitalize="characters" spellCheck={false} inputMode="text" maxLength={32}
          placeholder="XXXX-XXXX" readOnly={pending} />
        <div ref={challenge} />
        <button className="rsvp-button" disabled={pending}>{pending ? 'Acessando…' : 'Acessar convite'}</button>
      </form>
    </div>}
    {!loading && view && entry && <InvitationCard view={view} leave={leave} details={details} />}
    {!loading && view && !entry && <>
      <section className="rsvp-summary" aria-labelledby="rsvp-grupo">
        <div><h2 id="rsvp-grupo">{view.groupName}</h2>
          <p>{nominalCount} {nominalCount === 1 ? 'convidado nominal' : 'convidados nominais'} · até {view.maxAdditionalGuests}{' '}
            {view.maxAdditionalGuests === 1 ? 'vaga de acompanhante' : 'vagas de acompanhantes'}</p>
        </div>
        <span className="rsvp-phase" data-closed={view.readOnly}>{view.readOnly ? 'Prazo encerrado' : hasNominalResponses(view) ? 'Convite finalizado' : 'Respostas abertas'}</span>
      </section>
      {view.readOnly && <p className="rsvp-deadline"><strong>Somente leitura.</strong> O prazo para confirmar presença terminou. Fale com os noivos para pedir uma alteração.</p>}
      <div className="rsvp-filters" role="group" aria-label="Filtrar participantes por resposta">
        {(['all', ...RSVP_STATUSES] as const).map(status => <button key={status} type="button"
          ref={status === filter ? activeFilter : undefined} aria-pressed={status === filter} onClick={() => setFilter(status)}>
          {filterLabels[status]} ({status === 'all' ? view.guests.length : view.guests.filter(guest => guest.status === status).length})
        </button>)}
      </div>
      <CompanionList view={view} pending={pending} mutate={mutate} filter={filter} onReview={reviewResponses} nominalRows={
        <NominalList view={view} pending={pending} mutate={mutate} filter={filter} onFilteredResponse={() => activeFilter.current?.focus()} />
      } />
    </>}
    </>
  }

  return <div className="rsvp-panel" ref={privatePanel}>
    {view && !loading ? <PublishedDetails>{renderPanel}</PublishedDetails> : renderPanel()}
  </div>
}
