import { useId } from 'react'
import type { EventDetails } from '../../shared/siteContent'

export function InvitationArtwork({ groupName, details, artwork }: {
  groupName: string; details?: EventDetails; artwork?: readonly [string, string]
}) {
  const heading = useId()
  return <section className="invitation-card" aria-labelledby={heading}>
    <div className="invitation-letterpress">
      {artwork?.map((src, index) => <img key={src} className={`invitation-floral invitation-floral-${index}`} src={src} alt="" />)}
      <p className="invitation-intro">Com amor e alegria</p>
      <p className="invitation-couple">Luzia <span>&amp;</span> Marcio</p>
      <div className="invitation-rule" aria-hidden="true" />
      <p className="invitation-formal">Têm a alegria de convidar você e sua família para celebrar um momento muito especial.</p>
      <p className="invitation-dedication">Convite especialmente para</p>
      <h2 id={heading}>{groupName}</h2>
      {details && <div className="invitation-ceremony" role="group" aria-label={details.venue ? 'Data e local da celebração' : 'Data e horário da celebração'}>
        <time dateTime={new Date(details.eventAt).toISOString()}>
          <span>{new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: details.timeZone }).format(details.eventAt)}</span>
        </time>
        <p>às {new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short', timeZone: details.timeZone }).format(details.eventAt)}
          {details.venue && <><br />{details.venue}<br />{details.address}</>}</p>
      </div>}
      <div className="invitation-rule" aria-hidden="true" />
      <p className="invitation-formal">Esperamos vocês para compartilhar esse dia inesquecível.</p>
    </div>
  </section>
}
