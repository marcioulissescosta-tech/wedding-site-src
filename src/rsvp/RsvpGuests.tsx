import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { MAX_GUEST_NAME, RSVP_STATUSES, type Guest, type InvitationView, type RsvpStatus } from '../../shared/rsvp'
import { changeGuest, saveGuest } from './client'

export type RsvpMutation = (perform: () => Promise<void>, success: string, reconciled?: (view: InvitationView) => boolean) => Promise<boolean>

const labels: Record<RsvpStatus, string> = { PENDING: 'Pendente', CONFIRMED: 'Confirmado', DECLINED: 'Recusado' }

function NominalRow({ guest, readOnly, pending, mutate }: {
  guest: Guest; readOnly: boolean; pending: boolean; mutate: RsvpMutation
}) {
  const id = useId()
  const [choice, setChoice] = useState<{ version: number; status: RsvpStatus }>()
  const form = useRef<HTMLFormElement>(null)
  const status = choice?.version === guest.version ? choice.status : guest.status
  const title = guest.name ?? 'Convidado nominal'

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || readOnly || status === guest.status) return
    await mutate(() => changeGuest(guest.id, { version: guest.version, action: 'respond', status }), 'Resposta salva.')
    setChoice(undefined)
    requestAnimationFrame(() => form.current?.querySelector<HTMLInputElement>('input:checked')?.focus())
  }

  return <li className="rsvp-row">
    <div><h3>{title}</h3><p>Resposta atual <strong className="rsvp-state" data-status={guest.status}>{labels[guest.status]}</strong></p></div>
    {!readOnly && <form className="rsvp-response" ref={form} onSubmit={event => void save(event)}>
      <fieldset role="radiogroup" aria-labelledby={`${id}-status`} className="rsvp-tristate" disabled={pending}>
        <legend id={`${id}-status`} className="sr-only">Resposta de {title}</legend>
        {RSVP_STATUSES.map(value => <label key={value} data-status={value}>
          <input type="radio" name={id} value={value} checked={status === value}
            onChange={() => setChoice({ version: guest.version, status: value })} />
          <span>{labels[value]}</span>
        </label>)}
      </fieldset>
      <button className="rsvp-button" disabled={pending || status === guest.status}>Salvar resposta</button>
    </form>}
  </li>
}

export function NominalList({ view, pending, mutate }: { view: InvitationView; pending: boolean; mutate: RsvpMutation }) {
  const nominal = view.guests.filter(guest => guest.type === 'REGISTERED')
  return <section className="content-panel" aria-labelledby="rsvp-nominais">
    <h2 id="rsvp-nominais">Convidados nominais</h2>
    {nominal.length ? <ul className="rsvp-rows">{nominal.map(guest => <NominalRow key={guest.id} guest={guest}
      readOnly={view.readOnly} pending={pending} mutate={mutate} />)}</ul> : <p>Este grupo não tem convidados nominais.</p>}
  </section>
}

export function CompanionList({ view, pending, mutate }: { view: InvitationView; pending: boolean; mutate: RsvpMutation }) {
  const guests = view.guests.filter(guest => guest.type === 'ADDITIONAL')
  const [draft, setDraft] = useState('')
  const [confirmRemoval, setConfirmRemoval] = useState<string>()
  const [focusRequest, requestFocus] = useState(0)
  const placedFocus = useRef(0)
  const operation = useRef<{ name: string; id: string } | undefined>(undefined)
  const list = useRef<HTMLOListElement>(null)
  const next = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const full = view.remainingAttendees <= 0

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
      requestFocus(value => value + 1)
    }
  }

  return <section className="content-panel" aria-labelledby="rsvp-acompanhantes">
    <h2 id="rsvp-acompanhantes" ref={heading} tabIndex={-1}>Acompanhantes adicionais</h2>
    {view.maxAdditionalGuests === 0 ? <p>Este convite não possui vagas adicionais.</p> : <>
      {!view.readOnly && <p>Confirme um acompanhante por vez. Para corrigir um nome, remova o registro e cadastre-o novamente.</p>}
      {!view.readOnly && full && guests.length < view.maxAdditionalGuests && <p id="rsvp-capacidade">O limite total de presenças confirmadas foi atingido. Uma vaga adicional livre só pode ser usada se houver capacidade para confirmar.</p>}
      <ol className="rsvp-rows" ref={list}>
        {Array.from({ length: view.maxAdditionalGuests }, (_, index) => {
          const guest = guests[index]
          const position = index + 1
          if (guest) return <li className="rsvp-row" key={guest.id}>
            <div className="rsvp-actions">
              <p><span className="rsvp-slot">Vaga {position}</span>{' '}<strong tabIndex={-1} data-companion-name>{guest.name ?? 'Acompanhante sem nome'}</strong></p>
              <p className="rsvp-state" data-status={guest.status}>{guest.status === 'CONFIRMED' ? labels.CONFIRMED : `Registro anterior — ${labels[guest.status].toLowerCase()}`}</p>
            </div>
            {!view.readOnly && (confirmRemoval === guest.id ? <div className="rsvp-actions" role="group" aria-label={`Remover ${guest.name ?? `acompanhante da vaga ${position}`}?`}>
              <button type="button" className="rsvp-button rsvp-secondary" disabled={pending} data-cancel
                onClick={event => toggleRemoval(event.currentTarget)}>Cancelar</button>
              <button type="button" className="rsvp-button" disabled={pending} onClick={() => void remove(guest)}>Confirmar remoção</button>
            </div> : <button type="button" className="rsvp-button rsvp-secondary" disabled={pending} data-remove
              aria-label={`Remover ${guest.name ?? `acompanhante da vaga ${position}`}`} onClick={event => toggleRemoval(event.currentTarget, guest.id)}>Remover</button>)}
          </li>
          const available = index === guests.length && !view.readOnly
          return <li className="rsvp-row" key={`empty-${position}`}>
            <form className="rsvp-form rsvp-companion-form" onSubmit={event => void add(event)}>
              <label htmlFor={`rsvp-slot-${position}`}>Nome completo do acompanhante {position}</label>
              <div className="rsvp-actions">
                <input id={`rsvp-slot-${position}`} ref={available ? next : undefined} autoComplete={available ? 'name' : 'off'}
                  required maxLength={MAX_GUEST_NAME} value={available ? draft : ''} disabled={!available || pending}
                  onChange={event => setDraft(event.target.value)} aria-describedby={available && full ? 'rsvp-capacidade' : undefined} />
                <button className="rsvp-button" disabled={!available || pending || full} aria-label={`Confirmar acompanhante ${position}`}>Confirmar</button>
              </div>
              {!available && <small>{view.readOnly ? 'Vaga disponível apenas para consulta.' : 'Disponível após preencher a vaga anterior.'}</small>}
            </form>
          </li>
        })}
      </ol>
    </>}
  </section>
}
