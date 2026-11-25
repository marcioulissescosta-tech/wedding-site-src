import type { Guest, GuestChange, GuestType, InvitationView, RsvpStatus } from '../../../shared/rsvp'

type Value = string | number | null
interface Statement {
  bind(...values: Value[]): Statement
  first<T>(): Promise<T | null>
  all<T>(): Promise<{ results: T[] }>
  run(): Promise<unknown>
}

export interface RsvpDatabase {
  prepare(sql: string): Statement
}

export interface Session {
  context: string
  hash: string
}

interface InvitationRow {
  group_name: string
  max_attendees: number
  max_additional_guests: number
  rsvp_deadline_at: number
  guest_id: string | null
  display_name: string | null
  guest_type: GuestType
  rsvp_status: RsvpStatus
  version: number
}

const availableInvitation = `i.state = 'ACTIVE' AND i.expires_at > ?3
  AND (e.shutdown_at IS NULL OR e.shutdown_at > ?3)
  AND (e.purge_deadline_at IS NULL OR e.purge_deadline_at > ?3)`

export const authorizedSession = `SELECT i.id, i.event_id, i.group_name, i.max_attendees, i.max_additional_guests, e.rsvp_deadline_at
  FROM invitation_sessions s JOIN invitations i ON i.id = s.invitation_id
  JOIN events e ON e.id = i.event_id
  WHERE s.context = ?1 AND s.session_hash = ?2 AND s.expires_at > ?3
    AND s.invitation_token_hash = i.token_hash AND ${availableInvitation}`

const writableInvitation = `SELECT id FROM authorized WHERE rsvp_deadline_at > ?3`

const assignments = {
  respond: "rsvp_status = ?6, last_action = 'RSVP_CHANGED'",
  rename: "display_name = ?6, last_action = 'ADDITIONAL_RENAMED'",
  replace: "display_name = ?6, rsvp_status = 'PENDING', last_action = 'ADDITIONAL_REPLACED'",
  remove: "display_name = ?6, rsvp_status = 'PENDING', removed_at = ?3, last_action = 'ADDITIONAL_REMOVED'",
} as const

export class RsvpRepository {
  constructor(private readonly db: RsvpDatabase) {}

  async openSession(invitationHash: string, session: Session, now: number, expiry: number, short = false): Promise<boolean> {
    const row = await this.db.prepare(`
      INSERT INTO invitation_sessions(context, session_hash, invitation_id, invitation_token_hash, expires_at)
      SELECT ?1, ?2, i.id, i.token_hash, min(?5, i.expires_at)
      FROM invitations i JOIN events e ON e.id = i.event_id
      WHERE i.${short ? 'short_code_hash' : 'token_hash'} = ?4 AND ${availableInvitation}
      RETURNING context
    `).bind(session.context, session.hash, now, invitationHash, expiry).first<{ context: string }>()
    return row !== null
  }

  async closeSession(session: Session): Promise<void> {
    await this.db.prepare('DELETE FROM invitation_sessions WHERE context = ? AND session_hash = ?')
      .bind(session.context, session.hash).run()
  }

  async clearExpiredSessions(now: number): Promise<void> {
    await this.db.prepare('DELETE FROM invitation_sessions WHERE expires_at <= ?').bind(now).run()
  }

  async view(session: Session, now: number): Promise<InvitationView | null> {
    const { results } = await this.db.prepare(`
      WITH authorized AS (${authorizedSession})
      SELECT a.group_name, a.max_attendees, a.max_additional_guests, a.rsvp_deadline_at,
        g.id AS guest_id, g.display_name, g.guest_type, g.rsvp_status, g.version
      FROM authorized a LEFT JOIN guests g ON g.invitation_id = a.id AND g.removed_at IS NULL AND g.admin_removed = 0
      ORDER BY g.guest_type DESC, g.created_at, g.id
    `).bind(session.context, session.hash, now).all<InvitationRow>()
    const invitation = results[0]
    if (!invitation) return null

    const guests: Guest[] = results.flatMap((guest) => guest.guest_id ? [{
      id: guest.guest_id, name: guest.display_name, type: guest.guest_type,
      status: guest.rsvp_status, version: guest.version,
    }] : [])
    return {
      groupName: invitation.group_name,
      readOnly: now >= invitation.rsvp_deadline_at,
      maxAttendees: invitation.max_attendees,
      maxAdditionalGuests: invitation.max_additional_guests,
      remainingAttendees: invitation.max_attendees - guests.filter(g => g.status === 'CONFIRMED').length,
      remainingAdditionalGuests: invitation.max_additional_guests - guests.filter(g => g.type === 'ADDITIONAL').length,
      guests,
    }
  }

  async addGuest(session: Session, now: number, name: string): Promise<boolean> {
    const row = await this.db.prepare(`
      WITH authorized AS (${authorizedSession})
      INSERT INTO guests(id, invitation_id, display_name, guest_type, rsvp_status, created_at, updated_at, last_action)
      SELECT ?4, id, ?5, 'ADDITIONAL', 'PENDING', ?3, ?3, 'ADDITIONAL_ADDED'
      FROM (${writableInvitation})
      RETURNING id
    `).bind(session.context, session.hash, now, crypto.randomUUID(), name).first<{ id: string }>()
    return row !== null
  }

  async changeGuest(session: Session, now: number, id: string, change: GuestChange): Promise<boolean> {
    const value = change.action === 'respond' ? change.status : change.action === 'remove' ? null : change.name
    const row = await this.db.prepare(`
      WITH authorized AS (${authorizedSession})
      UPDATE guests SET ${assignments[change.action]}, updated_at = ?3, version = version + 1
      WHERE invitation_id IN (${writableInvitation}) AND id = ?4 AND version = ?5 AND removed_at IS NULL AND admin_removed = 0
        AND (?7 = 'respond' OR guest_type = 'ADDITIONAL')
        AND (?7 <> 'respond' OR ?6 <> 'CONFIRMED' OR display_name IS NOT NULL)
      RETURNING id
    `).bind(session.context, session.hash, now, id, change.version, value, change.action).first<{ id: string }>()
    return row !== null
  }
}
