import type { ReactNode } from 'react'
import { Dialog } from './components'

export function MuralAdminDrawer({ title, trigger, close, footer, busy, children }: {
  title: string; trigger: HTMLElement; close: () => void; footer: string; busy?: boolean; children: ReactNode
}) {
  return <Dialog title={title} className="mural-admin-drawer" returnFocus={trigger} close={close} busy={busy}
    initialFocus=".mural-admin-close">
    <button type="button" className="mural-admin-button small mural-admin-close" aria-label="Fechar painel" disabled={busy}
      onClick={close}><span aria-hidden="true">✕</span>Fechar</button>
    <div className="mural-admin-drawer-body">{children}</div>
    <footer className="mural-admin-drawer-footer">
      <button type="button" className="mural-admin-button" disabled={busy} onClick={close}>{footer}</button>
    </footer>
  </Dialog>
}
