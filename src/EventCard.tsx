import type { ReactNode } from 'react'

export function EventCard({ title, icon, id, children }: { title: string; icon: string; id?: string; children: ReactNode }) {
  return <section className="event-card" id={id}>
    <div className="event-card-icon" aria-hidden="true">{icon}</div>
    <h2>{title}</h2>
    {children}
  </section>
}
