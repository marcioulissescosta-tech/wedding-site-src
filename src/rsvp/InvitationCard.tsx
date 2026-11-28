import type { InvitationView } from '../../shared/rsvp'
import { INVITED_CONTENT_API, type SiteContent } from '../../shared/siteContent'
import { SiteLink } from '../SiteLayout'
import { useInvitationData } from '../SiteContentViews'
import './invitation.css'

export function hasNominalResponses(view: InvitationView) {
  const nominal = view.guests.filter(person => person.type === 'REGISTERED')
  return nominal.length > 0 && nominal.every(person => person.status !== 'PENDING')
}

export function InvitationCard({ view, leave }: { view: InvitationView; leave: () => void }) {
  const content = useInvitationData<SiteContent>(INVITED_CONTENT_API, true)
  const details = content.status === 'allowed' ? content.data.event?.details : undefined
  const answered = hasNominalResponses(view)
  const showThanks = view.readOnly || answered
  const action = view.readOnly ? 'Consultar confirmação' : answered ? 'Consultar ou alterar confirmação' : 'Confirme sua presença'
  const instruction = view.readOnly ? 'O prazo de confirmação terminou. Suas respostas estão disponíveis somente para consulta.'
    : answered ? 'Você pode consultar ou alterar as respostas do seu grupo enquanto o prazo estiver aberto.'
      : 'Você poderá confirmar cada participante e cadastrar acompanhantes autorizados.'

  return <div className="invitation-wrap">
    <section className="invitation-card" aria-labelledby="invitation-family">
      <div className="invitation-letterpress">
        <p className="invitation-intro">Com amor e alegria</p>
        <p className="invitation-couple">Luzia <span>&amp;</span> Marcio</p>
        <div className="invitation-rule" aria-hidden="true" />
        <p className="invitation-formal">Têm a alegria de convidar você e sua família para celebrar um momento muito especial.</p>
        <p className="invitation-dedication">Convite especialmente para</p>
        <h2 id="invitation-family">{view.groupName}</h2>
        {details && <div className="invitation-ceremony" role="group" aria-label="Data e local da celebração">
          <time dateTime={new Date(details.eventAt).toISOString()}>
            <span>{new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: details.timeZone }).format(details.eventAt)}</span>
            <span>às {new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short', timeZone: details.timeZone }).format(details.eventAt)}</span>
          </time>
          <p><strong>{details.venue}</strong><br />{details.address}</p>
        </div>}
        <div className="invitation-rule" aria-hidden="true" />
        <p className="invitation-formal">Esperamos vocês para compartilhar esse dia inesquecível.</p>
      </div>
    </section>
    <div className="invitation-response">
      {showThanks && <p className="invitation-thanks">Obrigado por confirmar a presença</p>}
      {showThanks && <p>{instruction}</p>}
      <SiteLink href="/rsvp" className={view.readOnly ? 'invitation-action invitation-action-secondary' : 'invitation-action'}>{action}</SiteLink>
      {!showThanks && <p>{instruction}</p>}
      <button type="button" className="invitation-exit" onClick={leave}>Sair do convite</button>
    </div>
  </div>
}
