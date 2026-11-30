import type { ReactNode } from 'react'
import type { GalleryLayout, GalleryPhoto } from '../shared/gallery'

export function GalleryPictureList({ items, layout, position, turn, renderPhoto }: {
  items: GalleryPhoto[]; layout: GalleryLayout; position: number
  turn: (position: number) => void; renderPhoto: (item: GalleryPhoto) => ReactNode
}) {
  return <>
    {layout === 'CAROUSEL' && <div className="photo-journey-actions photo-actions-centered">
      <button className="photo-journey-button" onClick={() => turn(position - 1)} disabled={position === 0}>Foto anterior</button>
      <span aria-live="polite">{position + 1} de {items.length}</span>
      <button className="photo-journey-button" onClick={() => turn(position + 1)} disabled={position + 1 >= items.length}>Próxima foto</button>
    </div>}
    <ul className={`book-mosaic book-${layout.toLowerCase()}`} aria-label="Fotografias do álbum">
      {(layout === 'CAROUSEL' ? items.slice(position, position + 1) : items).map(item => <li key={item.mediaId}>{renderPhoto(item)}</li>)}
    </ul>
  </>
}
