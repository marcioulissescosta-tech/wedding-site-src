import type { ReactNode } from 'react'
import type { MuralEntry, MuralLayout } from '../shared/messages'
import './mural.css'

type Entry = Omit<MuralEntry, 'likedByInvitation'>

export function MuralEntries<T extends Entry>({ items, layout, actions }: {
  items: T[]; layout: MuralLayout; actions?: (item: T) => ReactNode
}) {
  return <ul className="mural-entries" data-layout={layout} aria-label="Recados publicados">
    {items.map(item => <li key={item.id} className="mural-entry">
      <figure>
        <blockquote>{item.body}</blockquote>
        <figcaption>Inicial do remetente {item.author}</figcaption>
      </figure>
      <div className="mural-reaction">
        {actions?.(item)}
        <span>{item.likes} {item.likes === 1 ? 'curtida' : 'curtidas'}</span>
      </div>
    </li>)}
  </ul>
}
