import type { ContentDraft, ContentSection, ContentSelection } from '../../shared/siteContent'
import { activeEvent, retainedEvent, type GiftDatabase, type GiftStatement, type Value } from '../gifts/storage'

type Action = 'SAVE' | 'PUBLISH' | 'UNPUBLISH' | 'REMOVE' | 'SELECT'
type Scope = { event: string; section: ContentSection | null; revision: number }

export class ContentRepository {
  constructor(private readonly db: GiftDatabase, private readonly actor: string, private readonly now: number) {}
  private bind(query: string, ...params: Value[]) { return this.db.prepare(query).bind(...params) }

  private audit(action: Action, scope: Scope, forced?: 'FAILED' | 'REJECTED') {
    const result = forced ? `'${forced}'` : "CASE WHEN changes() > 0 THEN 'SUCCESS' ELSE 'REJECTED' END"
    return this.bind(`INSERT INTO site_content_audit(event_id, section, action, actor_ref, requested_version, occurred_at, result)
      SELECT e.id, ?3, ?4, ?5, ?6, ?1, ${result} FROM events e WHERE e.id = ?2 AND ${retainedEvent} RETURNING result`,
    this.now, scope.event, scope.section, action, this.actor, scope.revision)
  }

  async reject(action: Action, scope: Scope) { await this.audit(action, scope, 'REJECTED').first() }

  private async write(action: Action, scope: Scope, mutation: GiftStatement, related?: GiftStatement) {
    try {
      const results = await this.db.batch<{ result: string }>([mutation, ...(related ? [related] : []), this.audit(action, scope)])
      return results.at(-1)?.results[0]?.result === 'SUCCESS'
    } catch (error) {
      await this.audit(action, scope, 'FAILED').first().catch(() => undefined)
      throw error
    }
  }

  async selection(): Promise<ContentSelection> {
    return await this.db.prepare('SELECT event_id AS eventId, version AS revision FROM site_content_selection WHERE id = 1')
      .first<ContentSelection>() ?? { eventId: null, revision: 0 }
  }

  select(event: string, revision: number) {
    return this.write('SELECT', { event, section: null, revision }, this.bind(`INSERT INTO site_content_selection(id,event_id,version,updated_at)
      SELECT 1, e.id, ?3 + 1, ?1 FROM events e LEFT JOIN site_content_selection s ON s.id = 1
      WHERE e.id = ?2 AND ${activeEvent} AND coalesce(s.version, 0) = ?3
      ON CONFLICT(id) DO UPDATE SET event_id = excluded.event_id, version = excluded.version, updated_at = excluded.updated_at`,
    this.now, event, revision))
  }

  state(event: string, section: ContentSection) {
    return this.bind(`SELECT coalesce(c.version,0) AS revision, c.draft_json AS draft, c.public_revision AS publishedRevision,
      c.approved_at AS publishedAt, e.event_at AS eventAt, e.time_zone AS timeZone
      FROM events e LEFT JOIN site_content c ON c.event_id = e.id AND c.section = ?3 WHERE e.id = ?2 AND ${retainedEvent}`,
    this.now, event, section).first<{
      revision: number; draft: string | null; publishedRevision: number | null; publishedAt: number | null
      eventAt: number | null; timeZone: string
    }>()
  }

  save(event: string, section: ContentSection, revision: number, draft: ContentDraft) {
    return this.write('SAVE', { event, section, revision }, this.bind(`INSERT INTO site_content
      (event_id,section,draft_json,created_at,updated_at,version)
      SELECT e.id, ?3, ?5, ?1, ?1, ?4 + 1 FROM events e LEFT JOIN site_content c ON c.event_id = e.id AND c.section = ?3
      WHERE e.id = ?2 AND ${activeEvent} AND coalesce(c.version,0) = ?4
      AND (?3 <> 'home' OR json_type(?5,'$.hero') IS NULL OR EXISTS (
        SELECT 1 FROM site_home_media m WHERE m.id=json_extract(?5,'$.hero.id') AND m.event_id=e.id AND m.state='READY'))
      AND (?3 <> 'story' OR NOT EXISTS (SELECT 1 FROM json_each(?5,'$.blocks') b
        WHERE json_type(b.value,'$.image') IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM site_story_media m WHERE m.id=json_extract(b.value,'$.image.id') AND m.event_id=e.id AND m.state='READY')))
      ON CONFLICT(event_id,section) DO UPDATE SET draft_json = excluded.draft_json, removed_at = NULL,
        updated_at = excluded.updated_at, version = excluded.version`, this.now, event, section, revision, JSON.stringify(draft)))
  }

  publish(event: string, section: ContentSection, revision: number,
    facts?: { fingerprint: string; eventAt: number; timeZone: string; updateSchedule?: boolean }, editorialSnapshot?: ContentDraft) {
    // The event update runs only after a successful, version-checked publication in the same transaction.
    const updateSchedule = facts?.updateSchedule === true
    const updateEvent = updateSchedule ? this.bind(`UPDATE events
      SET event_at = ?2, time_zone = ?3,
        admin_version = admin_version + CASE WHEN event_at IS NOT ?2 OR time_zone <> ?3 THEN 1 ELSE 0 END
      WHERE id = ?1 AND changes() = 1`, event, facts.eventAt, facts.timeZone) : undefined
    return this.write('PUBLISH', { event, section, revision }, this.bind(`UPDATE site_content
      SET public_json = coalesce(?9, draft_json), approved_by = ?5, approved_at = ?1, public_revision = version,
        event_fingerprint = ?6, updated_at = ?1, version = version + 1
      WHERE event_id = ?2 AND section = ?3 AND version = ?4 AND draft_json IS NOT NULL AND removed_at IS NULL
        AND (?3 <> 'home' OR json_type(draft_json,'$.hero') IS NULL OR EXISTS (
          SELECT 1 FROM site_home_media m WHERE m.id=json_extract(draft_json,'$.hero.id') AND m.event_id=?2 AND m.state='READY'
            AND json_type(draft_json,'$.hero.approvedForPublicUse')='true' AND length(trim(json_extract(draft_json,'$.hero.alt')))>0))
        AND (?3 <> 'story' OR NOT EXISTS (SELECT 1 FROM json_each(draft_json,'$.blocks') b
          WHERE json_type(b.value,'$.image') IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM site_story_media m WHERE m.id=json_extract(b.value,'$.image.id') AND m.event_id=?2 AND m.state='READY'
              AND length(trim(json_extract(b.value,'$.image.alt')))>0)))
        AND EXISTS (SELECT 1 FROM events e WHERE e.id = ?2 AND ${activeEvent}
          AND (?6 IS NULL OR (?10 = 0 AND e.event_at = ?7 AND e.time_zone = ?8)
            OR (?10 = 1 AND e.rsvp_deadline_at <= ?7 AND (e.shutdown_at IS NULL OR e.shutdown_at >= ?7)
              AND (e.purge_deadline_at IS NULL OR e.purge_deadline_at >= ?7))))`,
    this.now, event, section, revision, this.actor, facts?.fingerprint ?? null, facts?.eventAt ?? null, facts?.timeZone ?? null,
    editorialSnapshot ? JSON.stringify(editorialSnapshot) : null, Number(updateSchedule)), updateEvent)
  }

  withdraw(event: string, section: ContentSection, revision: number, remove: boolean) {
    return this.write(remove ? 'REMOVE' : 'UNPUBLISH', { event, section, revision }, this.bind(`UPDATE site_content
      SET draft_json = CASE WHEN ?5 THEN NULL ELSE draft_json END, removed_at = CASE WHEN ?5 THEN ?1 ELSE NULL END,
        public_json = NULL, approved_by = NULL, approved_at = NULL, public_revision = NULL, event_fingerprint = NULL,
        updated_at = ?1, version = version + 1
      WHERE event_id = ?2 AND section = ?3 AND version = ?4 AND removed_at IS NULL AND (?5 OR public_json IS NOT NULL)
        AND EXISTS (SELECT 1 FROM events e WHERE e.id = ?2 AND ${retainedEvent})`, this.now, event, section, revision, Number(remove)))
  }

  async history(event: string, limit: number, offset: number) {
    const { results } = await this.bind(`SELECT a.id, a.section, a.action, a.actor_ref AS actor, a.occurred_at AS occurredAt,
      a.requested_version AS revision, a.result FROM site_content_audit a JOIN events e ON e.id = a.event_id
      WHERE e.id = ?2 AND ${retainedEvent} ORDER BY a.id DESC LIMIT ?3 OFFSET ?4`, this.now, event, limit + 1, offset).all()
    return { items: results.slice(0, limit), hasMore: results.length > limit }
  }
}
