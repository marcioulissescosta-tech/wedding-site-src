import { invitationFetch } from '../rsvp/client'

export async function fetchGift<T>(path: string, body?: object): Promise<T> {
  const headers = new Headers()
  if (body) headers.set('Content-Type', 'application/json')
  const result = await invitationFetch(path, { ...body && { method: 'POST', body: JSON.stringify(body) }, headers })
  if (!result.ok) throw new Error(((await result.json().catch(() => ({}))) as { error?: string }).error)
  return result.json() as Promise<T>
}
