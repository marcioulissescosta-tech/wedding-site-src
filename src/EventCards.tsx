import { eventDate, type EventPublic, type LodgingContent } from '../shared/siteContent'
import { EventCard } from './EventCard'
import { EventExtras } from './EventExtras'
import { EventDialog } from './EventDialog'
import { LodgingItems } from './SiteContentViews'

function LodgingCard({ content }: { content?: LodgingContent }) {
  return <EventCard id="hospedagem" title="Hospedagem" icon="🛎️">
    <p>Sugestões de estadia e orientações de viagem — agora dentro de O evento.</p>
    <EventDialog title="Hospedagem" subtitle="Estadia e deslocamento para os convidados." seal="⌂"
      action="Ver orientações" closeLabel="Fechar hospedagem" anchor="#hospedagem">
      {content?.items.length ? <LodgingItems content={content} /> : <p>As orientações serão publicadas após revisão.</p>}
    </EventDialog>
  </EventCard>
}

export function EventCards({ event, lodging }: { event?: EventPublic; lodging?: LodgingContent }) {
  const details = event?.details
  const pending = <span className="event-pending">A definir</span>
  return <section className="event-grid" aria-label="Informações do evento">
    <EventCard title="Cerimônia" icon="💍">
      {details ? <dl className="event-facts">
        <dt>Data e horário da celebração</dt>
        <dd><time dateTime={new Date(details.eventAt).toISOString()}>{eventDate(details.eventAt, details.timeZone)}</time></dd>
      </dl> : <><p>Data, horário e endereço serão informados aqui após a confirmação.</p>{pending}</>}
    </EventCard>
    <EventCard title="Recepção" icon="🥂">
      {event?.instructions ? <p className="editorial-text">{event.instructions}</p>
        : <><p>Local, orientações de chegada e informações da comemoração.</p>{pending}</>}
    </EventCard>
    <EventCard title="Como chegar" icon="📍">
      {details?.venue && details.address ? <dl className="event-facts">
        <dt>Local da celebração</dt>
        <dd>{details.venue}<br />{details.address}</dd>
      </dl> : <><p>Endereço, mapa e detalhes de transporte.</p>{pending}</>}
      {details?.mapUrl && <a className="text-link" href={details.mapUrl} target="_blank" rel="noopener noreferrer">Abrir endereço no mapa (link externo)</a>}
    </EventCard>
    <LodgingCard content={lodging} />
    <EventExtras />
  </section>
}
