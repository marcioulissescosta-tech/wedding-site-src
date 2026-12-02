import type { ReactNode, Ref } from 'react'
import { GuestDrawer } from './GuestPresentation'

export const galleryPageSize = 8
export const galleryDate = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' })

export function GalleryDrawer({ title, trigger, close, busy, children, footer, dirty, closeLabel = 'Fechar' }: {
  title: string; trigger: HTMLElement | null; close: () => void; busy?: boolean; children: ReactNode; footer?: ReactNode; dirty?: boolean; closeLabel?: string
}) {
  function dismiss() {
    if (!dirty || window.confirm('Descartar alterações deste formulário?')) close()
  }
  return <GuestDrawer title={title} returnFocus={trigger} close={dismiss} busy={busy} initialFocus=".guest-drawer-close"
    footer={<><button type="button" disabled={busy} onClick={dismiss}>{closeLabel}</button>{footer}</>}>
    <div className="gallery-drawer-content">{children}</div>
  </GuestDrawer>
}

export function GallerySurface({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return <section className="guest-surface" aria-label={title}>
    <header className="guest-surface-head"><h2>{title}</h2><p>{hint}</p></header>
    {children}
  </section>
}

export function GallerySearch({ label, value, change, inputRef }: { label: string; value: string; change: (value: string) => void; inputRef?: Ref<HTMLInputElement> }) {
  return <div className="guest-filters"><input ref={inputRef} type="search" aria-label={label} placeholder={label + '...'} value={value} maxLength={120}
    onChange={event => change(event.target.value)} /></div>
}

export function GalleryTable({ columns, children }: { columns: string[]; children: ReactNode }) {
  return <div className="guest-table gallery-table"><table role="table">
    <thead role="rowgroup"><tr role="row">{columns.map(column => <th key={column} scope="col" role="columnheader">{column}</th>)}</tr></thead>
    <tbody role="rowgroup">{children}</tbody>
  </table></div>
}

export function GalleryPager({ offset, total, hasMore, move }: { offset: number; total: number; hasMore: boolean; move: (value: number) => void }) {
  return <nav className="guest-list-footer" aria-label="Paginação">
    <span>{total && offset < total ? 'Exibindo ' + (offset + 1) + '–' + Math.min(offset + galleryPageSize, total) + ' de ' + total : 'Nenhum resultado'}</span>
    <span className="guest-row-actions">
      <button type="button" disabled={!offset} onClick={() => move(offset - galleryPageSize)}>Anterior</button>
      <button type="button" disabled={!hasMore || offset + galleryPageSize > 10000} onClick={() => move(offset + galleryPageSize)}>Próxima</button>
    </span>
  </nav>
}
