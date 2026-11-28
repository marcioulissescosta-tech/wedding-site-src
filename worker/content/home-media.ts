import { GALLERY_IMAGE_BYTES, GALLERY_IMAGE_RATIO, GALLERY_IMAGE_SIDE } from '../../shared/gallery'
import { isOpaqueId } from '../../shared/rsvp'
import { normalizedPng } from '../gifts/png'
import { activeEvent, imageHeaders, retainedEvent, type GiftBucket, type GiftDatabase } from '../gifts/storage'
import { json, problem } from '../public/responses'
import { readStored } from './validation'

export interface HomeMediaBindings { GALLERY_MEDIA?: GiftBucket }
const imageKey = (id: string) => `home/${id}.png`
const missing = () => problem(404, 'not_found')
const unavailable = () => problem(503, 'temporarily_unavailable')
const projection = 'm.id, m.width, m.height, c.public_json AS content'
const selectedMedia = `FROM site_content_selection s JOIN events e ON e.id=s.event_id
  JOIN site_content c ON c.event_id=e.id AND c.section='home' AND c.removed_at IS NULL
    AND c.approved_at IS NOT NULL AND c.public_revision IS NOT NULL
  JOIN site_home_media m ON m.event_id=e.id AND m.id=json_extract(c.public_json,'$.hero.id') AND m.state='READY'
  WHERE s.id=1 AND ${activeEvent}`

export function heroForHome(db: GiftDatabase, now: number, eventId: string, id: string) {
  return db.prepare("SELECT width,height FROM site_home_media WHERE id=?1 AND event_id=?2 AND state='READY' AND created_at<=?3")
    .bind(id, eventId, now).first<{ width: number; height: number }>()
}

export async function publicHomeMedia(request: Request, url: URL, db: GiftDatabase, env: HomeMediaBindings, id: string) {
  if (url.search || !isOpaqueId(id)) return missing()
  if (request.method !== 'GET' && request.method !== 'HEAD') return problem(405, 'method_not_allowed', { Allow: 'GET, HEAD' })
  try {
    const row = await db.prepare(`SELECT ${projection} ${selectedMedia} AND m.id=?2`).bind(Date.now(), id)
      .first<{ content: string }>()
    const hero = row && readStored('home', row.content)?.hero
    if (!hero || !hero.approvedForPublicUse || !hero.alt || hero.id !== id) return missing()
    return await image(request, env, id)
  } catch { return unavailable() }
}

async function image(request: Request, env: HomeMediaBindings, id: string) {
  if (!env.GALLERY_MEDIA) return unavailable()
  const object = await env.GALLERY_MEDIA.get(imageKey(id))
  if (!object) return missing()
  if (request.method === 'HEAD') await object.body.cancel()
  return new Response(request.method === 'HEAD' ? null : object.body, { headers: { ...imageHeaders, 'X-Frame-Options': 'DENY' } })
}

async function cleanupDetached(db: GiftDatabase, bucket: GiftBucket, now: number, event: string) {
  const { results } = await db.prepare(`UPDATE site_home_media AS m SET state='PURGING'
    WHERE m.id IN (SELECT id FROM site_home_media h WHERE h.event_id=?1 AND h.created_at<=?2
      AND NOT EXISTS (SELECT 1 FROM site_content c WHERE c.event_id=h.event_id AND c.section='home'
        AND (h.id=json_extract(c.draft_json,'$.hero.id') OR h.id=json_extract(c.public_json,'$.hero.id')))
      ORDER BY h.created_at LIMIT 8) RETURNING id`).bind(event, now - 86_400_000).all<{ id: string }>()
  for (const { id } of results) {
    try {
      await bucket.delete(imageKey(id))
      await db.prepare("DELETE FROM site_home_media WHERE id=? AND state='PURGING'").bind(id).run()
    } catch { /* The next upload can retry the same detached row. */ }
  }
}

export async function adminHomeMedia(request: Request, url: URL, db: GiftDatabase, env: HomeMediaBindings, event: string, id?: string) {
  const now = Date.now()
  try {
    if (id !== undefined) {
      if (url.search || !isOpaqueId(id)) return missing()
      if (request.method !== 'GET') return problem(405, 'method_not_allowed', { Allow: 'GET' })
      const asset = await db.prepare(`SELECT 1 FROM site_home_media m JOIN events e ON e.id=m.event_id
        WHERE m.id=?2 AND m.event_id=?3 AND m.state='READY' AND ${retainedEvent}`).bind(now, id, event).first()
      return asset ? await image(request, env, id) : missing()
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
    await cleanupDetached(db, bucket, now, event)
    const asset = crypto.randomUUID()
    const staged = await db.prepare(`INSERT INTO site_home_media(id,event_id,width,height,bytes,created_at)
      SELECT ?3,e.id,?4,?5,?6,?1 FROM events e WHERE e.id=?2 AND ${activeEvent}
      AND (SELECT count(*) FROM site_home_media WHERE event_id=e.id)<30 RETURNING id`)
      .bind(now, event, asset, png.width, png.height, png.data.byteLength).first()
    if (!staged) return problem(409, 'mutation_conflict')
    await bucket.put(imageKey(asset), png.data, { httpMetadata: { contentType: 'image/png' } })
    await db.prepare("UPDATE site_home_media SET state='READY' WHERE id=? AND state='STAGED'").bind(asset).run()
    return json({ id: asset }, 201)
  } catch { return unavailable() }
}
