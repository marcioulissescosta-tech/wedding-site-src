import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

export function EventDialog({ title, action, actionLabel, closeLabel, anchor, children }: {
  title: string; action: string; actionLabel?: string; closeLabel: string; anchor?: string; children: ReactNode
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
    <dialog ref={dialog} className="event-dialog" id={id} aria-labelledby={id + '-title'} onClose={() => {
      if (dialog.current?.open) return
      setOpen(false)
      trigger.current?.focus()
    }}>
      <header className="event-dialog-header">
        <h2 id={id + '-title'}>{title}</h2>
        <button type="button" className="event-dialog-close" aria-label={closeLabel} onClick={() => dialog.current?.close()}>×</button>
      </header>
      {open && children}
      <form method="dialog" className="event-dialog-actions"><button className="photo-journey-button">Fechar</button></form>
    </dialog>
  </>
}
