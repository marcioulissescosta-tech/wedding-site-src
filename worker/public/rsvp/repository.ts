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

const sessionRelation = `FROM invitation_sessions s JOIN invitations i ON i.id = s.invitation_id
  JOIN events e ON e.id = i.event_id`
const validSession = `s.expires_at > ?3 AND s.invitation_token_hash = i.token_hash AND ${availableInvitation}`

export const authorizedSession = `SELECT i.id, i.event_id, i.group_name, i.max_attendees, i.max_additional_guests, e.rsvp_deadline_at
  ${sessionRelation} WHERE s.context = ?1 AND s.session_hash = ?2 AND ${validSession}`

// A document request cannot identify a browser tab. This query authorizes only the generic shell.
export const authorizedPageSession = `SELECT 1 ${sessionRelation}
  JOIN json_each(?1) credential ON s.context = json_extract(credential.value, '$[0]')
    AND s.session_hash = json_extract(credential.value, '$[1]')
  WHERE ${validSession} LIMIT 1`

const writableInvitation = `SELECT id FROM authorized WHERE rsvp_deadline_at > ?3`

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

  async addGuest(session: Session, now: number, name: string, operationId: string = crypto.randomUUID(), occupied: number | null = null): Promise<boolean> {
    const row = await this.db.prepare(`
      WITH authorized AS (${authorizedSession})
      INSERT INTO guests(id, invitation_id, display_name, guest_type, rsvp_status, created_at, updated_at, last_action)
      SELECT ?4, a.id, ?5, 'ADDITIONAL', 'CONFIRMED',
        max(?3, coalesce((SELECT max(g.created_at) + 1 FROM guests g WHERE g.invitation_id = a.id
          AND g.guest_type = 'ADDITIONAL' AND g.removed_at IS NULL), ?3)), ?3, 'ADDITIONAL_ADDED'
      FROM authorized a WHERE a.rsvp_deadline_at > ?3 AND (?6 IS NULL OR ?6 = (SELECT count(*) FROM guests g
        WHERE g.invitation_id = a.id AND g.guest_type = 'ADDITIONAL' AND g.removed_at IS NULL))
      ON CONFLICT(id) DO NOTHING
      RETURNING id
    `).bind(session.context, session.hash, now, operationId, name, occupied).first<{ id: string }>()
    if (row) return true
    const replay = await this.db.prepare(`WITH authorized AS (${authorizedSession})
      SELECT g.id FROM guests g WHERE g.invitation_id IN (${writableInvitation}) AND g.id = ?4
        AND g.display_name = ?5 AND g.guest_type = 'ADDITIONAL' AND g.rsvp_status = 'CONFIRMED'
        AND g.removed_at IS NULL AND g.last_action = 'ADDITIONAL_ADDED'`)
      .bind(session.context, session.hash, now, operationId, name).first<{ id: string }>()
    return replay !== null
  }

  async changeGuest(session: Session, now: number, id: string, change: GuestChange): Promise<boolean> {
    if (change.action !== 'respond' && change.action !== 'remove') return false
    const respond = change.action === 'respond'
    const values = respond ? [change.status] : []
    const row = await this.db.prepare(`
      WITH authorized AS (${authorizedSession})
      UPDATE guests SET ${respond ? "rsvp_status = ?6, last_action = 'RSVP_CHANGED'"
        : "display_name = NULL, rsvp_status = 'PENDING', removed_at = ?3, last_action = 'ADDITIONAL_REMOVED'"}, updated_at = ?3, version = version + 1
      WHERE invitation_id IN (${writableInvitation}) AND id = ?4 AND version = ?5 AND removed_at IS NULL AND admin_removed = 0
        AND guest_type = '${respond ? 'REGISTERED' : 'ADDITIONAL'}'
      RETURNING id
    `).bind(session.context, session.hash, now, id, change.version, ...values).first<{ id: string }>()
    return row !== null
  }
}
