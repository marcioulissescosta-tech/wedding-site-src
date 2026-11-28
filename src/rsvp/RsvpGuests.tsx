import { useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { MAX_GUEST_NAME, type Guest, type InvitationView, type RsvpStatus } from '../../shared/rsvp'
import { SiteLink } from '../SiteLayout'
import { changeGuest, saveGuest } from './client'

export type RsvpMutation = (perform: () => Promise<void>, success: string, reconciled?: (view: InvitationView) => boolean) => Promise<boolean>

const labels: Record<RsvpStatus, string> = { PENDING: 'Pendente', CONFIRMED: 'Confirmado', DECLINED: 'Recusado' }
const switchPositions = ['DECLINED', 'PENDING', 'CONFIRMED'] as const

function NominalRow({ guest, readOnly, pending, mutate, onFilteredResponse }: {
  guest: Guest; readOnly: boolean; pending: boolean; mutate: RsvpMutation; onFilteredResponse?: () => void
}) {
  const id = useId()
  const title = guest.name ?? 'Convidado nominal'

  async function save(status: RsvpStatus) {
    if (pending || status === guest.status) return
    if (await mutate(() => changeGuest(guest.id, { version: guest.version, action: 'respond', status }), 'Resposta salva.')) onFilteredResponse?.()
  }

  return <li className="rsvp-row">
    <div><h3>{title}</h3><small className="rsvp-participant-type">Nominal</small></div>
    <p className="rsvp-state" data-status={guest.status}>{labels[guest.status]}</p>
    {!readOnly && <fieldset role="radiogroup" aria-labelledby={`${id}-status`} className="rsvp-tristate" aria-busy={pending} aria-disabled={pending}>
      <legend id={`${id}-status`} className="sr-only">Resposta de {title}</legend>
      <div className="rsvp-switch" data-status={guest.status}>
        {switchPositions.map(value => <label key={value}>
          <input className="sr-only" type="radio" name={id} value={value} checked={guest.status === value}
            onChange={() => void save(value)} />
          <span>{labels[value]}</span>
        </label>)}
      </div>
    </fieldset>}
  </li>
}

export function NominalList({ view, pending, mutate, filter, onFilteredResponse }: {
  view: InvitationView; pending: boolean; mutate: RsvpMutation; filter: 'all' | RsvpStatus; onFilteredResponse: () => void
}) {
  const nominal = view.guests.filter(guest => guest.type === 'REGISTERED')
  const visible = filter === 'all' ? nominal : nominal.filter(guest => guest.status === filter)
  return visible.map(guest => <NominalRow key={guest.id} guest={guest}
    readOnly={view.readOnly} pending={pending} mutate={mutate} onFilteredResponse={filter === 'all' ? undefined : onFilteredResponse} />)
}

export function CompanionList({ view, pending, mutate, filter, nominalRows, onReview }: {
  view: InvitationView; pending: boolean; mutate: RsvpMutation; filter: 'all' | RsvpStatus; nominalRows: ReactNode; onReview: () => void
}) {
  const guests = view.guests.filter(guest => guest.type === 'ADDITIONAL')
  const [draft, setDraft] = useState('')
  const [confirmRemoval, setConfirmRemoval] = useState<string>()
  const [expanded, setExpanded] = useState(false)
  const [focusRequest, requestFocus] = useState(0)
  const placedFocus = useRef(0)
  const operation = useRef<{ name: string; id: string } | undefined>(undefined)
  const list = useRef<HTMLOListElement>(null)
  const next = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const full = view.remainingAttendees <= 0
  const empty = guests.length < view.maxAdditionalGuests
  const showSlots = expanded && empty && !view.readOnly
  const hasVisible = filter === 'all' ? view.guests.length > 0 : view.guests.some(guest => guest.status === filter)

  useLayoutEffect(() => {
    if (pending || focusRequest === placedFocus.current) return
    placedFocus.current = focusRequest
    if (next.current && !next.current.disabled) next.current.focus()
    else (list.current?.querySelector<HTMLElement>('li:last-child [data-companion-name]') ?? heading.current)?.focus()
  }, [focusRequest, pending])

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || view.readOnly || full || !draft.trim()) return
    const occupied = guests.length
    if (operation.current?.name !== draft) {
      operation.current = { name: draft, id: crypto.randomUUID() }
    }
    const { name, id } = operation.current
    if (await mutate(() => saveGuest(name, id, occupied), 'Acompanhante confirmado.', updated => updated.guests.some(guest => guest.id === id))) {
      setDraft('')
      operation.current = undefined
    }
    requestFocus(value => value + 1)
  }

  function toggleRemoval(button: HTMLButtonElement, guestId?: string) {
    const row = button.closest('li')
    setConfirmRemoval(guestId)
    requestAnimationFrame(() => row?.querySelector<HTMLButtonElement>(guestId ? '[data-cancel]' : '[data-remove]')?.focus())
  }

  async function remove(guest: Guest) {
    if (await mutate(() => changeGuest(guest.id, { action: 'remove', version: guest.version }), 'Acompanhante removido. A vaga foi liberada.')) {
      setConfirmRemoval(undefined)
      setExpanded(true)
      requestFocus(value => value + 1)
    }
  }

  return <section className="rsvp-section" aria-labelledby="rsvp-participantes">
    <h2 id="rsvp-participantes" className="sr-only" ref={heading} tabIndex={-1}>Participantes</h2>
    {hasVisible ? <ol className="rsvp-rows" ref={list}>
      {nominalRows}
      {guests.map((guest, index) => {
          if (filter !== 'all' && guest.status !== filter) return null
          const position = index + 1
          return <li className="rsvp-row" key={guest.id}>
            <div><h3 tabIndex={-1} data-companion-name>{guest.name ?? 'Acompanhante sem nome'}</h3>
              <small className="rsvp-participant-type">Acompanhante · Vaga {position}</small></div>
            <p className="rsvp-state" data-status={guest.status}>{guest.status === 'CONFIRMED' ? labels.CONFIRMED : `Registro anterior — ${labels[guest.status].toLowerCase()}`}</p>
            {!view.readOnly && (confirmRemoval === guest.id ? <div className="rsvp-actions" role="group" aria-label={`Remover ${guest.name ?? `acompanhante da vaga ${position}`}?`}>
              <button type="button" className="rsvp-button rsvp-secondary" disabled={pending} data-cancel
                onClick={event => toggleRemoval(event.currentTarget)}>Cancelar</button>
              <button type="button" className="rsvp-button" disabled={pending} onClick={() => void remove(guest)}>Confirmar remoção</button>
            </div> : <button type="button" className="rsvp-button rsvp-secondary" disabled={pending} data-remove
              aria-label={`Remover ${guest.name ?? `acompanhante da vaga ${position}`}`} onClick={event => toggleRemoval(event.currentTarget, guest.id)}>Remover</button>)}
          </li>
      })}
    </ol> : <p>Nenhum participante com essa resposta.</p>}
    <div className="rsvp-journey-actions">
      {!view.readOnly && empty && <button type="button" className="rsvp-button rsvp-secondary" aria-expanded={showSlots} aria-controls="rsvp-vagas"
        disabled={full || pending} onClick={() => {
          setExpanded(!expanded)
          if (!expanded) requestFocus(value => value + 1)
        }}>+ Adicionar acompanhante</button>}
      {!view.readOnly && <button type="button" className="rsvp-button rsvp-review" onClick={onReview}>Revisar respostas</button>}
      <SiteLink href="/convite" className="rsvp-button rsvp-secondary">Voltar ao convite</SiteLink>
    </div>
    {view.maxAdditionalGuests === 0 && <p className="rsvp-fine">Este convite não possui vagas adicionais.</p>}
    {!view.readOnly && full && empty && <p id="rsvp-capacidade" className="rsvp-fine">O limite total de presenças confirmadas foi atingido. Uma vaga adicional livre só pode ser usada se houver capacidade para confirmar.</p>}
    <div id="rsvp-vagas" hidden={!showSlots}>
      {showSlots && <>
        <p className="rsvp-fine">Confirme um acompanhante por vez. Para corrigir um nome, remova o registro e cadastre-o novamente.</p>
        <p className="rsvp-fine">Presenças disponíveis: {view.remainingAttendees} de {view.maxAttendees} · Vagas adicionais disponíveis: {view.remainingAdditionalGuests}</p>
        <ol className="rsvp-rows" start={guests.length + 1}>
        {Array.from({ length: view.maxAdditionalGuests - guests.length }, (_, offset) => {
          const position = guests.length + offset + 1
          const available = offset === 0
          return <li className="rsvp-row" key={`empty-${position}`}>
            <form className="rsvp-form rsvp-companion-form" onSubmit={event => void add(event)}>
              <label htmlFor={`rsvp-slot-${position}`}>Nome completo do acompanhante {position}</label>
              <div className="rsvp-actions">
                <input id={`rsvp-slot-${position}`} ref={available ? next : undefined} autoComplete={available ? 'name' : 'off'}
                  required maxLength={MAX_GUEST_NAME} value={available ? draft : ''} disabled={!available || pending}
                  onChange={event => setDraft(event.target.value)} aria-describedby={available && full ? 'rsvp-capacidade' : undefined} />
                <button className="rsvp-button" disabled={!available || pending || full} aria-label={`Confirmar acompanhante ${position}`}>Confirmar</button>
              </div>
              {!available && <small>Disponível após preencher a vaga anterior.</small>}
            </form>
          </li>
        })}
        </ol>
      </>}
    </div>
    {!view.readOnly && <p className="rsvp-fine">As respostas são salvas automaticamente. Você pode alterá-las enquanto o prazo estiver aberto.</p>}
  </section>
}
