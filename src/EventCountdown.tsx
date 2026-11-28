import { useEffect, useMemo, useState } from 'react'
import { flushSync } from 'react-dom'
import { EVENT_COUNTDOWN_API, eventCountdown, type EventTiming } from '../shared/eventCountdown'
import { INVITATION_CONTEXT_CHANGE, invitationContext, invitationFetch } from './rsvp/client'

const recheckInterval = 15_000
const number = new Intl.NumberFormat('pt-BR', { minimumIntegerDigits: 2 })

export function EventCountdown() {
  const [timing, setTiming] = useState<EventTiming>()

  useEffect(() => {
    let pending: AbortController | undefined
    let recheck: number | undefined
    function clear() {
      pending?.abort()
      window.clearTimeout(recheck)
      setTiming(undefined)
    }
    function refresh() {
      clear()
      if (document.hidden || !invitationContext()) return
      const request = new AbortController()
      pending = request
      recheck = window.setTimeout(refresh, recheckInterval)
      void invitationFetch(EVENT_COUNTDOWN_API, { signal: request.signal })
        .then(response => response.status === 200 ? response.json() as Promise<EventTiming> : undefined)
        .then(result => {
          if (!request.signal.aborted && !document.hidden && result
            && Number.isSafeInteger(result.eventAt) && typeof result.timeZone === 'string') setTiming(result)
        })
        .catch(() => { /* Keep the footer empty until the next successful check. */ })
    }
    // Remove private markup before the browser can store the document in BFCache.
    const hide = () => flushSync(clear)
    const visible = () => { if (document.hidden) hide(); else refresh() }
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', refresh)
    window.addEventListener('focus', refresh)
    window.addEventListener(INVITATION_CONTEXT_CHANGE, refresh)
    document.addEventListener('visibilitychange', visible)
    refresh()
    return () => {
      pending?.abort()
      window.clearTimeout(recheck)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener('focus', refresh)
      window.removeEventListener(INVITATION_CONTEXT_CHANGE, refresh)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [])

  return timing ? <CountdownClock {...timing} /> : null
}

function CountdownClock({ eventAt, timeZone }: EventTiming) {
  const calculate = useMemo(() => eventCountdown(eventAt, timeZone), [eventAt, timeZone])
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (calculate(Date.now()).kind === 'hidden') return
    const timer = window.setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (calculate(current).kind === 'hidden') window.clearInterval(timer)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [calculate])

  const state = calculate(now)
  if (state.kind === 'hidden') return null
  return <div className="footer-countdown" role="timer" aria-label="Contagem regressiva do casamento" aria-live="off">
    {state.kind === 'today' ? <strong>É hoje!</strong> : <ul>
      <li><strong>{number.format(state.days)}</strong> dias</li>
      <li><strong>{number.format(state.hours)}</strong> horas</li>
      <li><strong>{number.format(state.minutes)}</strong> minutos</li>
      <li><strong>{number.format(state.seconds)}</strong> segundos</li>
    </ul>}
  </div>
}
