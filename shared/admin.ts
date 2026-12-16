import type { Guest, RsvpStatus } from './rsvp'

export const ADMIN_API = '/api/admin'
export const ACCESS_ASSERTION_HEADER = 'Cf-Access-Jwt-Assertion'
export const RSVP_TABLE_COLUMNS = ['Nome do convidado', 'Grupo do convite', 'Tipo de convidado', 'Estado'] as const
export const INVITE_STATES = ['ACTIVE', 'FINALIZED', 'EXPIRED', 'REVOKED'] as const
export type InviteState = typeof INVITE_STATES[number]
export const INVITE_CHANNELS = ['WHATSAPP', 'EMAIL', 'INSTAGRAM', 'FACEBOOK'] as const
export type InviteChannel = typeof INVITE_CHANNELS[number]
export type DispatchStatus = 'SENT' | 'UNSENT'

export interface EventOption {
  id: string
  timeZone: string
  deadline: number
  eventAt: number | null
  version: number
}

export interface AdminSummary {
  invitations: number
  confirmed: number
  declined: number
  pending: number
  nominal: number
  additionalSlots: number
  availableAdditionalSlots: number
  pendingNominal: number
  confirmedNominal: number
  confirmedAdditional: number
}

export interface AdminInvitation {
  id: string
  eventId: string
  timeZone: string
  groupName: string
  version: number
  state: InviteState
  expiresAt: number
  maxAttendees: number
  maxAdditionalGuests: number
  confirmed: number
  declined: number
  pending: number
  additional: number
  dispatchStatus: DispatchStatus
}

export type AdminGuest = Guest
export interface AdminParticipant extends AdminGuest {
  invitationId: string
  groupName: string
}
export interface AdminParticipantsPage {
  items: AdminParticipant[]
  matching: number
  confirmed: number
  declined: number
  pending: number
}

export interface AdminAuditEntry {
  id: number
  source: 'ADMIN' | 'RSVP'
  actor: string | null
  action: string
  invitationId: string | null
  targetId: string | null
  occurredAt: number
  result: 'SUCCESS' | 'REJECTED' | 'FAILED'
  previousStatus: RsvpStatus | null
  newStatus: RsvpStatus | null
}

export interface Page<T> { items: T[]; hasMore: boolean }
export interface AdminAuditPage extends Page<AdminAuditEntry> { nextCursor?: string }
export interface IssuedInvitation { id: string; link: string; code: string }
export interface InvitationDispatch {
  id: string
  channel: InviteChannel
  actor: string
  occurredAt: number
}
export interface InvitationShare {
  invitation: AdminInvitation
  credentials: IssuedInvitation | null
  deadline: number
  details: import('./siteContent').EventDetails | null
}
