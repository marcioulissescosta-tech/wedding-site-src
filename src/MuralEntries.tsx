import type { ReactNode } from 'react'
import type { MuralEntry, MuralLayout } from '../shared/messages'
import './mural.css'

type Entry = Omit<MuralEntry, 'likedByInvitation'>

export function MuralEntries<T extends Entry>({ items, layout, actions, editorialCards = false }: {
  items: T[]; layout: MuralLayout; actions?: (item: T) => ReactNode; editorialCards?: boolean
}) {
  const editorial = editorialCards && layout === 'CARDS'
  return <ul className="mural-entries" data-layout={layout} data-editorial-cards={editorial || undefined} aria-label="Recados publicados">
    {items.map(item => <li key={item.id} className="mural-entry">
      {editorial && <div className="mural-entry-eyebrow">Com carinho</div>}
      <figure>
        <blockquote>{item.body}</blockquote>
        <figcaption>
          {editorial && <span aria-hidden="true">— </span>}
          <span className={editorial ? 'mural-author-label' : undefined}>Inicial do remetente </span>{item.author}
        </figcaption>
      </figure>
      <div className="mural-reaction">
        {actions?.(item)}
        {editorial && !actions && <span className="mural-reaction-symbol" aria-hidden="true">♡</span>}
        <span>{item.likes} {item.likes === 1 ? 'curtida' : 'curtidas'}</span>
      </div>
    </li>)}
  </ul>
}
