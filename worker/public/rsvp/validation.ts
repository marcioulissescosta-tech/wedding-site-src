import { MAX_GUEST_NAME, RSVP_STATUSES, type GuestChange, type RsvpStatus } from '../../../shared/rsvp'

type Fields = Record<string, unknown>

export const exactFields = (fields: Fields, keys: string[]) =>
  Object.keys(fields).length === keys.length && keys.every(key => Object.hasOwn(fields, key))

export function guestName(value: unknown): string | undefined {
  if (typeof value !== 'string' || /[\p{Cc}\p{Cf}]/u.test(value)) return
  const name = value.trim().normalize('NFC')
  if (name && Array.from(name).length <= MAX_GUEST_NAME) return name
}

export function companionName(value: unknown): string | undefined {
  const name = guestName(value)
  if (!name) return
  const parts = name.split(/\s+/u)
  if (parts.length >= 2 && parts.every(part => /\p{L}/u.test(part) && /^[\p{L}\p{M}\p{Pd}.'’ʼ]+$/u.test(part))) return parts.join(' ')
}

export function guestChange(fields: Fields): GuestChange | undefined {
  const { action, version, status } = fields
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) return

  switch (action) {
    case 'respond':
      if (exactFields(fields, ['action', 'version', 'status']) && RSVP_STATUSES.includes(status as RsvpStatus)) {
        return { action, version, status: status as RsvpStatus }
      }
      break
    case 'rename':
    case 'replace': {
      const name = guestName(fields.name)
      if (name && exactFields(fields, ['action', 'version', 'name'])) return { action, version, name }
      break
    }
    case 'remove':
      if (exactFields(fields, ['action', 'version'])) return { action, version }
      break
  }
}

export async function emptyBody(request: Request): Promise<boolean> {
  if (Number(request.headers.get('content-length')) > 0) return false
  if (!request.body) return true
  const reader = request.body.getReader()
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return true
      if (value.byteLength) {
        await reader.cancel()
        return false
      }
    }
  } finally {
    reader.releaseLock()
  }
}

// Cap actual bytes even if Content-Length was absent or incorrect.
export async function readJson(request: Request, limit = 2048): Promise<Fields | undefined> {
  const contentType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (contentType !== 'application/json' || !request.body) return
  if (Number(request.headers.get('content-length')) > limit) return
  const reader = request.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let length = 0
  let text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > limit) {
        await reader.cancel()
        return
      }
      text += decoder.decode(value, { stream: true })
    }
    const value: unknown = JSON.parse(text + decoder.decode())
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Fields
  } catch {
    return
  } finally {
    reader.releaseLock()
  }
}
