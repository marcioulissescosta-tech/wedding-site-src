import { useId, useState, type FormEvent } from 'react'
import type { AdminGuest, AdminInvitation, EventOption } from '../../shared/admin'
import { MAX_GUEST_NAME, type RsvpStatus } from '../../shared/rsvp'
import { dateLabel, StatusOptions, statusNames } from './components'

export type Run = (task: () => Promise<void>, success: string) => Promise<boolean>
export type Confirm = (title: string, description: string, action: () => Promise<void>) => void

const isoHint = 'AAAA-MM-DDTHH:mm:ss-03:00'

export function InvitationForm({ invitation, events, pending, submit }: {
  invitation?: AdminInvitation; events: EventOption[]; pending: boolean; submit: (value: object) => Promise<boolean>
}) {
  const group = useId()
  const event = useId()
  const expiry = useId()
  const attendees = useId()
  const companions = useId()
  const names = useId()
  async function handle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const data = {
      groupName: fields.get('groupName'), expiresAt: fields.get('expiresAt'),
      maxAttendees: Number(fields.get('maxAttendees')), maxAdditionalGuests: Number(fields.get('maxAdditionalGuests')),
    }
    const saved = await submit(invitation ? { ...data, version: invitation.version } : {
      ...data, eventId: fields.get('eventId'), registered: String(fields.get('registered')).split(/\r?\n/).map(name => name.trim()).filter(Boolean),
    })
    if (saved && !invitation) form.reset()
  }
  return <form onSubmit={event => void handle(event)}>
    <fieldset disabled={pending}>
      {!invitation && <div className="field"><label htmlFor={event}>Evento</label>
        <select id={event} name="eventId" required>
          <option value="">Selecione um evento</option>
          {events.map(option => <option key={option.id} value={option.id}>{dateLabel(option.deadline)} · {option.id}</option>)}
        </select></div>}
      <div className="field"><label htmlFor={group}>Nome do grupo</label><input id={group} name="groupName" defaultValue={invitation?.groupName} required maxLength={MAX_GUEST_NAME} /></div>
      <div className="field"><label htmlFor={expiry}>Expiração do convite (ISO)</label><input id={expiry} name="expiresAt" placeholder={isoHint}
        defaultValue={invitation ? new Date(invitation.expiresAt).toISOString() : ''} maxLength={30} required /></div>
      <div className="field-grid">
        <div className="field"><label htmlFor={attendees}>Limite de presenças</label><input id={attendees} name="maxAttendees" type="number" step={1} min={0} defaultValue={invitation?.maxAttendees} required /></div>
        <div className="field"><label htmlFor={companions}>Vagas adicionais</label><input id={companions} name="maxAdditionalGuests" type="number" step={1} min={0} defaultValue={invitation?.maxAdditionalGuests ?? 0} required /></div>
      </div>
      {!invitation && <div className="field"><label htmlFor={names}>Participantes nominais (um nome por linha)</label>
        <textarea id={names} name="registered" rows={3} maxLength={6100} /></div>}
      <button className="primary">{invitation ? 'Salvar convite' : 'Criar convite'}</button>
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
