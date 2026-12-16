import { GALLERY_IMAGE_BYTES, GALLERY_IMAGE_RATIO, GALLERY_IMAGE_SIDE } from '../../shared/gallery'
import { isOpaqueId } from '../../shared/rsvp'
import { normalizedPng } from '../gifts/png'
import { activeEvent, imageHeaders, retainedEvent, type GiftBucket, type GiftDatabase } from '../gifts/storage'
import { json, problem } from '../public/responses'
import { readSession } from '../public/rsvp/api'
import { authorizedSession } from '../public/rsvp/repository'
import { readStored } from './validation'

export interface HomeMediaBindings { GALLERY_MEDIA?: GiftBucket }
type MediaSection = 'home' | 'story'
const mediaSections = {
  home: { table: 'site_home_media', limit: 30, references: (snapshot: string) => `h.id=json_extract(${snapshot},'$.hero.id')` },
  story: { table: 'site_story_media', limit: 48, references: (snapshot: string) => `EXISTS (
    SELECT 1 FROM json_each(${snapshot},'$.blocks') b WHERE h.id=json_extract(b.value,'$.image.id'))` },
}
const imageKey = (section: MediaSection, id: string) => `${section}/${id}.png`
const missing = () => problem(404, 'not_found')
const unavailable = () => problem(503, 'temporarily_unavailable')
const selectedMedia = `FROM site_content_selection s JOIN events e ON e.id=s.event_id
  JOIN site_content c ON c.event_id=e.id AND c.section='home' AND c.removed_at IS NULL
    AND c.approved_at IS NOT NULL AND c.public_revision IS NOT NULL
  JOIN site_home_media m ON m.event_id=e.id AND m.id=json_extract(c.public_json,'$.hero.id') AND m.state='READY'
  WHERE s.id=1 AND ${activeEvent}`

export function heroForHome(db: GiftDatabase, now: number, eventId: string, id: string) {
  return db.prepare("SELECT width,height FROM site_home_media WHERE id=?1 AND event_id=?2 AND state='READY' AND created_at<=?3")
    .bind(id, eventId, now).first<{ width: number; height: number }>()
}

export async function approvedHomeImageId(db: GiftDatabase, id?: string) {
  const row = await db.prepare(`SELECT m.id, c.public_json AS content ${selectedMedia} AND (?2 IS NULL OR m.id=?2)`)
    .bind(Date.now(), id ?? null).first<{ id: string; content: string }>()
  const hero = row && readStored('home', row.content)?.hero
  if (hero?.approvedForPublicUse && hero.alt && hero.id === row?.id) return hero.id
}

export async function publicHomeMedia(request: Request, url: URL, db: GiftDatabase, env: HomeMediaBindings, id: string) {
  if (url.search || !isOpaqueId(id)) return missing()
  if (request.method !== 'GET' && request.method !== 'HEAD') return problem(405, 'method_not_allowed', { Allow: 'GET, HEAD' })
  try {
    if (!await approvedHomeImageId(db, id)) return missing()
    return await image(request, env, 'home', id)
  } catch { return unavailable() }
}

export async function publicStoryMedia(request: Request, url: URL, db: GiftDatabase, env: HomeMediaBindings, id: string) {
  if (url.search || !isOpaqueId(id)) return missing()
  if (request.method !== 'GET' && request.method !== 'HEAD') return problem(405, 'method_not_allowed', { Allow: 'GET, HEAD' })
  try {
    const session = await readSession(request, url)
    if (!session) return missing()
    const asset = await db.prepare(`WITH auth AS (${authorizedSession})
      SELECT 1 FROM auth a JOIN site_content_selection s ON s.id=1 AND s.event_id=a.event_id
      JOIN site_content c ON c.event_id=s.event_id AND c.section='story' AND c.removed_at IS NULL
        AND c.approved_at IS NOT NULL AND c.public_revision IS NOT NULL
      JOIN site_story_media m ON m.event_id=c.event_id AND m.id=?4 AND m.state='READY'
      WHERE EXISTS (SELECT 1 FROM json_each(c.public_json,'$.blocks') b
        WHERE m.id=json_extract(b.value,'$.image.id'))`)
      .bind(session.context, session.hash, Date.now(), id).first()
    return asset ? await image(request, env, 'story', id) : missing()
  } catch { return unavailable() }
}

async function image(request: Request, env: HomeMediaBindings, section: MediaSection, id: string) {
  if (!env.GALLERY_MEDIA) return unavailable()
  const object = await env.GALLERY_MEDIA.get(imageKey(section, id))
  if (!object) return missing()
  if (request.method === 'HEAD') await object.body.cancel()
  return new Response(request.method === 'HEAD' ? null : object.body, { headers: { ...imageHeaders, 'X-Frame-Options': 'DENY' } })
}

async function cleanupDetached(db: GiftDatabase, bucket: GiftBucket, now: number, event: string, section: MediaSection) {
  const { table, references } = mediaSections[section]
  const { results } = await db.prepare(`UPDATE ${table} AS m SET state='PURGING'
    WHERE m.id IN (SELECT id FROM ${table} h WHERE h.event_id=?1 AND h.created_at<=?2
      AND NOT EXISTS (SELECT 1 FROM site_content c WHERE c.event_id=h.event_id AND c.section=?3
        AND (${references('c.draft_json')} OR ${references('c.public_json')}))
      ORDER BY h.created_at LIMIT 8) RETURNING id`).bind(event, now - 86_400_000, section).all<{ id: string }>()
  for (const { id } of results) {
    try {
      await bucket.delete(imageKey(section, id))
      await db.prepare(`DELETE FROM ${table} WHERE id=? AND state='PURGING'`).bind(id).run()
    } catch { /* The next upload can retry the same detached row. */ }
  }
}

export async function adminEditorialMedia(request: Request, url: URL, db: GiftDatabase, env: HomeMediaBindings,
  event: string, section: MediaSection, id?: string) {
  const now = Date.now()
  const { table, limit } = mediaSections[section]
  try {
    if (id !== undefined) {
      if (url.search || !isOpaqueId(id)) return missing()
      if (request.method !== 'GET') return problem(405, 'method_not_allowed', { Allow: 'GET' })
      const asset = await db.prepare(`SELECT 1 FROM ${table} m JOIN events e ON e.id=m.event_id
        WHERE m.id=?2 AND m.event_id=?3 AND m.state='READY' AND ${retainedEvent}`).bind(now, id, event).first()
      return asset ? await image(request, env, section, id) : missing()
    }
    if (request.method !== 'PUT') return problem(405, 'method_not_allowed', { Allow: 'PUT' })
    if (url.search || request.headers.get('origin') !== url.origin) return problem(403, 'request_denied')
    const bucket = env.GALLERY_MEDIA
    if (!bucket) return unavailable()
    if (Number(request.headers.get('content-length')) > GALLERY_IMAGE_BYTES) return problem(413, 'invalid_gallery_image')
    const active = await db.prepare(`SELECT 1 FROM events e WHERE e.id=?2 AND ${activeEvent}`).bind(now, event).first()
    if (!active) return missing()
    const png = await normalizedPng(request, { bytes: GALLERY_IMAGE_BYTES, side: GALLERY_IMAGE_SIDE, ratio: GALLERY_IMAGE_RATIO })
    if (!png) return problem(400, 'invalid_gallery_image')
    await cleanupDetached(db, bucket, now, event, section)
    const asset = crypto.randomUUID()
    const staged = await db.prepare(`INSERT INTO ${table}(id,event_id,width,height,bytes,created_at)
      SELECT ?3,e.id,?4,?5,?6,?1 FROM events e WHERE e.id=?2 AND ${activeEvent}
      AND (SELECT count(*) FROM ${table} WHERE event_id=e.id)<?7 RETURNING id`)
      .bind(now, event, asset, png.width, png.height, png.data.byteLength, limit).first()
    if (!staged) return problem(409, 'mutation_conflict')
    await bucket.put(imageKey(section, asset), png.data, { httpMetadata: { contentType: 'image/png' } })
    await db.prepare(`UPDATE ${table} SET state='READY' WHERE id=? AND state='STAGED'`).bind(asset).run()
    return json({ id: asset }, 201)
  } catch { return unavailable() }
}
