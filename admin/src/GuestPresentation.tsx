import type { ReactNode } from 'react'
import { Dialog } from './components'

export function GuestDrawer({ title, close, children, returnFocus, busy, footer, id, initialFocus }: {
  title: string; close: () => void; children: ReactNode; returnFocus?: HTMLElement | null
  busy?: boolean; footer?: ReactNode; id?: string; initialFocus?: string
}) {
  return <Dialog title={title} close={close} returnFocus={returnFocus} busy={busy} className="guests-drawer" initialFocus={initialFocus}>
    <div className="guest-drawer-body" id={id}>{children}</div>
    {footer && <div className="guest-drawer-foot">{footer}</div>}
    <button type="button" className="guest-drawer-close guest-small" aria-label="Fechar painel" disabled={busy} onClick={close}>Fechar</button>
  </Dialog>
}

export function GuestMetrics({ stats }: { stats: [label: string, value: number, detail?: string][] }) {
  return <dl className="guest-metrics">{stats.map(([label, value, detail]) => <div key={label}>
    <dt>{label}</dt><dd className="guest-metric-value">{value}</dd>
    {detail && <dd className="guest-metric-detail">{detail}</dd>}
  </div>)}</dl>
}

export function GuestStatusFilters<T extends string>({ values, active, select }: {
  values: ReadonlyArray<readonly [T, string, number?]>; active: T; select: (value: T) => void
}) {
  return <div className="guest-status-filters" role="group" aria-label="Filtrar por estado">
    {values.map(([value, label, count]) => <button key={value} type="button" aria-pressed={active === value} onClick={() => select(value)}>
      {label}{count !== undefined && <span className="guest-quantity" aria-hidden="true">{count}</span>}
    </button>)}
  </div>
}
