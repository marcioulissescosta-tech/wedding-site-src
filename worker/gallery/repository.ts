import { GALLERY_DEFAULT_LAYOUT, galleryVisibilities, type AlbumAdmin, type AlbumAdminRow, type GalleryAdminPreview, type GalleryLayout, type GalleryPhoto, type GalleryPosition, type PhotoAdmin } from '../../shared/gallery'
import { guestPhotoStatuses, type GalleryAdminSummary } from '../../shared/guestPhotos'
import { activeEvent, retainedEvent, type GiftDatabase, type GiftStatement, type Value } from '../gifts/storage'
import { relation, visible } from './eligibility'

type RecordType = 'album' | 'item'
const tables = { album: 'gallery_albums', item: 'gallery_items' } as const
function visibility<T extends { visibility: number; published: number }>(item: T) {
  const { visibility: rank, published, ...fields } = item
  return { ...fields, visibility: galleryVisibilities[rank], published: Boolean(published) }
}
const fields = `r.id, r.title, r.event_id AS eventId, r.visibility, r.published, r.version, r.sort_order AS sortOrder`
const albumFields = `${fields}, r.description, r.system_kind AS system`
const itemFields = `${fields}, r.album_id AS albumId, r.media_id AS mediaId, r.label, r.caption, r.alt`
const albumPhotoCounts = `(SELECT count(*) FROM gallery_items p WHERE p.album_id=r.id AND p.deleted_at IS NULL) AS photoCount,
  (SELECT count(*) FROM gallery_items p WHERE p.album_id=r.id AND p.deleted_at IS NULL AND p.published=1) AS publishedPhotoCount,
  (SELECT count(*) ${relation} WHERE ${visible} AND a.id=r.id) AS visiblePhotoCount,
  (SELECT m.id FROM gallery_items p JOIN gallery_media m ON m.id=p.media_id AND m.state='ACTIVE'
    WHERE p.album_id=r.id AND p.deleted_at IS NULL ORDER BY p.sort_order,p.id LIMIT 1) AS coverMediaId`
type Stored<T> = Omit<T, 'visibility' | 'published'> & { visibility: number; published: number }
type Asset = { id: string; eventId: string; key: string }
type Target = { id: string; eventId: string }
type Content = { title: string; sortOrder: number }
export type AlbumContent = Content & { description: string }
export type ItemContent = Content & { label: string; caption: string; alt: string }
const assetFields = 'id, event_id AS eventId, object_key AS key'
const active = `event_id IN (SELECT e.id FROM events e WHERE ${activeEvent})`

export class GalleryRepository {
  constructor(private readonly db: GiftDatabase, private readonly actor: string, private readonly now: number) {}

  private bind(query: string, ...values: Value[]) { return this.db.prepare(query).bind(...values) }

  async isGuestItem(id: string) {
    return Boolean(await this.bind('SELECT 1 FROM guest_photo_submissions WHERE id=?1', id).first())
  }

  private audit(event: string, action: string, id: string, forced?: 'FAILED' | 'REJECTED') {
    const result = forced ? `'${forced}'` : "CASE WHEN changes() > 0 THEN 'SUCCESS' ELSE 'REJECTED' END"
    return this.bind(`INSERT INTO gallery_audit(event_id, action, target_id, actor_ref, occurred_at, result)
      SELECT ?1, ?2, ?3, ?4, ?5, ${result} FROM events WHERE id = ?1 RETURNING result`, event, action, id, this.actor, this.now)
  }

  private async write(statement: GiftStatement, event: string, action: string, target: string) {
    try {
      const [, audit] = await this.db.batch<{ result: string }>([statement, this.audit(event, action, target)])
      return audit.results[0]?.result === 'SUCCESS'
    } catch (error) {
      await this.audit(event, action, target, 'FAILED').first().catch(() => undefined)
      throw error
    }
  }

  async albums(event: string | null, limit: number, offset: number) {
    const { results } = await this.bind(`SELECT ${albumFields} FROM gallery_albums r JOIN events e ON e.id = r.event_id
      WHERE ${retainedEvent} AND r.deleted_at IS NULL AND (?2 IS NULL OR r.event_id = ?2)
      ORDER BY r.sort_order, r.id LIMIT ?3 OFFSET ?4`, this.now, event, limit + 1, offset).all<Stored<AlbumAdmin>>()
    return { items: results.slice(0, limit).map(visibility), hasMore: results.length > limit }
  }

  async editorialAlbums(event: string, limit: number, offset: number, search: string | null, published: number | null) {
    const scope = `FROM gallery_albums r JOIN events e ON e.id = r.event_id WHERE ${retainedEvent} AND r.deleted_at IS NULL AND r.event_id = ?2`
    const filters = '(?3 IS NULL OR instr(lower(r.title), lower(?3)) > 0) AND (?4 IS NULL OR r.published = ?4)'
    const [listed, counted] = await this.db.batch([
      this.bind(`SELECT ${albumFields}, ${albumPhotoCounts}
        ${scope} AND ${filters} ORDER BY r.sort_order, r.id LIMIT ?5 OFFSET ?6`, this.now, event, search, published, limit + 1, offset),
      this.bind(`SELECT count(*) AS total ${scope} AND ${filters}`, this.now, event, search, published),
    ])
    const items = (listed.results as Stored<AlbumAdminRow>[]).slice(0, limit).map(visibility)
    return { items, total: (counted.results[0] as { total: number }).total, hasMore: listed.results.length > limit }
  }

  async summary(event: string): Promise<GalleryAdminSummary> {
    const [albums, submissions, publicPhotos] = await this.db.batch([
      this.bind(`SELECT count(*) AS albums, coalesce(sum(a.published), 0) AS publishedAlbums
        FROM gallery_albums a JOIN events e ON e.id=a.event_id WHERE ${retainedEvent} AND a.event_id=?2 AND a.deleted_at IS NULL`, this.now, event),
      this.bind(`SELECT count(*) AS "all",
        ${guestPhotoStatuses.map(status => `coalesce(sum(s.status='${status}'), 0) AS ${status}`).join(', ')}
        FROM guest_photo_submissions s JOIN events e ON e.id=s.event_id WHERE ${retainedEvent} AND s.event_id=?2`, this.now, event),
      this.bind(`SELECT count(*) AS publicSubmissions ${relation} WHERE ${visible} AND a.system_kind='guest_uploads'`, this.now, event),
    ])
    return { ...albums.results[0] as Pick<GalleryAdminSummary, 'albums' | 'publishedAlbums'>,
      ...publicPhotos.results[0] as Pick<GalleryAdminSummary, 'publicSubmissions'>,
      submissions: submissions.results[0] as GalleryAdminSummary['submissions'] }
  }

  async presentationPreview(event: string): Promise<GalleryAdminPreview | null> {
    const { results } = await this.bind(`WITH eligible AS (
      SELECT a.id AS albumId, a.title AS albumTitle, a.description, a.sort_order AS albumOrder, p.sort_order AS photoOrder,
        p.id, m.id AS mediaId, p.title, p.label, p.caption, p.alt, m.width, m.height ${relation} WHERE ${visible}
    ) SELECT * FROM eligible WHERE albumId=(SELECT albumId FROM eligible ORDER BY albumOrder, albumId LIMIT 1)
      ORDER BY photoOrder, id LIMIT 12`, this.now, event)
      .all<GalleryPhoto & { albumId: string; albumTitle: string; description: string }>()
    const first = results[0]
    return first ? { album: { id: first.albumId, title: first.albumTitle, description: first.description },
      items: results.map(({ id, mediaId, title, label, caption, alt, width, height }) => ({ id, mediaId, title, label, caption, alt, width, height })) } : null
  }

  eligibleMedia(event: string, media: string) {
    return this.bind(`SELECT m.object_key AS key ${relation} WHERE ${visible} AND m.id=?3`, this.now, event, media).first<{ key: string }>()
  }

  async ordering(type: RecordType, item: AlbumAdmin | PhotoAdmin) {
    const group = 'albumId' in item ? 'r.album_id' : 'r.event_id'
    const scope = `FROM ${tables[type]} r WHERE ${group}=?1 AND r.deleted_at IS NULL`
    const flags = await this.bind(`SELECT
      (SELECT id ${scope} ORDER BY sort_order, id LIMIT 1)=?2 AS first,
      (SELECT id ${scope} ORDER BY sort_order DESC, id DESC LIMIT 1)=?2 AS last`,
    'albumId' in item ? item.albumId : item.eventId, item.id).first<{ first: number; last: number }>()
    return { first: Boolean(flags?.first), last: Boolean(flags?.last) }
  }

  albumPhotoCounts(album: AlbumAdmin) {
    return this.bind(`SELECT ${albumPhotoCounts} FROM gallery_albums r WHERE r.id=?3`, this.now, album.eventId, album.id)
      .first<Pick<AlbumAdminRow, 'photoCount' | 'publishedPhotoCount' | 'visiblePhotoCount' | 'coverMediaId'>>()
  }

  async album(id: string): Promise<AlbumAdmin | undefined> {
    const row = await this.bind(`SELECT ${albumFields} FROM gallery_albums r JOIN events e ON e.id = r.event_id
      WHERE ${retainedEvent} AND r.id = ?2 AND r.deleted_at IS NULL`, this.now, id).first<Stored<AlbumAdmin>>()
    return row ? visibility(row) : undefined
  }

  async photos(album: string, limit: number, offset: number) {
    const { results } = await this.bind(`SELECT ${itemFields} FROM gallery_items r JOIN events e ON e.id = r.event_id
      WHERE ${retainedEvent} AND r.album_id = ?2 AND r.deleted_at IS NULL
      ORDER BY r.sort_order, r.id LIMIT ?3 OFFSET ?4`, this.now, album, limit + 1, offset).all<Stored<PhotoAdmin>>()
    return { items: results.slice(0, limit).map(visibility), hasMore: results.length > limit }
  }

  async editorialPhotos(album: string, limit: number, offset: number, q: string | null, published: number | null, privacy: number | null) {
    const scope = `FROM gallery_items r JOIN events e ON e.id=r.event_id WHERE ${retainedEvent}
      AND r.album_id=?2 AND r.deleted_at IS NULL AND (?3 IS NULL OR instr(lower(r.title),lower(?3))>0
      OR instr(lower(r.label),lower(?3))>0) AND (?4 IS NULL OR r.published=?4)
      AND (?5 IS NULL OR (r.visibility>0)=?5)`
    const args = [this.now, album, q, published, privacy] as const
    const [rows, count] = await this.db.batch([
      this.bind(`SELECT ${itemFields} ${scope} ORDER BY r.sort_order,r.id LIMIT ?6 OFFSET ?7`, ...args, limit + 1, offset),
      this.bind(`SELECT count(*) AS total ${scope}`, ...args),
    ])
    return { items: (rows.results as Stored<PhotoAdmin>[]).slice(0, limit).map(visibility),
      hasMore: rows.results.length > limit, total: (count.results[0] as { total: number }).total }
  }

  async photo(id: string): Promise<PhotoAdmin | undefined> {
    const row = await this.bind(`SELECT ${itemFields} FROM gallery_items r JOIN events e ON e.id = r.event_id
      WHERE ${retainedEvent} AND r.id = ?2 AND r.deleted_at IS NULL`, this.now, id).first<Stored<PhotoAdmin>>()
    return row ? visibility(row) : undefined
  }

  async createAlbum(id: string, event: string, data: AlbumContent, position?: GalleryPosition | null) {
    const statement = this.bind(`INSERT INTO gallery_albums(id, event_id, title, description, sort_order, created_at, updated_at)
      SELECT ?2, e.id, ?4, ?5, ?6, ?1, ?1 FROM events e WHERE e.id = ?3 AND ${activeEvent}
      AND (?7 IS NULL OR EXISTS (SELECT 1 FROM gallery_albums a WHERE a.id=?7 AND a.event_id=e.id AND a.deleted_at IS NULL))`,
    this.now, id, event, data.title, data.description, position === undefined ? data.sortOrder : 999999, position?.reference ?? null)
    if (position === undefined) return this.write(statement, event, 'ALBUM_CREATE', id)
    const [, audit] = await this.db.batch<{ result: string }>([statement, this.audit(event, 'ALBUM_CREATE', id),
      this.relativeStatement('album', { id, eventId: event }, 1, event, position, { created: true })])
    return audit.results[0]?.result === 'SUCCESS'
  }

  createItem(id: string, album: AlbumAdmin, data: ItemContent) {
    return this.write(this.bind(`INSERT INTO gallery_items(id, event_id, album_id, title, label, caption, alt, sort_order, created_at, updated_at)
      SELECT ?2, a.event_id, a.id, ?4, ?5, ?6, ?7, ?8, ?1, ?1 FROM gallery_albums a JOIN events e ON e.id = a.event_id
      WHERE a.id = ?3 AND a.deleted_at IS NULL AND ${activeEvent}`,
    this.now, id, album.id, data.title, data.label, data.caption, data.alt, data.sortOrder), album.eventId, 'ITEM_CREATE', id)
  }

  private update(type: RecordType, target: Target, version: number, action: string, set: string, values: Value[] = [], condition = '') {
    return this.write(this.bind(`UPDATE ${tables[type]} SET ${set}, version = version + 1, updated_at = ?1
      WHERE id = ?2 AND version = ?3 AND deleted_at IS NULL AND ${active} ${condition}`,
    this.now, target.id, version, ...values), target.eventId, action, target.id)
  }

  editAlbum(album: AlbumAdmin, version: number, data: AlbumContent) {
    return this.update('album', album, version, 'ALBUM_EDIT', 'title = ?4, description = ?5, sort_order = ?6',
      [data.title, data.description, data.sortOrder])
  }

  editItem(item: PhotoAdmin, version: number, data: ItemContent) {
    return this.update('item', item, version, 'ITEM_EDIT', 'title = ?4, label = ?5, caption = ?6, alt = ?7, sort_order = ?8',
      [data.title, data.label, data.caption, data.alt, data.sortOrder])
  }

  setVisibility(type: RecordType, target: Target, version: number, level: number) {
    return this.update(type, target, version, `${type.toUpperCase()}_VISIBILITY`, 'visibility = ?4', [level])
  }

  publish(type: RecordType, target: Target, version: number, published: boolean, forInvitees = false) {
    const set = forInvitees ? 'published = ?4, visibility = 1' : 'published = ?4'
    return this.update(type, target, version, `${type.toUpperCase()}_${published ? 'PUBLISH' : 'HIDE'}`, set,
      [Number(published)], type === 'item' && published
        ? "AND EXISTS (SELECT 1 FROM gallery_media m WHERE m.id = gallery_items.media_id AND m.state = 'ACTIVE')" : '')
  }

  archive(type: RecordType, target: Target, version: number) {
    const media = type === 'item' ? ', media_id = NULL' : ''
    return this.update(type, target, version, `${type.toUpperCase()}_ARCHIVE`, `deleted_at = ?1, published = 0${media}`)
  }

  move(type: RecordType, target: AlbumAdmin | PhotoAdmin, version: number, distance: -1 | 1) {
    const table = tables[type]
    const parent = type === 'album' ? 'event_id' : 'album_id'
    const parentValue = 'albumId' in target ? target.albumId : target.eventId
    return this.write(this.bind(`WITH ranked AS MATERIALIZED (
      SELECT id, version, row_number() OVER (ORDER BY sort_order, id) - 1 AS position
      FROM ${table} WHERE ${parent} = ?4 AND deleted_at IS NULL AND ${active}
    ), swap AS MATERIALIZED (
      SELECT a.id AS first, b.id AS second, a.position AS first_pos, b.position AS second_pos
      FROM ranked a JOIN ranked b ON b.position = a.position + ?5 WHERE a.id = ?2 AND a.version = ?3
    ), ordering AS MATERIALIZED (
      SELECT id, CASE id WHEN first THEN second_pos WHEN second THEN first_pos ELSE position END AS destination,
        id IN (first, second) AS moving FROM ranked CROSS JOIN swap
    ) UPDATE ${table} AS r SET sort_order = o.destination, version = r.version + 1, updated_at = ?1
      FROM ordering o WHERE r.id = o.id AND (o.moving OR r.sort_order <> o.destination)`,
    this.now, target.id, version, parentValue, distance), target.eventId, `${type.toUpperCase()}_MOVE`, target.id)
  }

  private relativeStatement(type: RecordType, target: Target, version: number, destination: string, position: GalleryPosition | null,
    { created = false, privacy = null, confirmUnpublish = false }: { created?: boolean; privacy?: number | null; confirmUnpublish?: boolean } = {}) {
    const table = tables[type]
    const parent = type === 'album' ? 'event_id' : 'album_id'
    const albums = type === 'item' ? `JOIN gallery_albums source ON source.id=r.album_id
      JOIN gallery_albums destination ON destination.id=?5 AND destination.event_id=r.event_id
        AND destination.deleted_at IS NULL AND destination.system_kind IS NULL` : ''
    const canMove = type === 'item' ? `AND source.system_kind IS NULL
      AND NOT EXISTS (SELECT 1 FROM guest_photo_submissions s WHERE s.id=?2)`
      : 'AND r.system_kind IS NULL'
    // INVITED and legacy PUBLIC have the same guest audience. Compare live album state inside the write.
    const expands = type === 'item' ? `r.album_id<>?5 AND r.published=1 AND coalesce(?8,r.visibility)>0
      AND destination.published=1 AND destination.visibility>0
      AND NOT (r.visibility>0 AND source.published=1 AND source.visibility>0 AND source.deleted_at IS NULL)` : '0'
    const confirmed = type === 'item' ? 'WHERE ?9=1 OR NOT unpublish' : ''
    const setParent = type === 'item' ? ', album_id=?5, published=CASE WHEN positions.unpublish THEN 0 ELSE r.published END' : ''
    const createdHere = created ? `AND EXISTS (SELECT 1 FROM gallery_audit WHERE id=last_insert_rowid()
      AND action='${type.toUpperCase()}_CREATE' AND target_id=?2 AND result='SUCCESS')` : ''
    return this.bind(`WITH ranked AS MATERIALIZED (
      SELECT id, row_number() OVER (ORDER BY sort_order,id)-1 AS pos FROM ${table}
      WHERE ${parent}=?5 AND event_id=?4 AND deleted_at IS NULL AND id<>?2
    ), candidate AS MATERIALIZED (
      SELECT CASE WHEN ?6 IS NULL THEN (SELECT count(*) FROM ranked)
        ELSE (SELECT pos+?7 FROM ranked WHERE id=?6) END AS pos, (${expands}) AS unpublish
      FROM ${table} r ${albums}
      WHERE r.id=?2 AND r.version=?3 AND r.event_id=?4 AND r.deleted_at IS NULL
        AND r.event_id IN (SELECT e.id FROM events e WHERE ${activeEvent}) ${canMove} ${createdHere}
    ), slot AS MATERIALIZED (
      SELECT pos,unpublish FROM candidate ${confirmed}
    ), positions AS MATERIALIZED (
      SELECT id, ranked.pos+(ranked.pos>=slot.pos) AS pos, 0 AS unpublish FROM ranked CROSS JOIN slot WHERE slot.pos IS NOT NULL
      UNION ALL SELECT ?2,pos,unpublish FROM slot WHERE pos IS NOT NULL
    ) UPDATE ${table} AS r SET sort_order=positions.pos, version=r.version+1, updated_at=?1 ${setParent}
      FROM positions WHERE r.id=positions.id AND (r.id=?2 OR r.sort_order<>positions.pos)`,
    this.now, target.id, version, target.eventId, destination, position?.reference ?? null, Number(position?.side === 'after'),
    ...(type === 'item' ? [privacy, Number(confirmUnpublish)] : []))
  }

  position(type: RecordType, target: Target, version: number, destination: string, position: GalleryPosition | null, confirmUnpublish: boolean) {
    return this.write(this.relativeStatement(type, target, version, destination, position, { confirmUnpublish }),
      target.eventId, `${type.toUpperCase()}_MOVE`, target.id)
  }

  async editPlacement(type: RecordType, target: Target, version: number, content: AlbumContent | ItemContent,
    privacy: number, placement?: { destination: string; position: GalleryPosition | null; confirmUnpublish: boolean }) {
    const details = 'description' in content ? 'description=?7' : 'label=?7,caption=?8,alt=?9'
    const values = 'description' in content ? [content.description] : [content.label, content.caption, content.alt]
    const edit = this.bind(`UPDATE ${tables[type]} SET title=?4,visibility=?5,version=version+1,updated_at=?1,${details}
      WHERE id=?2 AND version=?3 AND deleted_at IS NULL AND event_id=?6 AND ${active}
      ${placement ? 'AND changes()>0' : ''}`,this.now,target.id,version + Number(Boolean(placement)),
      content.title,privacy,target.eventId,...values)
    const action = `${type.toUpperCase()}_EDIT`
    if (!placement) return this.write(edit, target.eventId, action, target.id)
    const [, , audit] = await this.db.batch<{ result: string }>([
      this.relativeStatement(type, target, version, placement.destination, placement.position, { privacy, confirmUnpublish: placement.confirmUnpublish }),
      edit, this.audit(target.eventId, action, target.id),
    ])
    return audit.results[0]?.result === 'SUCCESS'
  }

  uploadReceipt(album: AlbumAdmin, id: string) {
    return this.bind(`SELECT 1 FROM gallery_items WHERE id=?1 AND event_id=?2 AND
      EXISTS (SELECT 1 FROM gallery_audit WHERE event_id=?2 AND target_id=?1 AND actor_ref=?3
        AND action='ITEM_CREATE' AND result='SUCCESS')`, id, album.eventId, this.actor).first()
  }

  stageUpload(album: AlbumAdmin, image: { data: ArrayBuffer; width: number; height: number }) {
    const id = crypto.randomUUID()
    return this.bind(`INSERT INTO gallery_media(id,event_id,object_key,bytes,width,height,created_at)
      SELECT ?2,a.event_id,?4,?5,?6,?7,?1 FROM gallery_albums a JOIN events e ON e.id=a.event_id
      WHERE a.id=?3 AND a.deleted_at IS NULL AND a.system_kind IS NULL AND ${activeEvent} RETURNING ${assetFields}`,
    this.now,id,album.id,`gallery/${id}.png`,image.data.byteLength,image.width,image.height).first<Asset>()
  }

  async finishUpload(album: AlbumAdmin, id: string, title: string, asset: Asset, position: GalleryPosition | null) {
    const insert = this.bind(`INSERT INTO gallery_items(id,event_id,album_id,title,label,caption,alt,sort_order,created_at,updated_at)
      SELECT ?2,a.event_id,a.id,?4,?4,'',?4,999999,?1,?1 FROM gallery_albums a JOIN events e ON e.id=a.event_id
      JOIN gallery_media m ON m.id=?5 AND m.event_id=a.event_id AND m.state='STAGED'
      WHERE a.id=?3 AND a.deleted_at IS NULL AND a.system_kind IS NULL AND ${activeEvent}
      AND (?6 IS NULL OR EXISTS (SELECT 1 FROM gallery_items p WHERE p.id=?6 AND p.album_id=a.id AND p.deleted_at IS NULL))
      ON CONFLICT(id) DO NOTHING`,this.now,id,album.id,title,asset.id,position?.reference ?? null)
    const attach = this.bind('UPDATE gallery_items SET media_id=?2 WHERE id=?1 AND changes()>0', id, asset.id)
    const ordering = this.relativeStatement('item', { id, eventId: album.eventId }, 1, album.id, position, { created: true })
    const [, , audit] = await this.db.batch<{ result: string }>([insert, attach, this.audit(album.eventId, 'ITEM_CREATE', id), ordering])
    return audit.results[0]?.result === 'SUCCESS'
  }

  settings(event: string) {
    return this.bind(`SELECT coalesce(s.layout, '${GALLERY_DEFAULT_LAYOUT}') AS layout, coalesce(s.display_labels, 1) AS displayLabels,
      coalesce(s.version, 0) AS version FROM events e LEFT JOIN gallery_settings s ON s.event_id = e.id
      WHERE e.id = ?2 AND ${retainedEvent}`, this.now, event).first<{ layout: GalleryLayout; displayLabels: number; version: number }>()
  }

  setSettings(event: string, version: number, layout: GalleryLayout, displayLabels: boolean) {
    return this.write(this.bind(`INSERT INTO gallery_settings(event_id, layout, display_labels, updated_at, version)
      SELECT e.id, ?4, ?5, ?1, ?3 + 1 FROM events e LEFT JOIN gallery_settings s ON s.event_id = e.id
      WHERE e.id = ?2 AND ${activeEvent} AND coalesce(s.version, 0) = ?3
      ON CONFLICT(event_id) DO UPDATE SET layout = excluded.layout, display_labels = excluded.display_labels,
        updated_at = excluded.updated_at, version = excluded.version`,
    this.now, event, version, layout, Number(displayLabels)), event, 'SETTINGS', event)
  }

  async history(limit: number, offset: number) {
    const { results } = await this.bind(`SELECT a.id, a.action, a.target_id AS targetId, a.actor_ref AS actor, a.occurred_at AS occurredAt, a.result
      FROM gallery_audit a JOIN events e ON e.id = a.event_id WHERE ${retainedEvent} ORDER BY a.occurred_at DESC, a.id DESC LIMIT ?2 OFFSET ?3`,
    this.now, limit + 1, offset).all()
    return { items: results.slice(0, limit), hasMore: results.length > limit }
  }

  preview(media: string) {
    return this.bind(`SELECT m.object_key AS key FROM gallery_items p JOIN gallery_media m ON m.id = p.media_id
      JOIN events e ON e.id = p.event_id WHERE ${retainedEvent} AND m.id = ?2 AND m.state = 'ACTIVE' AND p.deleted_at IS NULL`,
    this.now, media).first<{ key: string }>()
  }

  async stage(target: PhotoAdmin, image: { data: ArrayBuffer; width: number; height: number }) {
    const id = crypto.randomUUID()
    return this.bind(`INSERT INTO gallery_media(id, event_id, object_key, bytes, width, height, created_at)
      SELECT ?2, p.event_id, ?4, ?5, ?6, ?7, ?1 FROM gallery_items p JOIN events e ON e.id = p.event_id
      WHERE p.id = ?3 AND p.deleted_at IS NULL AND ${activeEvent} RETURNING ${assetFields}`,
    this.now, id, target.id, `gallery/${id}.png`, image.data.byteLength, image.width, image.height).first<Asset>()
  }

  attach(item: PhotoAdmin, version: number, asset: Asset) {
    return this.update('item', item, version, 'MEDIA_ATTACH', 'published = 0, media_id = ?4', [asset.id],
      "AND EXISTS (SELECT 1 FROM gallery_media m WHERE m.id = ?4 AND m.event_id = gallery_items.event_id AND m.state = 'STAGED')")
  }

  async imageFailure(item: PhotoAdmin) { await this.audit(item.eventId, 'MEDIA_ATTACH', item.id, 'FAILED').first() }

  async imageConflict(item: PhotoAdmin) { await this.audit(item.eventId, 'MEDIA_ATTACH', item.id, 'REJECTED').first() }

  removeImage(item: PhotoAdmin, version: number) {
    return this.update('item', item, version, 'MEDIA_REMOVE', 'published = 0, media_id = NULL', [], 'AND media_id IS NOT NULL')
  }

  async abandon(asset: Asset) {
    await this.bind("UPDATE gallery_media SET state = 'RETIRED' WHERE id = ?1 AND state IN ('STAGED','PURGED')", asset.id).run()
  }

  async cleanupCandidates() {
    const { results } = await this.bind(`SELECT id FROM gallery_media WHERE state IN ('RETIRED','PURGING')
      OR (state = 'STAGED' AND created_at <= ?1) ORDER BY created_at LIMIT 20`, this.now - 3_600_000).all<{ id: string }>()
    return results.map(row => row.id)
  }

  claimCleanup(id: string) {
    return this.bind(`UPDATE gallery_media SET state = 'PURGING' WHERE id = ?1 AND
      (state IN ('RETIRED','PURGING') OR (state = 'STAGED' AND created_at <= ?2))
      AND NOT EXISTS (SELECT 1 FROM gallery_items WHERE media_id = ?1) RETURNING ${assetFields}`,
    id, this.now - 3_600_000).first<Asset>()
  }

  finishCleanup(asset: Asset) {
    return this.write(this.bind("UPDATE gallery_media SET state = 'PURGED', deleted_at = ?1 WHERE id = ?2 AND state = 'PURGING'",
      this.now, asset.id), asset.eventId, 'MEDIA_PURGE', asset.id)
  }
}
