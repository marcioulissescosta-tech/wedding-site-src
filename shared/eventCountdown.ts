export const EVENT_COUNTDOWN_API = '/api/content/event-countdown'
export interface EventTiming { eventAt: number; timeZone: string }

type CountdownState = { kind: 'hidden' } | { kind: 'today' }
  | { kind: 'countdown'; days: number; hours: number; minutes: number; seconds: number }

// Compare civil dates in the event's timezone. Elapsed time uses UTC instants.
export function eventCountdown(eventAt: number, timeZone: string): (now: number) => CountdownState {
  if (!Number.isSafeInteger(eventAt)) return () => ({ kind: 'hidden' })
  try {
    const format = new Intl.DateTimeFormat('en', {
      timeZone, calendar: 'iso8601', numberingSystem: 'latn', year: 'numeric', month: 'numeric', day: 'numeric',
    })
    function civilDay(instant: number) {
      const parts = format.formatToParts(instant)
      const get = (type: 'year' | 'month' | 'day') => Number(parts.find(part => part.type === type)?.value)
      return get('year') * 10_000 + get('month') * 100 + get('day')
    }
    const eventDay = civilDay(eventAt)
    return now => {
      if (!Number.isFinite(now) || Math.abs(now) > 8.64e15) return { kind: 'hidden' }
      const day = civilDay(now)
      if (day > eventDay) return { kind: 'hidden' }
      if (day === eventDay) return { kind: 'today' }
      const remaining = Math.ceil(Math.max(0, eventAt - now) / 1000)
      return { kind: 'countdown', days: Math.floor(remaining / 86400), hours: Math.floor(remaining / 3600) % 24,
        minutes: Math.floor(remaining / 60) % 60, seconds: remaining % 60 }
    }
  } catch { return () => ({ kind: 'hidden' }) }
}
