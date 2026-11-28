import type { InvitationView } from '../../shared/rsvp'
import { eventDate, INVITED_CONTENT_API, type SiteContent } from '../../shared/siteContent'
import { SiteLink } from '../SiteLayout'
import { useInvitationData } from '../SiteContentViews'
import './invitation.css'

export function InvitationCard({ view, leave }: { view: InvitationView; leave: () => void }) {
  const content = useInvitationData<SiteContent>(INVITED_CONTENT_API, true)
  const details = content.status === 'allowed' ? content.data.event?.details : undefined
  const nominal = view.guests.filter(person => person.type === 'REGISTERED')
  const answered = nominal.length > 0 && nominal.every(person => person.status !== 'PENDING')
  const showThanks = view.readOnly || answered
  const action = view.readOnly ? 'Consultar confirmação' : answered ? 'Consultar ou alterar confirmação' : 'Confirme sua presença'

  return <>
    <section className="invitation-card" aria-labelledby="invitation-family">
      <div className="invitation-letterpress">
        <p className="invitation-intro">Convidamos você para celebrar nosso casamento</p>
        <p className="invitation-couple">Luzia <span>e</span> Marcio</p>
        <div className="invitation-rule" aria-hidden="true" />
        <h2 id="invitation-family">{view.groupName}</h2>
        {details && <div className="invitation-ceremony" role="group" aria-label="Data e local da celebração">
          <time dateTime={new Date(details.eventAt).toISOString()}>{eventDate(details.eventAt, details.timeZone)}</time>
          <p><strong>{details.venue}</strong><br />{details.address}</p>
        </div>}
      </div>
    </section>
    <div className="invitation-response">
      {showThanks && <p>Obrigado por confirmar a presença</p>}
      <SiteLink href="/rsvp" className={showThanks ? 'invitation-action invitation-action-secondary' : 'invitation-action'}>{action}</SiteLink>
      <button type="button" className="invitation-exit" onClick={leave}>Sair do convite</button>
    </div>
  </>
}
