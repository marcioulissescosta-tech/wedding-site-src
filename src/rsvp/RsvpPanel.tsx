import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { MAX_GUEST_NAME, RSVP_STATUSES, type Guest, type GuestChange, type InvitationView, type RsvpStatus } from '../../shared/rsvp'
import { changeGuest, enterShortCode, leaveInvitation, loadInvitation, prepareInvitationEntry, RsvpError, saveGuest } from './client'

const labels: Record<RsvpStatus, string> = {
  PENDING: 'Pendente', CONFIRMED: 'Confirmado', DECLINED: 'Recusado',
}

const messages: Record<string, string> = {
  invitation_unavailable: 'Convite indisponível. Abra o link original enviado pelos noivos ou entre em contato com eles.',
  code_unavailable: 'A entrada por código está indisponível. Você pode usar o link original do convite.',
  rsvp_closed: 'O prazo para confirmar presença terminou. Para alterar uma resposta, fale com os noivos.',
  attendee_limit: 'O limite de presenças confirmadas do grupo foi atingido.',
  additional_limit: 'Todas as vagas adicionais estão ocupadas.',
  stale_participant: 'A resposta ou o acompanhante mudou em outra aba. Confira os dados atualizados antes de tentar novamente.',
  invalid_input: 'Confira os campos. Para confirmar um acompanhante, preencha o nome.',
  participant_unavailable: 'Participante indisponível. Confira a lista atualizada.',
  temporarily_unavailable: 'Não foi possível acessar o convite agora. Tente novamente ou abra o link original.',
}

function errorCode(error: unknown) {
  return error instanceof RsvpError ? error.code : 'temporarily_unavailable'
}

type Mutation = (perform: () => Promise<void>, success: string) => Promise<boolean>

function GuestCard({ guest, number, readOnly, pending, mutate }: {
  guest: Guest; number: number; readOnly: boolean; pending: boolean; mutate: Mutation
}) {
  const statusId = useId()
  const nameId = useId()
  const [status, setStatus] = useState(guest.status)
  const [name, setName] = useState(guest.name ?? '')
  const [nameAction, setNameAction] = useState<'rename' | 'replace'>('rename')
  const title = guest.name ?? `Acompanhante ${number} sem nome`
  const edit = (change: GuestChange, success: string) => mutate(() => changeGuest(guest.id, change), success)

  return (
    <li className="rsvp-guest">
      <h3>{title}</h3>
      <p>Resposta atual: <strong>{labels[guest.status]}</strong></p>
      {!readOnly && (
        <>
          <form className="rsvp-form" onSubmit={event => {
            event.preventDefault()
            void edit({ version: guest.version, action: 'respond', status }, 'Resposta salva.')
          }}>
            <label htmlFor={statusId}>Resposta de {title}</label>
            <select id={statusId} value={status} onChange={event => setStatus(event.target.value as RsvpStatus)} disabled={pending}>
              {RSVP_STATUSES.map(value => <option key={value} value={value}>{labels[value]}</option>)}
            </select>
            <button className="rsvp-button" disabled={pending || status === guest.status}>Salvar resposta</button>
          </form>
          {guest.type === 'ADDITIONAL' && (
            <>
              <form className="rsvp-form" onSubmit={event => {
                event.preventDefault()
                void edit({ version: guest.version, action: nameAction, name },
                  nameAction === 'replace' ? 'Acompanhante substituído. A nova resposta está pendente.' : 'Nome atualizado.')
              }}>
                <label htmlFor={nameId}>Nome do acompanhante</label>
                <input id={nameId} value={name} onChange={event => setName(event.target.value)} required maxLength={MAX_GUEST_NAME} disabled={pending} />
                <label htmlFor={`${nameId}-acordo`}>Tipo de alteração</label>
                <select id={`${nameId}-acordo`} value={nameAction} disabled={pending}
                  onChange={event => setNameAction(event.target.value === 'replace' ? 'replace' : 'rename')}>
                  <option value="rename">Corrigir nome e manter a resposta</option>
                  <option value="replace">Substituir e deixar a resposta pendente</option>
                </select>
                <button className="rsvp-button" disabled={pending || name.trim() === guest.name}>Salvar acompanhante</button>
              </form>
              <button type="button" className="rsvp-button rsvp-secondary" disabled={pending}
                onClick={() => void edit({ version: guest.version, action: 'remove' }, 'Acompanhante removido. A vaga adicional está disponível.')}
              >Remover acompanhante</button>
            </>
          )}
        </>
      )}
    </li>
  )
}

export function RsvpPanel() {
  const [view, setView] = useState<InvitationView | null>(null)
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [newName, setNewName] = useState('')
  const [shortCode, setShortCode] = useState('')
  const codeField = useRef<HTMLInputElement>(null)
  const challenge = useRef<HTMLDivElement>(null)
  const privatePanel = useRef<HTMLDivElement>(null)
  const busy = useRef(false)

  useEffect(() => {
    let active = true
    const reload = () => {
      setLoading(true)
      void loadInvitation().then(data => {
        if (active) { setView(data); setError('') }
      }, failure => {
        if (active) { setView(null); setError(errorCode(failure)) }
      }).finally(() => {
        if (active) {
          setLoading(false)
          privatePanel.current?.removeAttribute('hidden')
        }
      })
    }
    const hide = () => privatePanel.current?.setAttribute('hidden', '')
    const restore = (event: PageTransitionEvent) => { if (event.persisted) reload() }
    const switchLink = () => {
      if (!window.location.hash || window.location.hash === '#conteudo') return
      prepareInvitationEntry()
      setNotice('')
      setView(null)
      reload()
    }
    reload()
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', restore)
    window.addEventListener('hashchange', switchLink)
    return () => {
      active = false
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', restore)
      window.removeEventListener('hashchange', switchLink)
    }
  }, [])

  const mutate: Mutation = async (perform, success) => {
    if (busy.current) return false
    busy.current = true
    setPending(true)
    setError('')
    setNotice('')
    let saved = false
    try {
      await perform()
      saved = true
      setNotice(success)
    } catch (failure) {
      setError(errorCode(failure))
    }
    try {
      setView(await loadInvitation())
    } catch (failure) {
      setView(null)
      setError(errorCode(failure))
    } finally {
      setPending(false)
      busy.current = false
    }
    return saved
  }

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (await mutate(() => saveGuest(newName), 'Acompanhante cadastrado. A resposta está pendente.')) setNewName('')
  }

  async function enter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current || !challenge.current) return
    busy.current = true
    setPending(true)
    setError('')
    try {
      setView(await enterShortCode(shortCode, challenge.current))
      setShortCode('')
    } catch (failure) {
      setError(errorCode(failure))
      codeField.current?.focus()
    } finally {
      setPending(false)
      busy.current = false
    }
  }

  const guestList = (type: Guest['type']) => view?.guests.filter(guest => guest.type === type).map((guest, index) => (
    <GuestCard key={`${guest.id}-${guest.version}`} guest={guest} number={index + 1} readOnly={view.readOnly} pending={pending} mutate={mutate} />
  ))

  return (
    <div className="rsvp-panel" ref={privatePanel}>
      {loading && <p role="status">Carregando convite…</p>}
      {error && <p className="rsvp-message" role="alert">{messages[error] ?? messages.temporarily_unavailable}</p>}
      {notice && <p className="rsvp-message" role="status">{notice}</p>}
      {!loading && !view && <div className="content-panel">
        <p>Digite o código de oito caracteres ou abra o link individual enviado pelos noivos.</p>
        <form className="rsvp-form" onSubmit={event => void enter(event)}>
          <label htmlFor="invite-code">Código do convite</label>
          <input ref={codeField} id="invite-code" value={shortCode} onChange={event => setShortCode(event.target.value)} required
            autoComplete="off" autoCapitalize="characters" spellCheck={false} inputMode="text" maxLength={32}
            placeholder="XXXX-XXXX" readOnly={pending} />
          <div ref={challenge} />
          <button className="rsvp-button" disabled={pending}>{pending ? 'Acessando…' : 'Acessar convite'}</button>
        </form>
      </div>}
      {!loading && view && (
        <>
          <section className="content-panel" aria-labelledby="rsvp-grupo">
            <h2 id="rsvp-grupo">{view.groupName}</h2>
            {view.readOnly && <p><strong>Somente leitura.</strong> O prazo para confirmar presença terminou. Fale com os noivos para pedir uma alteração.</p>}
            <dl className="event-details">
              <div><dt>Limite de presenças</dt><dd>{view.maxAttendees} · {view.remainingAttendees} disponíveis</dd></div>
              <div><dt>Limite de acompanhantes adicionais</dt><dd>{view.maxAdditionalGuests} · {view.remainingAdditionalGuests} disponíveis</dd></div>
            </dl>
            <button type="button" className="rsvp-button rsvp-secondary" disabled={pending} onClick={() => {
              setView(null)
              setError('')
              setNotice('')
              void leaveInvitation().catch(() => setError('temporarily_unavailable'))
            }}>Sair do convite</button>
          </section>
          <section className="content-panel" aria-labelledby="rsvp-nominais">
            <h2 id="rsvp-nominais">Convidados nominais</h2>
            <ul className="rsvp-guests">{guestList('REGISTERED')}</ul>
          </section>
          <section className="content-panel" aria-labelledby="rsvp-acompanhantes">
            <h2 id="rsvp-acompanhantes">Acompanhantes adicionais</h2>
            {view.guests.every(guest => guest.type !== 'ADDITIONAL') && <p>Nenhum acompanhante cadastrado.</p>}
            <ul className="rsvp-guests">{guestList('ADDITIONAL')}</ul>
            {!view.readOnly && view.remainingAdditionalGuests > 0 && (
              <form className="rsvp-form" onSubmit={event => void add(event)}>
                <label htmlFor="rsvp-novo">Nome do novo acompanhante</label>
                <input id="rsvp-novo" value={newName} onChange={event => setNewName(event.target.value)} maxLength={MAX_GUEST_NAME} required disabled={pending} />
                <button className="rsvp-button" disabled={pending}>Adicionar acompanhante</button>
              </form>
            )}
          </section>
        </>
      )}
    </div>
  )
}
