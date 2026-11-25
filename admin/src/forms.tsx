import { useId, useState, type FormEvent } from 'react'
import type { AdminGuest, AdminInvitation, EventOption } from '../../shared/admin'
import { MAX_GUEST_NAME, type RsvpStatus } from '../../shared/rsvp'
import { dateLabel, StatusOptions, statusNames } from './components'
import { expirationFields, readExpiration } from './expiration'

export type Run = (task: () => Promise<void>, success: string) => Promise<boolean>
export type Confirm = (title: string, description: string, action: () => Promise<void>) => void

const isoHint = 'AAAA-MM-DDTHH:mm:ss-03:00'
const zones = Intl.supportedValuesOf?.('timeZone') ?? []

export function ExpirationFields({ timeZone, instant }: { timeZone: string; instant?: number }) {
  const id = useId()
  const initial = instant === undefined ? undefined : expirationFields(instant, timeZone)
  return <div className="field-grid expire-fields">
    <div className="field"><label htmlFor={`${id}-date`}>Data de expiração</label>
      <input id={`${id}-date`} name="expiryDate" type="date" defaultValue={initial?.date} required /></div>
    <div className="field"><label htmlFor={`${id}-time`}>Horário de expiração</label>
      <input id={`${id}-time`} name="expiryTime" type="time" step={60} defaultValue={initial?.time} required /></div>
    <div className="field"><label htmlFor={`${id}-zone`}>Fuso da expiração</label>
      <select id={`${id}-zone`} name="expiryZone" defaultValue={timeZone} required>
        {[...new Set([timeZone, 'UTC', 'America/Sao_Paulo', 'America/New_York', 'Europe/Lisbon', ...zones])].map(zone => <option key={zone}>{zone}</option>)}
      </select></div>
  </div>
}

export function InvitationForm({ invitation, events, pending, submit, cancel, submitBlocked = false }: {
  invitation?: AdminInvitation; events: EventOption[]; pending: boolean; submit: (value: object) => Promise<boolean>; cancel?: () => void; submitBlocked?: boolean
}) {
  const group = useId()
  const event = useId()
  const attendees = useId()
  const companions = useId()
  const names = useId()
  const [selected, select] = useState('')
  const [error, setError] = useState('')
  const timeZone = invitation?.timeZone ?? events.find(option => option.id === selected)?.timeZone ?? 'UTC'
  const initial = useState(() => invitation && { instant: invitation.expiresAt, timeZone: invitation.timeZone })[0]
  async function handle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitBlocked) return
    const form = event.currentTarget
    const fields = new FormData(form)
    setError('')
    let expiresAt: string
    try { expiresAt = readExpiration(fields, initial) }
    catch (error) { setError(error instanceof Error ? error.message : 'Confira a expiração.'); return }
    const data = {
      groupName: fields.get('groupName'), expiresAt,
      maxAttendees: Number(fields.get('maxAttendees')), maxAdditionalGuests: Number(fields.get('maxAdditionalGuests')),
    }
    const saved = await submit(invitation ? { ...data, version: invitation.version } : {
      ...data, eventId: fields.get('eventId'), registered: String(fields.get('registered')).split(/\r?\n/).map(name => name.trim()).filter(Boolean),
    })
    if (saved && !invitation) { form.reset(); select('') }
  }
  return <form onSubmit={event => void handle(event)}>
    <fieldset disabled={pending}>
      {!invitation && <div className="field"><label htmlFor={event}>Evento</label>
        <select id={event} name="eventId" required value={selected} onChange={event => select(event.target.value)}>
          <option value="">Selecione um evento</option>
          {events.map(option => <option key={option.id} value={option.id}>{dateLabel(option.deadline)} · {option.id}</option>)}
        </select></div>}
      <div className="field"><label htmlFor={group}>Nome do grupo</label><input id={group} name="groupName" defaultValue={invitation?.groupName} required maxLength={MAX_GUEST_NAME} /></div>
      <ExpirationFields key={invitation?.id ?? selected} timeZone={timeZone} instant={initial?.instant} />
      {error && <p role="alert">{error}</p>}
      <div className="field-grid">
        <div className="field"><label htmlFor={attendees}>Limite de presenças</label><input id={attendees} name="maxAttendees" type="number" step={1} min={0} defaultValue={invitation?.maxAttendees} required /></div>
        <div className="field"><label htmlFor={companions}>Vagas adicionais</label><input id={companions} name="maxAdditionalGuests" type="number" step={1} min={0} defaultValue={invitation?.maxAdditionalGuests ?? 0} required /></div>
      </div>
      {!invitation && <div className="field"><label htmlFor={names}>Participantes nominais (um nome por linha)</label>
        <textarea id={names} name="registered" rows={3} maxLength={6100} /></div>}
      <div className="actions">
        {cancel && <button type="button" onClick={cancel}>Cancelar</button>}
        <button className="primary" disabled={submitBlocked}>{invitation ? 'Salvar convite' : 'Criar convite'}</button>
      </div>
    </fieldset>
  </form>
}

export function DeadlineForm({ events, pending, submit }: { events: EventOption[]; pending: boolean; submit: (event: EventOption, deadline: string) => void }) {
  const [selected, select] = useState('')
  const current = events.find(event => event.id === selected) ?? events[0]
  if (!current) return <p>Configuração pendente. Cadastre o evento aprovado no processo de provisionamento.</p>
  return <form key={`${current.id}-${current.version}`} onSubmit={event => {
    event.preventDefault()
    submit(current, String(new FormData(event.currentTarget).get('deadline')))
  }}>
    <fieldset disabled={pending}>
      <div className="field"><label htmlFor="event-deadline-choice">Evento para alterar o prazo</label>
        <select id="event-deadline-choice" value={current.id} onChange={event => select(event.target.value)}>
          {events.map(option => <option key={option.id} value={option.id}>{option.timeZone} · {option.id}</option>)}
        </select></div>
      <p>Fuso do evento <strong>{current.timeZone}</strong></p>
      <div className="field"><label htmlFor="rsvp-deadline">Prazo RSVP (ISO)</label>
        <input id="rsvp-deadline" name="deadline" defaultValue={new Date(current.deadline).toISOString()} placeholder={isoHint} maxLength={30} required /></div>
      <button className="primary">Salvar prazo RSVP</button>
    </fieldset>
  </form>
}

export function GuestEditor({ guest, pending, submit, remove }: {
  guest: AdminGuest; pending: boolean; submit: (change: object) => void; remove: () => void
}) {
  const name = useId()
  const status = useId()
  return <details className="guest-editor">
    <summary tabIndex={0}>{guest.name ?? 'Acompanhante sem nome'} · {statusNames[guest.status]}</summary>
    <p>{guest.type === 'REGISTERED' ? 'Participante nominal' : 'Acompanhante adicional'}</p>
    <form onSubmit={event => {
      event.preventDefault()
      const fields = new FormData(event.currentTarget)
      submit({ action: 'update', version: guest.version,
        name: String(fields.get('name')).trim() || null, status: fields.get('status') as RsvpStatus })
    }}>
      <fieldset disabled={pending}>
        <div className="field"><label htmlFor={name}>Nome do participante</label><input name="name" id={name} autoComplete="off"
          required={guest.type === 'REGISTERED'} defaultValue={guest.name ?? ''} maxLength={MAX_GUEST_NAME} /></div>
        <div className="field"><label htmlFor={status}>Resposta do participante</label>
          <select name="status" id={status} defaultValue={guest.status}><StatusOptions /></select></div>
        <div className="actions">
          <button className="primary">Salvar participante</button>
          {guest.type === 'ADDITIONAL' && <button type="button" onClick={event => {
            const form = event.currentTarget.form
            const replacement = form && new FormData(form).get('name')
            submit({ action: 'replace', version: guest.version, name: replacement, status: 'PENDING' })
          }}>Substituir acompanhante</button>}
          <button type="button" onClick={remove}>Remover participante</button>
        </div>
      </fieldset>
    </form>
  </details>
}
