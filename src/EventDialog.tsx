import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

export function EventDialog({ title, subtitle, seal, action, actionLabel, closeLabel, anchor, children }: {
  title: string; subtitle: string; seal: string; action: string; actionLabel?: string; closeLabel: string
  anchor?: string; children: ReactNode
}) {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)

  function show() {
    const element = dialog.current
    if (!element || element.open) return
    element.showModal()
    setOpen(true)
  }

  useEffect(() => {
    if (!anchor) return
    function openAnchor() {
      if (location.hash === anchor) show()
    }
    openAnchor()
    window.addEventListener('hashchange', openAnchor)
    return () => window.removeEventListener('hashchange', openAnchor)
  }, [anchor])

  return <>
    <button ref={trigger} type="button" className="photo-journey-button" aria-haspopup="dialog" aria-controls={id}
      aria-label={actionLabel} onClick={show}>{action}</button>
    <dialog ref={dialog} className="event-dialog" id={id} aria-labelledby={id + '-title'} aria-describedby={id + '-intro'} onClose={() => {
      if (dialog.current?.open) return
      setOpen(false)
      trigger.current?.focus()
    }}>
      <div className="event-dialog-paper">
        <header className="event-dialog-header">
          <span className="event-dialog-seal" aria-hidden="true">{seal}</span>
          <div>
            <h2 id={id + '-title'}>{title}</h2>
            <p id={id + '-intro'}>{subtitle}</p>
          </div>
          <button type="button" className="event-dialog-close" aria-label={closeLabel} onClick={() => dialog.current?.close()}>×</button>
        </header>
        <div className="event-dialog-content" tabIndex={0}>{open && children}</div>
      </div>
    </dialog>
  </>
}
