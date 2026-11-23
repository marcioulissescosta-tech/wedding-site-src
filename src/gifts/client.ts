import { RSVP_CONTEXT_HEADER } from '../../shared/rsvp'
import { invitationContext } from '../rsvp/client'

export async function fetchGift<T>(path: string, body?: object, invited = false): Promise<T> {
  const headers = new Headers()
  if (body) headers.set('Content-Type', 'application/json')
  if (invited) {
    const context = invitationContext()
    if (context) headers.set(RSVP_CONTEXT_HEADER, context)
  }
  const result = await fetch(path, { ...body && { method: 'POST', body: JSON.stringify(body) }, headers,
    mode: 'same-origin', credentials: 'same-origin', cache: 'no-store', redirect: 'error', referrerPolicy: 'origin' })
  if (!result.ok) throw new Error(((await result.json().catch(() => ({}))) as { error?: string }).error)
  return result.json() as Promise<T>
}
