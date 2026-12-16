import type { AdminAuditEntry, AdminGuest, AdminInvitation, AdminParticipant, AdminParticipantsPage, AdminSummary, DispatchStatus, EventOption, InvitationDispatch, InviteChannel, InviteState, Page } from '../../shared/admin'
import type { GuestType, RsvpStatus } from '../../shared/rsvp'

type Value = string | number | null
interface Statement {
  bind(...values: Value[]): Statement
  first<T>(): Promise<T | null>
  all<T>(): Promise<{ results: T[] }>
}
export interface AdminDatabase {
  prepare(sql: string): Statement
  batch<T>(statements: Statement[]): Promise<{ results: T[] }[]>
}

export interface Pagination { limit: number; offset: number }
export type AuditCursor = Pick<AdminAuditEntry, 'occurredAt' | 'source' | 'id'>
export interface InviteFields {
  groupName: string; maxAttendees: number; maxAdditionalGuests: number; expiresAt: number
}
export interface ExportFilters { q: string; invitationId: string | null; status: RsvpStatus | null }
export interface ExportRow { groupName: string; guestId: string; name: string | null; type: GuestType; status: RsvpStatus }

type Action = 'INVITE_CREATE' | 'INVITE_UPDATE' | 'INVITE_ROTATE' | 'INVITE_REVOKE'
  | 'GUEST_ADD' | 'GUEST_UPDATE' | 'GUEST_REMOVE' | 'DEADLINE_UPDATE' | 'RSVP_EXPORT'
type Result = 'SUCCESS' | 'REJECTED' | 'FAILED'
interface AuditTarget { id?: string; invitationId?: string; eventId?: string }

const activeGuest = 'g.removed_at IS NULL AND g.admin_removed = 0'
const retainedEvent = '(e.purge_deadline_at IS NULL OR e.purge_deadline_at > ?1)'
const writableEvent = `${retainedEvent} AND (e.shutdown_at IS NULL OR e.shutdown_at > ?1)`
const inviteState = `CASE WHEN i.state = 'REVOKED' THEN 'REVOKED' WHEN i.expires_at <= ?1 THEN 'EXPIRED'
  WHEN EXISTS (SELECT 1 FROM guests p WHERE p.invitation_id = i.id AND p.removed_at IS NULL AND p.admin_removed = 0
    AND p.rsvp_status = 'PENDING') THEN 'ACTIVE' ELSE 'FINALIZED' END`
const counts = `count(CASE WHEN g.rsvp_status = 'CONFIRMED' THEN 1 END) AS confirmed,
  count(CASE WHEN g.rsvp_status = 'DECLINED' THEN 1 END) AS declined,
  count(CASE WHEN g.rsvp_status = 'PENDING' THEN 1 END) AS pending`
const dispatchStatus = `CASE WHEN EXISTS (SELECT 1 FROM invitation_dispatches d WHERE d.invitation_id = i.id
  AND d.generation = i.share_generation) THEN 'SENT' ELSE 'UNSENT' END`
const invitationColumns = `i.id, i.event_id AS eventId, e.time_zone AS timeZone, i.group_name AS groupName, i.admin_version AS version,
  ${dispatchStatus} AS dispatchStatus,
  ${inviteState} AS state, i.expires_at AS expiresAt, i.max_attendees AS maxAttendees,
  i.max_additional_guests AS maxAdditionalGuests, ${counts},
  count(CASE WHEN g.guest_type = 'ADDITIONAL' THEN 1 END) AS additional`
const inviteJoin = `FROM invitations i JOIN events e ON e.id = i.event_id
  LEFT JOIN guests g ON g.invitation_id = i.id AND ${activeGuest}`
const retainedInvite = `SELECT i.id FROM invitations i JOIN events e ON e.id = i.event_id WHERE ${retainedEvent}`
const writableInvite = `SELECT i.id FROM invitations i JOIN events e ON e.id = i.event_id WHERE ${writableEvent}`
const participantOrder = 'g.display_name COLLATE NOCASE, i.group_name COLLATE NOCASE, g.id'

// SQLite's built-in lower() only folds ASCII. Include Portuguese uppercase letters for RSVP search.
function lowerName(column: string) {
  return [...'ÀÁÂÃÉÊÍÓÔÕÚÜÇ'].reduce((sql, letter) => `replace(${sql}, '${letter}', '${letter.toLowerCase()}')`, `lower(${column})`)
}

function page<T>(rows: T[], limit: number): Page<T> {
  return { items: rows.slice(0, limit), hasMore: rows.length > limit }
}

export class AdminRepository {
  constructor(private readonly db: AdminDatabase, private readonly actor: string, private readonly now: number) {}

  private bind(sql: string, ...values: Value[]) { return this.db.prepare(sql).bind(...values) }

  private audit(action: Action, target: AuditTarget, result?: Result) {
    // For guarded mutations this statement follows the UPDATE within the same D1 transaction.
    const status = result ? '?7' : "CASE WHEN changes() > 0 THEN 'SUCCESS' ELSE 'REJECTED' END"
    return this.bind(`INSERT INTO admin_audit(actor_ref, action, target_id, invitation_id, event_id, occurred_at, result)
      SELECT ?1, ?2, ?3, i.id, coalesce(i.event_id, e.id), ?6, ${status}
      FROM (SELECT 1) LEFT JOIN invitations i ON i.id = ?4
      LEFT JOIN events e ON e.id = ?5 RETURNING result`,
    this.actor, action, target.id ?? null, target.invitationId ?? null, target.eventId ?? null, this.now,
    ...(result ? [result] : []))
  }

  private async write(action: Action, target: AuditTarget, statements: Statement[], result?: Result) {
    try {
      const results = await this.db.batch<{ result: Result }>([...statements, this.audit(action, target, result)])
      return results.at(-1)?.results[0]?.result === 'SUCCESS'
    } catch (error) {
      const knownConstraint = error instanceof Error && error.message.includes('rsvp_')
      if (isShortCodeCollision(error)) throw error
      // An aborted transaction leaves no success entry. Record only a minimized outcome.
      await this.audit(action, target, knownConstraint ? 'REJECTED' : 'FAILED').first().catch(() => undefined)
      throw error
    }
  }

  events(): Promise<{ results: EventOption[] }> {
    return this.bind(`SELECT id, time_zone AS timeZone, rsvp_deadline_at AS deadline, event_at AS eventAt, admin_version AS version
      FROM events e WHERE ${retainedEvent} ORDER BY rsvp_deadline_at DESC, id LIMIT 101`, this.now).all<EventOption>()
  }

  async mayCreate(eventId: string) {
    return Boolean(await this.bind(`SELECT e.id FROM events e WHERE e.id = ?2 AND ${writableEvent}`, this.now, eventId).first())
  }

  summary() {
    return this.bind(`WITH groups AS (
      SELECT i.max_additional_guests AS slots, ${counts},
        count(CASE WHEN g.guest_type = 'REGISTERED' THEN 1 END) AS nominal,
        count(CASE WHEN g.guest_type = 'ADDITIONAL' THEN 1 END) AS additional,
        count(CASE WHEN g.guest_type = 'REGISTERED' AND g.rsvp_status = 'PENDING' THEN 1 END) AS pendingNominal,
        count(CASE WHEN g.guest_type = 'REGISTERED' AND g.rsvp_status = 'CONFIRMED' THEN 1 END) AS confirmedNominal
      ${inviteJoin} WHERE ${retainedEvent} GROUP BY i.id
    ) SELECT count(*) AS invitations, coalesce(sum(confirmed), 0) AS confirmed,
      coalesce(sum(declined), 0) AS declined, coalesce(sum(pending), 0) AS pending,
      coalesce(sum(nominal), 0) AS nominal, coalesce(sum(slots), 0) AS additionalSlots,
      coalesce(sum(max(slots - additional, 0)), 0) AS availableAdditionalSlots,
      coalesce(sum(pendingNominal), 0) AS pendingNominal, coalesce(sum(confirmedNominal), 0) AS confirmedNominal,
      coalesce(sum(confirmed - confirmedNominal), 0) AS confirmedAdditional FROM groups`, this.now).first<AdminSummary>()
  }

  async invitations(q: string, state: InviteState | null, { limit, offset }: Pagination, dispatch: DispatchStatus | null = null, codeHash: string | null = null) {
    const { results } = await this.bind(`SELECT ${invitationColumns} ${inviteJoin}
      WHERE ${retainedEvent} AND (?2 = '' OR instr(${lowerName('i.group_name')}, ?2) > 0 OR i.short_code_hash = ?7)
        AND (?3 IS NULL OR (${inviteState}) = ?3)
        AND (?6 IS NULL OR (${dispatchStatus}) = ?6)
      GROUP BY i.id ORDER BY i.group_name COLLATE NOCASE, i.id LIMIT ?4 OFFSET ?5`,
    this.now, q.toLowerCase(), state, limit + 1, offset, dispatch, codeHash).all<AdminInvitation>()
    return page(results, limit)
  }

  invitation(id: string) {
    return this.bind(`SELECT ${invitationColumns} ${inviteJoin}
      WHERE ${retainedEvent} AND i.id = ?2 GROUP BY i.id`, this.now, id).first<AdminInvitation>()
  }

  sharing(id: string) {
    return this.bind(`SELECT i.share_credentials AS sealed, i.token_hash AS tokenHash, i.admin_version AS version,
      e.id AS eventId, e.rsvp_deadline_at AS deadline, e.event_at AS eventAt, e.time_zone AS timeZone,
      c.public_json AS content, c.event_fingerprint AS fingerprint
      FROM invitations i JOIN events e ON e.id = i.event_id
      LEFT JOIN site_content_selection s ON s.event_id = e.id AND s.id = 1
      LEFT JOIN site_content c ON c.event_id = s.event_id AND c.section = 'event'
        AND c.removed_at IS NULL AND c.approved_at IS NOT NULL AND c.public_revision IS NOT NULL
      WHERE i.id = ?2 AND i.state = 'ACTIVE' AND i.expires_at > ?1 AND ${writableEvent}`, this.now, id).first<{
      sealed: string | null; tokenHash: string; version: number; eventId: string; deadline: number; eventAt: number | null
      timeZone: string; content: string | null; fingerprint: string | null
    }>()
  }

  async dispatches(id: string, { limit, offset }: Pagination) {
    const { results } = await this.bind(`SELECT d.id, d.channel, d.actor_ref AS actor, d.occurred_at AS occurredAt
      FROM invitation_dispatches d WHERE d.invitation_id = ?2 AND d.invitation_id IN (${retainedInvite})
      ORDER BY d.occurred_at DESC, d.id DESC LIMIT ?3 OFFSET ?4`, this.now, id, limit + 1, offset).all<InvitationDispatch>()
    return page(results, limit)
  }

  async confirmDispatch(id: string, version: number, channel: InviteChannel, operation: string) {
    const [insert, duplicate] = await this.db.batch<{ id: string }>([
      this.bind(`INSERT INTO invitation_dispatches(id, invitation_id, generation, channel, actor_ref, occurred_at)
        SELECT ?3, i.id, i.share_generation, ?4, ?5, ?1 FROM invitations i
        WHERE i.id = ?2 AND i.state = 'ACTIVE' AND i.expires_at > ?1 AND i.admin_version = ?6
          AND i.share_credentials IS NOT NULL AND i.id IN (${writableInvite})
        ON CONFLICT(id) DO NOTHING RETURNING id`, this.now, id, operation, channel, this.actor, version),
      this.bind(`SELECT d.id FROM invitation_dispatches d JOIN invitations i ON i.id = d.invitation_id
        WHERE d.id = ? AND d.invitation_id = ? AND d.channel = ? AND d.actor_ref = ?
          AND d.generation = i.share_generation`, operation, id, channel, this.actor),
    ])
    return Boolean(insert.results.length || duplicate.results.length)
  }

  async guests(id: string, status: RsvpStatus | null, { limit, offset }: Pagination) {
    const { results } = await this.bind(`SELECT g.id, g.display_name AS name, g.guest_type AS type,
      g.rsvp_status AS status, g.version FROM guests g
      WHERE g.invitation_id = ?2 AND g.invitation_id IN (${retainedInvite}) AND ${activeGuest}
        AND (?3 IS NULL OR g.rsvp_status = ?3)
      ORDER BY g.guest_type DESC, g.display_name COLLATE NOCASE, g.id LIMIT ?4 OFFSET ?5`,
    this.now, id, status, limit + 1, offset).all<AdminGuest>()
    return page(results, limit)
  }

  async participants(q: string, status: RsvpStatus | null, { limit, offset }: Pagination): Promise<AdminParticipantsPage> {
    const scope = `FROM invitations i JOIN events e ON e.id = i.event_id
      JOIN guests g ON g.invitation_id = i.id AND ${activeGuest} WHERE ${retainedEvent}`
    const matches = `(?2 = '' OR instr(${lowerName("coalesce(g.display_name, 'Acompanhante sem nome')")}, ?2) > 0
      OR instr(${lowerName('i.group_name')}, ?2) > 0) AND (?3 IS NULL OR g.rsvp_status = ?3)`
    const query = q.toLowerCase()
    type Totals = Omit<AdminParticipantsPage, 'items'>
    const [total, rows] = await this.db.batch<Totals | AdminParticipant>([
      this.bind(`SELECT ${counts}, count(CASE WHEN ${matches} THEN 1 END) AS matching ${scope}`, this.now, query, status),
      this.bind(`SELECT g.id, g.invitation_id AS invitationId, i.group_name AS groupName, g.display_name AS name,
        g.guest_type AS type, g.rsvp_status AS status, g.version
        ${scope} AND ${matches} ORDER BY ${participantOrder} LIMIT ?4 OFFSET ?5`,
      this.now, query, status, limit, offset),
    ])
    return { ...total.results[0] as Totals, items: rows.results as AdminParticipant[] }
  }

  async create(id: string, eventId: string, fields: InviteFields, names: string[], hash: string, codeHash: string, sealed: string) {
    // The audit INSERT is unconditional only after the invitation and all nominal rows succeed.
    const statements = [this.bind(`INSERT INTO invitations(id, event_id, group_name, token_hash, state, expires_at,
      max_attendees, max_additional_guests, short_code_hash, share_credentials) VALUES (?2, (SELECT e.id FROM events e WHERE e.id = ?3 AND ${writableEvent}),
        ?4, ?5, 'ACTIVE', ?6, ?7, ?8, ?9, ?10)`, this.now, id, eventId, fields.groupName, hash, fields.expiresAt,
    fields.maxAttendees, fields.maxAdditionalGuests, codeHash, sealed), ...names.map(name => this.bind(`INSERT INTO guests(id, invitation_id,
      display_name, guest_type, rsvp_status, created_at, updated_at) VALUES (?, ?, ?, 'REGISTERED', 'PENDING', ?, ?)`,
    crypto.randomUUID(), id, name, this.now, this.now))]
    return this.write('INVITE_CREATE', { id, invitationId: id, eventId }, statements, 'SUCCESS')
  }

  update(id: string, version: number, fields: InviteFields) {
    return this.write('INVITE_UPDATE', { id, invitationId: id }, [this.bind(`UPDATE invitations SET group_name = ?4,
      expires_at = ?5, max_attendees = ?6, max_additional_guests = ?7, admin_version = admin_version + 1
      WHERE id = ?2 AND admin_version = ?3 AND id IN (${writableInvite})
        AND NOT (expires_at <= ?1 AND ?5 > ?1)`, this.now, id, version, fields.groupName,
    fields.expiresAt, fields.maxAttendees, fields.maxAdditionalGuests)])
  }

  rotate(id: string, version: number, hash: string, expiry: number | null, codeHash: string, sealed: string) {
    return this.write('INVITE_ROTATE', { id, invitationId: id }, [this.bind(`UPDATE invitations SET token_hash = ?4,
      expires_at = coalesce(?5, expires_at), short_code_hash = ?6, share_credentials = ?7,
      share_generation = share_generation + 1, admin_version = admin_version + 1
      WHERE id = ?2 AND admin_version = ?3 AND state = 'ACTIVE' AND coalesce(?5, expires_at) > ?1 AND short_code_hash IS NOT ?6
        AND id IN (${writableInvite})`, this.now, id, version, hash, expiry, codeHash, sealed)])
  }

  revoke(id: string, version: number) {
    return this.write('INVITE_REVOKE', { id, invitationId: id }, [this.bind(`UPDATE invitations SET state = 'REVOKED',
      admin_version = admin_version + 1 WHERE id = ?2 AND admin_version = ?3 AND state = 'ACTIVE'
        AND id IN (${writableInvite})`, this.now, id, version)])
  }

  deadline(eventId: string, version: number, instant: number) {
    return this.write('DEADLINE_UPDATE', { id: eventId, eventId }, [this.bind(`UPDATE events AS e
      SET rsvp_deadline_at = ?4, admin_version = admin_version + 1
      WHERE id = ?2 AND admin_version = ?3 AND ${writableEvent} AND (event_at IS NULL OR ?4 <= event_at)`,
    this.now, eventId, version, instant)])
  }

  addGuest(invitationId: string, name: string, type: GuestType) {
    const id = crypto.randomUUID()
    return this.write('GUEST_ADD', { id, invitationId }, [this.bind(`INSERT INTO guests(id, invitation_id, display_name,
      guest_type, rsvp_status, created_at, updated_at, last_action)
      SELECT ?3, id, ?4, ?5, 'PENDING', ?1, ?1, CASE WHEN ?5 = 'ADDITIONAL' THEN 'ADDITIONAL_ADDED' END
      FROM (${writableInvite}) WHERE id = ?2`, this.now, invitationId, id, name, type)])
  }

  updateGuest(invitationId: string, id: string, version: number, name: string | null, status: RsvpStatus, replace: boolean) {
    return this.write('GUEST_UPDATE', { id, invitationId }, [this.bind(`UPDATE guests AS g
      SET display_name = ?5, rsvp_status = ?6, updated_at = ?1, version = version + 1,
        last_action = CASE WHEN ?7 = 1 THEN 'ADDITIONAL_REPLACED' WHEN rsvp_status <> ?6 THEN 'RSVP_CHANGED'
          WHEN guest_type = 'ADDITIONAL' AND display_name IS NOT ?5 THEN 'ADDITIONAL_RENAMED' END
      WHERE invitation_id = ?2 AND g.id = ?3 AND version = ?4 AND ${activeGuest}
        AND (?7 = 0 OR guest_type = 'ADDITIONAL') AND (guest_type = 'ADDITIONAL' OR ?5 IS NOT NULL)
        AND invitation_id IN (${writableInvite})`,
    this.now, invitationId, id, version, name, status, replace ? 1 : 0)])
  }

  removeGuest(invitationId: string, id: string, version: number) {
    return this.write('GUEST_REMOVE', { id, invitationId }, [this.bind(`UPDATE guests AS g SET
      display_name = CASE WHEN guest_type = 'REGISTERED' THEN 'Participante removido' END,
      admin_removed = CASE WHEN guest_type = 'REGISTERED' THEN 1 ELSE 0 END,
      removed_at = CASE WHEN guest_type = 'ADDITIONAL' THEN ?1 END,
      last_action = CASE WHEN guest_type = 'ADDITIONAL' THEN 'ADDITIONAL_REMOVED' END,
      rsvp_status = 'PENDING', updated_at = ?1, version = version + 1
      WHERE invitation_id = ?2 AND g.id = ?3 AND version = ?4 AND ${activeGuest}
        AND invitation_id IN (${writableInvite})`, this.now, invitationId, id, version)])
  }

  async history(invitationId: string | null, { limit, offset }: Pagination, before: AuditCursor | null, source: AdminAuditEntry['source'] | null) {
    const { results } = await this.bind(`SELECT * FROM (
      SELECT a.id, 'ADMIN' AS source, a.actor_ref AS actor, a.action, a.invitation_id AS invitationId,
        a.target_id AS targetId, a.occurred_at AS occurredAt, a.result, NULL AS previousStatus, NULL AS newStatus
      FROM admin_audit a LEFT JOIN events e ON e.id = a.event_id
      WHERE ${retainedEvent} AND (?2 IS NULL OR a.invitation_id = ?2)
      UNION ALL
      SELECT h.id, 'RSVP', NULL, h.action, h.invitation_id, h.guest_id, h.occurred_at, 'SUCCESS', h.previous_status, h.new_status
      FROM rsvp_history h JOIN invitations i ON i.id = h.invitation_id JOIN events e ON e.id = i.event_id
      WHERE ${retainedEvent} AND (?2 IS NULL OR h.invitation_id = ?2)
    ) WHERE (?8 IS NULL OR source = ?8) AND (?5 IS NULL OR occurredAt < ?5
      OR (occurredAt = ?5 AND (source > ?6 OR (source = ?6 AND id < ?7))))
    ORDER BY occurredAt DESC, source, id DESC LIMIT ?3 OFFSET ?4`, this.now, invitationId, limit + 1, offset,
    before?.occurredAt ?? null, before?.source ?? null, before?.id ?? null, source).all<AdminAuditEntry>()
    const result = page(results, limit)
    const last = result.hasMore ? result.items.at(-1) : undefined
    return last ? { ...result, nextCursor: `${last.occurredAt}.${last.source}.${last.id}` } : result
  }

  async export(filters: ExportFilters, limit: number | null) {
    const target = filters.invitationId ? { id: filters.invitationId, invitationId: filters.invitationId } : {}
    try {
      const { results } = await this.bind(`SELECT i.group_name AS groupName, g.id AS guestId, g.display_name AS name,
        g.guest_type AS type, g.rsvp_status AS status FROM invitations i JOIN events e ON e.id = i.event_id
        JOIN guests g ON g.invitation_id = i.id AND ${activeGuest} WHERE ${retainedEvent}
          AND (?2 = '' OR instr(lower(i.group_name), lower(?2)) > 0)
          AND (?3 IS NULL OR i.id = ?3) AND (?4 IS NULL OR g.rsvp_status = ?4)
        ORDER BY ${limit === null ? participantOrder : 'i.group_name COLLATE NOCASE, g.id'} LIMIT ?5`,
      this.now, filters.q, filters.invitationId, filters.status, limit === null ? -1 : limit + 1).all<ExportRow>()
      const complete = limit === null || results.length <= limit
      await this.audit('RSVP_EXPORT', target, complete ? 'SUCCESS' : 'REJECTED').first()
      return complete ? results : null
    } catch (error) {
      await this.audit('RSVP_EXPORT', target, 'FAILED').first().catch(() => undefined)
      throw error
    }
  }
}

export const isShortCodeCollision = (error: unknown) => error instanceof Error
  && error.message.includes('UNIQUE constraint failed: invitations.short_code_hash')
