import type { AdminCatalog, AdminCatalogGift, AdminGift, GiftAuditRow, GiftContributionRow } from '../../shared/gifts'
import { activeEvent, giftFields, giftIdentity, retainedEvent, type GiftDatabase, type GiftStatement, type Value } from './storage'

export type GiftFields = { title: string; description: string; suggestedCents: number; sortOrder: number }
type AuditAction = 'GIFT_CREATE' | 'GIFT_UPDATE' | 'GIFT_PUBLISH' | 'GIFT_UNPUBLISH' | 'GIFT_ARCHIVE'
  | 'IMAGE_ATTACH' | 'IMAGE_REMOVE' | 'IMAGE_PURGE'
type AuditResult = 'SUCCESS' | 'REJECTED' | 'FAILED'
export type AssetRef = { id: string; eventId: string; key: string }
const catalogFields = `${giftFields}, g.event_id AS eventId, g.version, g.sort_order AS sortOrder, g.published, g.deleted_at AS deletedAt,
  (SELECT count(*) FROM gift_contributions WHERE gift_id = g.id) AS declarationCount`
const eventWritable = `event_id IN (SELECT e.id FROM events e WHERE ${activeEvent})`
const pendingPix = `EXISTS (SELECT 1 FROM gift_item_pix p WHERE p.gift_id = g.id AND p.state = 'PROPOSED'
  AND p.expires_at > ?1 AND p.version = (SELECT max(version) FROM gift_item_pix WHERE gift_id = g.id))`
const messageCount = '(SELECT count(*) FROM gift_messages m JOIN gift_contributions c ON c.id = m.gift_contribution_id WHERE c.gift_id = g.id)'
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

  private async write(statement: GiftStatement | GiftStatement[], action: AuditAction, eventId: string, id: string) {
    try {
      const statements = Array.isArray(statement) ? statement : [statement]
      const result = await this.db.batch<{ result: AuditResult }>([...statements, this.audit(action, eventId, id)])
      return result.at(-1)?.results[0]?.result === 'SUCCESS'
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

  async catalogView(search: string | null, published: number | null, limit: number, offset: number): Promise<AdminCatalog> {
    const scope = `${giftIdentity} WHERE ${retainedEvent} AND g.deleted_at IS NULL`
    const searchScope = '(?3 IS NULL OR instr(lower(g.title), lower(?3)) > 0 OR instr(lower(g.description), lower(?3)) > 0)'
    const filtered = `${scope} AND (?2 IS NULL OR g.published = ?2) AND ${searchScope}`
    const [rows, count, metrics] = await this.db.batch([
      this.bind(`WITH positions AS (
        SELECT g.id, row_number() OVER (ORDER BY g.sort_order, g.id) AS position ${scope}
      )
      SELECT ${catalogFields}, (SELECT position FROM positions WHERE id = g.id) AS position, ${messageCount} AS messageCount, CASE
        WHEN ${pendingPix} THEN 'PROPOSED'
        WHEN EXISTS (SELECT 1 FROM gift_item_pix p WHERE p.gift_id = g.id AND p.state = 'PUBLISHED') THEN 'PUBLISHED'
        ELSE (SELECT CASE WHEN state IN ('REVOKED', 'SUSPENDED') THEN state END FROM gift_item_pix
          WHERE gift_id = g.id ORDER BY version DESC LIMIT 1) END AS pixState
        ${filtered} ORDER BY g.sort_order, g.id LIMIT ?4 OFFSET ?5`, this.now, published, search, limit + 1, offset),
      this.bind(`SELECT count(*) AS allCount, coalesce(sum(g.published), 0) AS published,
        count(*) - coalesce(sum(g.published), 0) AS draft,
        coalesce(sum(?2 IS NULL OR g.published = ?2), 0) AS total ${scope} AND ${searchScope}`, this.now, published, search),
      this.catalogMetricsQuery(),
    ])
    const { total, allCount, ...counts } = count.results[0] as { total: number; allCount: number; published: number; draft: number }
    return { ...page(rows.results as AdminCatalogGift[], limit), total, counts: { all: allCount, ...counts },
      metrics: metrics.results[0] as AdminCatalog['metrics'] }
  }

  private catalogMetricsQuery() {
    return this.bind(`SELECT count(*) AS active, coalesce(sum(g.published), 0) AS published,
      coalesce(sum(${pendingPix}), 0) AS review, coalesce(sum(${messageCount}), 0) AS messages
      ${giftIdentity} WHERE ${retainedEvent} AND g.deleted_at IS NULL`, this.now)
  }

  catalogMetrics() { return this.catalogMetricsQuery().first<AdminCatalog['metrics']>() }

  async positions(eventId: string) {
    const { results } = await this.bind(`SELECT g.id, g.title, g.version ${giftIdentity}
      WHERE ${retainedEvent} AND g.event_id = ?2 AND g.deleted_at IS NULL ORDER BY g.sort_order, g.id`,
    this.now, eventId).all<{ id: string; title: string; version: number }>()
    return results
  }

  reposition(gift: AdminGift, version: number, reference: string, referenceVersion: number, direction: -1 | 1) {
    return this.write(this.bind(`WITH ranked AS MATERIALIZED (
      SELECT g.id, g.version, row_number() OVER (ORDER BY g.sort_order, g.id) AS rank
      ${giftIdentity} WHERE g.event_id = ?3 AND g.deleted_at IS NULL AND ${activeEvent}
    ), positioned AS MATERIALIZED (
      SELECT id, row_number() OVER (ORDER BY CASE WHEN id = ?2
        THEN (SELECT rank * 2 FROM ranked WHERE id = ?4) + ?7 ELSE rank * 2 END) AS next FROM ranked
    )
    UPDATE gifts SET sort_order = (SELECT next FROM positioned WHERE id = gifts.id), version = version + 1, updated_at = ?1
    WHERE event_id = ?3 AND deleted_at IS NULL AND EXISTS (SELECT 1 FROM ranked WHERE id = ?2 AND version = ?5)
      AND EXISTS (SELECT 1 FROM ranked WHERE id = ?4 AND version = ?6)
      AND (id = ?2 OR sort_order <> (SELECT next FROM positioned WHERE id = gifts.id))`,
    this.now, gift.id, gift.eventId, reference, version, referenceVersion, direction), 'GIFT_UPDATE', gift.eventId, gift.id)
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

  editImageAlt(gift: AdminGift, version: number, alt: string) {
    return this.write([
      this.bind(`UPDATE gift_media SET alt = ?4 WHERE state = 'ACTIVE' AND id = (
        SELECT media_id FROM gifts WHERE id = ?2 AND version = ?3 AND deleted_at IS NULL AND ${eventWritable}
      )`, this.now, gift.id, version, alt),
      this.bind(`UPDATE gifts SET version = version + 1, updated_at = ?1 WHERE id = ?2 AND changes() = 1`, this.now, gift.id),
    ], 'GIFT_UPDATE', gift.eventId, gift.id)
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
      a.occurred_at AS occurredAt, a.result FROM (
      SELECT id, event_id, action, target_id, actor_ref, occurred_at, result FROM gift_audit
      UNION ALL
      SELECT -id, event_id, action, target_id, actor_ref, occurred_at, result FROM gift_item_pix_audit
      ) a JOIN events e ON e.id = a.event_id WHERE ${retainedEvent}
      ORDER BY a.occurred_at DESC, abs(a.id) DESC, a.id DESC LIMIT ?2 OFFSET ?3`, this.now, limit + 1, offset).all<GiftAuditRow>()
    return page(results, limit)
  }

}
