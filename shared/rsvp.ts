export const INVITATION_PAGE = '/convite'
export const INVITATION_API = '/api/invitations'
export const INVITATION_ACCESS_API = `${INVITATION_API}/access`
export const RSVP_CONTEXT_HEADER = 'X-RSVP-Context'
export const MAX_GUEST_NAME = 120
export const RSVP_STATUSES = ['PENDING', 'CONFIRMED', 'DECLINED'] as const

export type RsvpStatus = typeof RSVP_STATUSES[number]
export type GuestType = 'REGISTERED' | 'ADDITIONAL'

export interface Guest {
  id: string
  name: string | null
  type: GuestType
  status: RsvpStatus
  version: number
}

export interface InvitationView {
  groupName: string
  readOnly: boolean
  maxAttendees: number
  maxAdditionalGuests: number
  remainingAttendees: number
  remainingAdditionalGuests: number
  guests: Guest[]
}

export type GuestChange = { version: number } & (
  | { action: 'respond'; status: RsvpStatus }
  | { action: 'rename' | 'replace'; name: string }
  | { action: 'remove' }
)

export const isInvitationToken = (value: string) => /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(value)
export const isOpaqueId = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)

export function invitationEntryToken(pathname: string): string | undefined {
  if (!pathname.startsWith(`${INVITATION_PAGE}/`)) return
  const token = pathname.slice(INVITATION_PAGE.length + 1)
  if (isInvitationToken(token)) return token
}
