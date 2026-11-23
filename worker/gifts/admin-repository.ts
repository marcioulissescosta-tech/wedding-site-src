import type { AdminGift, GiftAuditRow, GiftContributionRow, PixAdmin } from '../../shared/gifts'
import { activeEvent, giftFields, giftIdentity, retainedEvent, type GiftDatabase, type GiftStatement, type Value } from './storage'

export type GiftFields = { title: string; description: string; suggestedCents: number; sortOrder: number }
type AuditAction = 'GIFT_CREATE' | 'GIFT_UPDATE' | 'GIFT_PUBLISH' | 'GIFT_UNPUBLISH' | 'GIFT_ARCHIVE'
  | 'IMAGE_ATTACH' | 'IMAGE_REMOVE' | 'IMAGE_PURGE' | 'PIX_PROPOSE' | 'PIX_APPROVE'
type AuditResult = 'SUCCESS' | 'REJECTED' | 'FAILED'
export type AssetRef = { id: string; eventId: string; key: string }
export type PixFields = { receiver: string; city: string; published: boolean }
const catalogFields = `${giftFields}, g.event_id AS eventId, g.version, g.sort_order AS sortOrder, g.published, g.deleted_at AS deletedAt`
const eventWritable = `event_id IN (SELECT e.id FROM events e WHERE ${activeEvent})`
const page = <T>(rows: T[], limit: number) => ({ items: rows.slice(0, limit), hasMore: rows.length > limit })

export class GiftAdminRepository {
  constructor(private readonly db: GiftDatabase, private readonly actor: string, private readonly now: number) {}

  private bind(sql: string, ...values: Value[]) { return this.db.prepare(sql).bind(...values) }

  private audit(action: AuditAction, eventId: string, id: string, result?: AuditResult) {
    return this.bind(`INSERT INTO gift_audit(event_id, actor_ref, action, target_id, occurred_at, result)
      SELECT ?1, ?2, ?3, ?4, ?5, ${result ? '?6' : "CASE WHEN changes() > 0 THEN 'SUCCESS' ELSE 'REJECTED' END"}
      WHERE EXISTS (SELECT 1 FROM events WHERE id = ?1) RETURNING result`,
    eventId, this.actor, action, id, this.now, ...(result ? [result] : []))
  }

  private async write(statement: GiftStatement, action: AuditAction, eventId: string, id: string) {
    try {
      const result = await this.db.batch<{ result: AuditResult }>([statement, this.audit(action, eventId, id)])
      return result[1].results[0]?.result === 'SUCCESS'
    } catch (error) {
      await this.audit(action, eventId, id, 'FAILED').first().catch(() => undefined)
      throw error
    }
  }

  async catalog(eventId: string | null, limit: number, offset: number) {
    const { results } = await this.bind(`SELECT ${catalogFields} ${giftIdentity}
      WHERE ${retainedEvent} AND (?2 IS NULL OR g.event_id = ?2) ORDER BY g.deleted_at IS NOT NULL, g.sort_order, g.id
      LIMIT ?3 OFFSET ?4`, this.now, eventId, limit + 1, offset).all<AdminGift>()
    return page(results, limit)
  }

  gift(id: string) {
    return this.bind(`SELECT ${catalogFields} ${giftIdentity} WHERE ${retainedEvent} AND g.id = ?2`, this.now, id).first<AdminGift>()
  }

  create(id: string, eventId: string, fields: GiftFields) {
    return this.write(this.bind(`INSERT INTO gifts(id, event_id, title, description, suggested_cents, sort_order, created_at, updated_at)
      SELECT ?2, e.id, ?4, ?5, ?6, ?7, ?1, ?1 FROM events e WHERE e.id = ?3 AND ${activeEvent}`, this.now, id, eventId,
    fields.title, fields.description, fields.suggestedCents, fields.sortOrder), 'GIFT_CREATE', eventId, id)
  }

  edit(gift: AdminGift, version: number, fields: GiftFields) {
    return this.write(this.bind(`UPDATE gifts SET title = ?4, description = ?5, suggested_cents = ?6, sort_order = ?7,
      version = version + 1, updated_at = ?1 WHERE id = ?2 AND version = ?3 AND deleted_at IS NULL AND ${eventWritable}`,
    this.now, gift.id, version, fields.title, fields.description, fields.suggestedCents, fields.sortOrder), 'GIFT_UPDATE', gift.eventId, gift.id)
  }

  publish(gift: AdminGift, version: number, published: boolean) {
    return this.write(this.bind(`UPDATE gifts SET published = ?4, version = version + 1, updated_at = ?1
      WHERE id = ?2 AND version = ?3 AND deleted_at IS NULL AND ${eventWritable}`, this.now, gift.id, version, Number(published)),
    published ? 'GIFT_PUBLISH' : 'GIFT_UNPUBLISH', gift.eventId, gift.id)
  }

  archive(gift: AdminGift, version: number) {
    return this.write(this.bind(`UPDATE gifts SET published = 0, media_id = NULL, deleted_at = ?1, updated_at = ?1, version = version + 1
      WHERE id = ?2 AND version = ?3 AND deleted_at IS NULL AND ${eventWritable}`, this.now, gift.id, version), 'GIFT_ARCHIVE', gift.eventId, gift.id)
  }

  image(gift: AdminGift) {
    return this.bind(`SELECT id, event_id AS eventId, object_key AS key FROM gift_media WHERE id = ? AND state = 'ACTIVE'`, gift.mediaId).first<AssetRef>()
  }

  async stage(gift: AdminGift, image: { data: ArrayBuffer; width: number; height: number }, alt: string) {
    const id = crypto.randomUUID()
    const asset = { id, eventId: gift.eventId, key: `gifts/${id}.png` }
    const row = await this.bind(`INSERT INTO gift_media(id, event_id, object_key, alt, bytes, width, height, state, created_at)
      SELECT ?2, e.id, ?4, ?5, ?6, ?7, ?8, 'STAGED', ?1 FROM events e WHERE e.id = ?3 AND ${activeEvent} RETURNING id`,
    this.now, id, gift.eventId, asset.key, alt, image.data.byteLength, image.width, image.height).first()
    return row ? asset : null
  }

  attach(gift: AdminGift, version: number, asset: AssetRef) {
    return this.write(this.bind(`UPDATE gifts SET media_id = ?4, published = 0, version = version + 1, updated_at = ?1
      WHERE id = ?2 AND version = ?3 AND deleted_at IS NULL AND ${eventWritable}
        AND EXISTS (SELECT 1 FROM gift_media WHERE id = ?4 AND state = 'STAGED')`, this.now, gift.id, version, asset.id), 'IMAGE_ATTACH', gift.eventId, gift.id)
  }

  removeImage(gift: AdminGift, version: number) {
    return this.write(this.bind(`UPDATE gifts SET media_id = NULL, version = version + 1, updated_at = ?1
      WHERE id = ?2 AND version = ?3 AND deleted_at IS NULL AND media_id IS NOT NULL AND ${eventWritable}`,
    this.now, gift.id, version), 'IMAGE_REMOVE', gift.eventId, gift.id)
  }

  async abandon(asset: AssetRef) {
    await this.bind(`UPDATE gift_media SET state = 'RETIRED' WHERE id = ? AND state IN ('STAGED', 'PURGED')`, asset.id).run()
  }

  async imageFailure(gift: AdminGift) { await this.audit('IMAGE_ATTACH', gift.eventId, gift.id, 'FAILED').first() }

  async cleanupCandidates() {
    const { results } = await this.bind(`SELECT id FROM gift_media WHERE state IN ('RETIRED', 'PURGING')
      OR (state = 'STAGED' AND created_at <= ?) ORDER BY created_at LIMIT 20`, this.now - 3_600_000).all<{ id: string }>()
    return results.map(row => row.id)
  }

  claimCleanup(id: string) {
    return this.bind(`UPDATE gift_media SET state = 'PURGING' WHERE id = ?1
      AND (state IN ('RETIRED', 'PURGING') OR (state = 'STAGED' AND created_at <= ?2))
      AND NOT EXISTS (SELECT 1 FROM gifts WHERE media_id = ?1) RETURNING id, event_id AS eventId, object_key AS key`,
    id, this.now - 3_600_000).first<AssetRef>()
  }

  finishCleanup(asset: AssetRef) {
    return this.write(this.bind(`UPDATE gift_media SET state = 'PURGED', deleted_at = ? WHERE id = ? AND state = 'PURGING'`,
      this.now, asset.id), 'IMAGE_PURGE', asset.eventId, asset.id)
  }

  async contributions(giftId: string | null, mode: string | null, limit: number, offset: number) {
    const { results } = await this.bind(`SELECT c.id, c.gift_id AS giftId, g.title, c.sender_name AS senderName,
      CASE WHEN c.invitation_id IS NULL THEN 'FREE' ELSE 'INVITED' END AS mode, c.declared_at AS declaredAt,
      c.declaration_status AS status FROM gift_contributions c JOIN gifts g ON g.id = c.gift_id JOIN events e ON e.id = g.event_id
      WHERE ${retainedEvent} AND (?2 IS NULL OR c.gift_id = ?2)
        AND (?3 IS NULL OR (c.invitation_id IS NULL) = (?3 = 'FREE'))
      ORDER BY c.declared_at DESC, c.id LIMIT ?4 OFFSET ?5`, this.now, giftId, mode, limit + 1, offset).all<GiftContributionRow>()
    return page(results, limit)
  }

  async history(limit: number, offset: number) {
    const { results } = await this.bind(`SELECT a.id, a.action, a.target_id AS targetId, a.actor_ref AS actor,
      a.occurred_at AS occurredAt, a.result FROM gift_audit a JOIN events e ON e.id = a.event_id WHERE ${retainedEvent}
      ORDER BY a.occurred_at DESC, a.id DESC LIMIT ?2 OFFSET ?3`, this.now, limit + 1, offset).all<GiftAuditRow>()
    return page(results, limit)
  }

  async pix(eventId: string, account: string): Promise<PixAdmin | null> {
    const row = await this.bind(`SELECT coalesce(x.version, 0) AS version, x.receiver, x.city, x.published, x.test_only AS testOnly,
      p.id, p.receiver AS proposedReceiver, p.city AS proposedCity, p.published AS proposedPublished, p.created_at AS createdAt,
      p.proposer = ?4 AS own FROM events e LEFT JOIN gift_pix x ON x.event_id = e.id
      LEFT JOIN gift_pix_proposals p ON p.event_id = e.id AND p.base_version = coalesce(x.version, 0) AND p.created_at > ?3
      WHERE e.id = ?2 AND ${retainedEvent}`, this.now, eventId, this.now - 900_000, account).first<{
        version: number; receiver: string; city: string; published: number; testOnly: number; id: string | null;
        proposedReceiver: string; proposedCity: string; proposedPublished: number; createdAt: number; own: number
      }>()
    if (!row) return null
    return { version: row.version, current: row.version ? { receiver: row.receiver, city: row.city, published: row.published, testOnly: row.testOnly } : null,
      proposal: row.id ? { id: row.id, receiver: row.proposedReceiver, city: row.proposedCity,
        published: row.proposedPublished, createdAt: row.createdAt, own: Boolean(row.own) } : null }
  }

  propose(eventId: string, id: string, version: number, account: string, hash: string, fields: PixFields) {
    return this.write(this.bind(`INSERT INTO gift_pix_proposals(event_id, id, base_version, key_hash, receiver, city, published, proposer, created_at)
      SELECT e.id, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?1 FROM events e LEFT JOIN gift_pix x ON x.event_id = e.id
      WHERE e.id = ?2 AND ${activeEvent} AND coalesce(x.version, 0) = ?4
      ON CONFLICT(event_id) DO UPDATE SET id = excluded.id, base_version = excluded.base_version, key_hash = excluded.key_hash,
        receiver = excluded.receiver, city = excluded.city, published = excluded.published, proposer = excluded.proposer, created_at = excluded.created_at`,
    this.now, eventId, id, version, hash, fields.receiver, fields.city, Number(fields.published), account), 'PIX_PROPOSE', eventId, id)
  }

  approve(eventId: string, id: string, account: string, key: string, hash: string, local: boolean) {
    return this.write(this.bind(`INSERT INTO gift_pix(event_id, key_uuid, receiver, city, published, test_only, version, updated_at)
      SELECT e.id, ?4, p.receiver, p.city, p.published, ?7, p.base_version + 1, ?1 FROM events e
      JOIN gift_pix_proposals p ON p.event_id = e.id LEFT JOIN gift_pix x ON x.event_id = e.id
      WHERE e.id = ?2 AND p.id = ?3 AND p.key_hash = ?5 AND p.proposer <> ?6 AND ${activeEvent}
        AND p.base_version = coalesce(x.version, 0) AND p.created_at > ?8
      ON CONFLICT(event_id) DO UPDATE SET key_uuid = excluded.key_uuid, receiver = excluded.receiver, city = excluded.city,
        published = excluded.published, test_only = excluded.test_only, version = excluded.version, updated_at = excluded.updated_at`,
    this.now, eventId, id, key, hash, account, Number(local), this.now - 900_000), 'PIX_APPROVE', eventId, id)
  }
}
