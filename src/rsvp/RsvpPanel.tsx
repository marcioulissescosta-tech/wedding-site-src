import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { InvitationView } from '../../shared/rsvp'
import { continueInvitation, pendingInvitationDestination, enterShortCode, leaveInvitation, loadInvitation, prepareInvitationEntry, RsvpError } from './client'
import { CompanionList, NominalList, type RsvpMutation } from './RsvpGuests'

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

export function RsvpPanel() {
  const [view, setView] = useState<InvitationView | null>(null)
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [shortCode, setShortCode] = useState('')
  const codeField = useRef<HTMLInputElement>(null)
  const challenge = useRef<HTMLDivElement>(null)
  const privatePanel = useRef<HTMLDivElement>(null)
  const busy = useRef(false)
  const latest = useRef(0)

  useEffect(() => {
    let active = true
    const reload = (showLoading = true) => {
      const sequence = ++latest.current
      const current = () => active && latest.current === sequence
      if (showLoading) setLoading(true)
      void loadInvitation().then(data => {
        if (current() && !(data && continueInvitation())) { setView(data); setError('') }
      }, failure => {
        if (current()) {
          const code = errorCode(failure)
          if (showLoading || code === 'invitation_unavailable') setView(null)
          setError(code)
        }
      }).finally(() => {
        if (current()) {
          setLoading(false)
          privatePanel.current?.removeAttribute('hidden')
        }
      })
    }
    const hide = () => privatePanel.current?.setAttribute('hidden', '')
    const restore = (event: PageTransitionEvent) => { if (event.persisted) reload() }
    const visible = () => { if (!document.hidden && !busy.current) reload(false) }
    const switchLink = () => {
      if (!window.location.hash || window.location.hash === '#conteudo') return
      prepareInvitationEntry()
      setNotice('')
      setShortCode('')
      setView(null)
      reload()
    }
    reload()
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', restore)
    window.addEventListener('hashchange', switchLink)
    document.addEventListener('visibilitychange', visible)
    return () => {
      active = false
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', restore)
      window.removeEventListener('hashchange', switchLink)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [])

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
    ++latest.current
    setPending(true)
    setError('')
    try {
      const data = await enterShortCode(shortCode, challenge.current)
      if (!(data && continueInvitation())) setView(data)
      setShortCode('')
    } catch (failure) {
      setError(errorCode(failure))
      codeField.current?.focus()
    } finally {
      setPending(false)
      busy.current = false
    }
  }

  return <div className="rsvp-panel" ref={privatePanel}>
    {loading && <p role="status">Carregando convite…</p>}
    {error && <p className="rsvp-message" role="alert">{messages[error] ?? messages.temporarily_unavailable}</p>}
    {notice && <p className="rsvp-message" role="status">{notice}</p>}
    {!loading && !view && <div className="content-panel">
      {pendingInvitationDestination() && <h2>Acesso restrito</h2>}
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
    {!loading && view && <>
      <section className="content-panel" aria-labelledby="rsvp-grupo">
        <h2 id="rsvp-grupo">{view.groupName}</h2>
        {view.readOnly && <p><strong>Somente leitura.</strong> O prazo para confirmar presença terminou. Fale com os noivos para pedir uma alteração.</p>}
        <dl className="event-details">
          <div><dt>Limite de presenças</dt><dd>{view.maxAttendees} · {view.remainingAttendees} disponíveis</dd></div>
          <div><dt>Limite de acompanhantes adicionais</dt><dd>{view.maxAdditionalGuests} · {view.remainingAdditionalGuests} disponíveis</dd></div>
        </dl>
        <button type="button" className="rsvp-button rsvp-secondary" disabled={pending} onClick={() => {
          ++latest.current
          setView(null)
          setError('')
          setNotice('')
          void leaveInvitation().catch(() => setError('temporarily_unavailable'))
        }}>Sair do convite</button>
      </section>
      <NominalList view={view} pending={pending} mutate={mutate} />
      <CompanionList view={view} pending={pending} mutate={mutate} />
    </>}
  </div>
}
