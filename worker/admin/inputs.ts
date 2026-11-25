import { INVITE_STATES, type InviteState } from '../../shared/admin'
import { isOpaqueId, RSVP_STATUSES, type RsvpStatus } from '../../shared/rsvp'
import { exactFields, guestName } from '../public/rsvp/validation'
import { toUtcMilliseconds } from '../public/rsvp/time'
import type { ExportFilters, InviteFields, Pagination } from './repository'

export type Fields = Record<string, unknown>
const PAGE_LIMIT = 25
export const CSV_LIMIT = 2000

export function instant(value: unknown): number | undefined {
  if (typeof value !== 'string' || value.length > 30) return
  try { return toUtcMilliseconds(value) } catch { return }
}

export function integer(value: unknown, min = 0): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min
}

export function eventId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(value)
}

export function inviteFields(fields: Fields): InviteFields | undefined {
  const groupName = guestName(fields.groupName)
  const expiresAt = instant(fields.expiresAt)
  if (!groupName || expiresAt === undefined || !integer(fields.maxAttendees) || !integer(fields.maxAdditionalGuests)) return
  return { groupName, expiresAt, maxAttendees: fields.maxAttendees, maxAdditionalGuests: fields.maxAdditionalGuests }
}

export function registeredNames(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length > 50) return
  const names: string[] = []
  for (const valueItem of value) {
    const name = guestName(valueItem)
    if (!name) return
    names.push(name)
  }
  return names
}

export function search(value: unknown): string | undefined {
  if (value === null || value === '') return ''
  return guestName(value)
}

export const inviteState = (value: unknown): value is InviteState => INVITE_STATES.includes(value as InviteState)
export const status = (value: unknown): value is RsvpStatus => RSVP_STATUSES.includes(value as RsvpStatus)

export function pagination(query: URLSearchParams, filters: string[], maxOffset = 10000): Pagination | undefined {
  const allowed = ['limit', 'offset', ...filters]
  let valid = true
  query.forEach((_, key) => { if (!allowed.includes(key) || query.getAll(key).length !== 1) valid = false })
  if (!valid) return
  const limit = query.get('limit') ?? String(PAGE_LIMIT)
  const offset = query.get('offset') ?? '0'
  if (!/^\d{1,2}$/.test(limit) || Number(limit) < 1 || Number(limit) > 50
    || !/^\d{1,16}$/.test(offset) || !integer(Number(offset)) || Number(offset) > maxOffset) return
  return { limit: Number(limit), offset: Number(offset) }
}

export function exportFilters(fields: Fields): ExportFilters | undefined {
  if (!exactFields(fields, ['q', 'invitationId', 'status'])) return
  const q = search(fields.q)
  const { invitationId, status: selectedStatus } = fields
  if (q === undefined || (invitationId !== null && (typeof invitationId !== 'string' || !isOpaqueId(invitationId)))
    || (selectedStatus !== null && !status(selectedStatus))) return
  return { q, invitationId, status: selectedStatus }
}
