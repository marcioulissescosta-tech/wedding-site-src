import type { InvitationView } from '../../shared/rsvp'
import type { EventDetails } from '../../shared/siteContent'
import { SiteLink } from '../SiteLayout'
import { InvitationArtwork } from './InvitationArtwork'
import './invitation.css'

export function hasNominalResponses(view: InvitationView) {
  const nominal = view.guests.filter(person => person.type === 'REGISTERED')
  return nominal.length > 0 && nominal.every(person => person.status !== 'PENDING')
}

export function InvitationCard({ view, leave, details }: { view: InvitationView; leave: () => void; details?: EventDetails }) {
  const answered = hasNominalResponses(view)
  const showThanks = view.readOnly || answered
  const action = view.readOnly ? 'Consultar confirmação' : answered ? 'Consultar ou alterar confirmação' : 'Confirme sua presença'
  const instruction = view.readOnly ? 'O prazo de confirmação terminou. Suas respostas estão disponíveis somente para consulta.'
    : answered ? 'Você pode consultar ou alterar as respostas do seu grupo enquanto o prazo estiver aberto.'
      : 'Você poderá confirmar cada participante e cadastrar acompanhantes autorizados.'

  return <div className="invitation-wrap">
    <InvitationArtwork groupName={view.groupName} details={details} />
    <div className="invitation-response">
      {showThanks && <p className="invitation-thanks">Obrigado por confirmar a presença</p>}
      {showThanks && <p>{instruction}</p>}
      <SiteLink href="/rsvp" className={view.readOnly ? 'invitation-action invitation-action-secondary' : 'invitation-action'}>{action}</SiteLink>
      {!showThanks && <p>{instruction}</p>}
      <button type="button" className="invitation-exit" onClick={leave}>Sair do convite</button>
    </div>
  </div>
}
