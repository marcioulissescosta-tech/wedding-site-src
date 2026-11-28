import { GALLERY_API, GALLERY_DEFAULT_LAYOUT, INVITED_GALLERY_API, type GalleryAlbum, type GalleryPhoto, type GalleryPresentation } from '../../shared/gallery'
import { isOpaqueId } from '../../shared/rsvp'
import { pagination } from '../admin/inputs'
import { activeEvent, imageHeaders, type GiftBucket, type GiftDatabase } from '../gifts/storage'
import { json, problem } from '../public/responses'
import { sessionEvent } from '../public/rsvp/api'

export interface GalleryEnv { DB: GiftDatabase; GALLERY_MEDIA?: GiftBucket }
const visible = `a.deleted_at IS NULL AND p.deleted_at IS NULL AND a.published = 1 AND p.published = 1
  AND ${activeEvent} AND a.event_id = ?2
  AND min(a.visibility, p.visibility) >= 1
  AND ((a.system_kind IS NULL AND NOT EXISTS (SELECT 1 FROM guest_photo_submissions s WHERE s.id=p.id))
    OR (a.system_kind='guest_uploads' AND EXISTS (SELECT 1 FROM guest_photo_submissions s
      WHERE s.id=p.id AND s.album_id=a.id AND s.media_id=m.id AND s.event_id=a.event_id AND s.status='APPROVED')))`
const relation = `FROM gallery_albums a JOIN events e ON e.id = a.event_id
  JOIN gallery_items p ON p.album_id = a.id JOIN gallery_media m ON m.id = p.media_id AND m.state = 'ACTIVE'`
const notFound = () => problem(404, 'not_found')

export async function publicGallery(request: Request, url: URL, env: GalleryEnv) {
  const invited = url.pathname.startsWith(`${INVITED_GALLERY_API}/`)
  const parts = url.pathname.slice((invited ? INVITED_GALLERY_API : GALLERY_API).length + 1).split('/')
  const [resource, id] = parts
  if (parts.length > 2 || (resource !== 'albums' && resource !== 'media') || (id !== undefined && !isOpaqueId(id))
    || (resource === 'media' && id === undefined)) return notFound()
  if (request.method !== 'GET') return problem(405, 'method_not_allowed', { Allow: 'GET' })
  if (resource === 'media' && url.search) return notFound()
  const page = pagination(url.searchParams, [])
  if (!page) return problem(400, 'invalid_input')
  try {
    const now = Date.now()
    const eventId = await sessionEvent(request, url, env.DB, now)
    if (!eventId) return notFound()
    const bind = [now, eventId] as const
    if (resource === 'media') {
      const row = await env.DB.prepare(`SELECT m.object_key AS key ${relation} WHERE ${visible} AND m.id = ?3`)
        .bind(...bind, id).first<{ key: string }>()
      if (!row) return notFound()
      if (!env.GALLERY_MEDIA) return problem(503, 'temporarily_unavailable')
      const media = await env.GALLERY_MEDIA.get(row.key)
      return media ? new Response(media.body, { headers: imageHeaders }) : notFound()
    }
    if (!id) {
      const { results } = await env.DB.prepare(`SELECT DISTINCT a.id, a.title, a.description ${relation}
        WHERE ${visible} ORDER BY a.sort_order, a.id LIMIT ?3 OFFSET ?4`).bind(...bind, page.limit + 1, page.offset).all<GalleryAlbum>()
      return json({ items: results.slice(0, page.limit), hasMore: results.length > page.limit })
    }
    const { results } = await env.DB.prepare(`SELECT a.title AS albumTitle, a.description,
      coalesce(s.layout, '${GALLERY_DEFAULT_LAYOUT}') AS layout, coalesce(s.display_labels, 1) AS displayLabels,
      p.id, m.id AS mediaId, p.title, p.label, p.caption, p.alt, m.width, m.height
      ${relation} LEFT JOIN gallery_settings s ON s.event_id = a.event_id
      WHERE ${visible} AND a.id = ?3 ORDER BY p.sort_order, p.id LIMIT ?4 OFFSET ?5`)
      .bind(...bind, id, page.limit + 1, page.offset).all<GalleryPhoto & { albumTitle: string; description: string; layout: GalleryPresentation['layout']; displayLabels: number }>()
    const first = results[0]
    if (!first) return notFound()
    const items = results.slice(0, page.limit).map(({ id, mediaId, title, label, caption, alt, width, height }) =>
      ({ id, mediaId, title, label: first.displayLabels ? label : '', caption, alt, width, height }))
    return json({ album: { id, title: first.albumTitle, description: first.description },
      layout: first.layout, displayLabels: Boolean(first.displayLabels), items, hasMore: results.length > page.limit })
  } catch { return problem(503, 'temporarily_unavailable') }
}
