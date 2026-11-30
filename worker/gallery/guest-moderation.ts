import { guestPhotoStatuses, type GuestPhotoReview, type GuestPhotoStatus } from '../../shared/guestPhotos'
import { isOpaqueId } from '../../shared/rsvp'
import { eventId, integer, pagination, search } from '../admin/inputs'
import { checkGiftAbuse, giftProtection } from '../gifts/abuse'
import { cleanupGiftMedia } from '../gifts/media'
import { activeEvent, retainedEvent } from '../gifts/storage'
import { json, problem, sensitiveHeaders } from '../public/responses'
import { tokenHash } from '../public/rsvp/security'
import { exactFields, readJson } from '../public/rsvp/validation'
import type { GuestGalleryEnv } from './guest-upload'
import type { GalleryEnv } from './public'
import { GalleryRepository } from './repository'

const missing = () => problem(404, 'not_found')
const invalid = () => problem(400, 'invalid_input')
const unavailable = () => problem(503, 'temporarily_unavailable')
const actions = {
  APPROVE: { from: ['PENDING_REVIEW', 'UNPUBLISHED'], to: 'APPROVED' },
  REJECT: { from: ['PENDING_REVIEW'], to: 'REJECTED' },
  UNPUBLISH: { from: ['APPROVED'], to: 'UNPUBLISHED' },
  DELETE: { from: ['PENDING_REVIEW','APPROVED','REJECTED','UNPUBLISHED','WITHDRAWN'], to: 'DELETED' },
} as const

function field(value: unknown, max: number, multiline = false) {
  if (typeof value !== 'string') return
  const normalized = value.replace(/\r\n?/g, '\n').trim().normalize('NFC')
  if ([...normalized].length <= max && !/[\p{Cc}\p{Cf}]/u.test(multiline ? normalized.replaceAll('\n', '') : normalized)) return normalized
}

export async function adminGuestPhotos(request: Request, url: URL, env: GalleryEnv, actor: string, parts: string[]) {
  const [, id] = parts
  const db = env.DB
  const now = Date.now()
  try {
    if (request.method === 'GET' && (parts.length === 1 || (parts.length === 2 && id === 'audit'))) {
      const audit = id === 'audit'
      const page = pagination(url.searchParams, audit ? ['eventId'] : ['eventId', 'status', 'view', 'q'])
      const event = url.searchParams.get('eventId')
      const status = url.searchParams.get('status')
      if (!page || (event !== null && !eventId(event)) || (status !== null && !guestPhotoStatuses.includes(status as GuestPhotoStatus))) return invalid()
      if (audit) {
        const { results } = await db.prepare(`SELECT d.id,d.submission_id AS submissionId,d.action,d.actor_ref AS actor,
          d.occurred_at AS occurredAt,d.result FROM guest_photo_audit d JOIN events e ON e.id=d.event_id
          WHERE ${retainedEvent} AND (?2 IS NULL OR d.event_id=?2) ORDER BY d.id DESC LIMIT ?3 OFFSET ?4`)
          .bind(now, event, page.limit + 1, page.offset).all()
        return json({ items: results.slice(0, page.limit), hasMore: results.length > page.limit })
      }
      const view = url.searchParams.get('view')
      const q = url.searchParams.get('q')
      const term = q === null ? null : search(q)
      if ((view !== null && view !== 'editorial') || term === undefined || (view === null && q !== null)) return invalid()
      const scope = `FROM guest_photo_submissions s JOIN events e ON e.id=s.event_id JOIN gallery_items p ON p.id=s.id
        JOIN gallery_albums a ON a.id=s.album_id WHERE ${retainedEvent} AND (?2 IS NULL OR s.event_id=?2)
        AND (?3 IS NULL OR s.status=?3)`
      const listed = db.prepare(`SELECT s.id,s.event_id AS eventId,s.version,s.status,s.created_at AS createdAt,
        p.published,p.media_id AS mediaId,p.title,p.alt,p.caption,(a.published=1 AND a.visibility=1) AS albumPublished
        ,CASE WHEN p.visibility=1 THEN 'INVITED' ELSE 'PRIVATE' END AS visibility
        ${scope} AND (?6 IS NULL OR instr(lower(p.title), lower(?6)) > 0) ORDER BY s.created_at DESC,s.id LIMIT ?4 OFFSET ?5`)
        .bind(now, event, status, page.limit + 1, page.offset, term)
      const [list, counted] = view ? await db.batch([listed, db.prepare(`SELECT count(*) AS total ${scope}
        AND (?4 IS NULL OR instr(lower(p.title), lower(?4)) > 0)`).bind(now, event, status, term)]) : [await listed.all()]
      const results = list.results as (Omit<GuestPhotoReview, 'published' | 'albumPublished'> & { published: number; albumPublished: number })[]
      return json({ items: results.slice(0, page.limit).map(row => ({ ...row, published: Boolean(row.published),
        albumPublished: Boolean(row.albumPublished) })), hasMore: results.length > page.limit, ...(counted && counted.results[0] as { total: number }) })
    }
    if (!id || parts.length !== 2 || !isOpaqueId(id)) return missing()
    if (request.method !== 'PATCH') return problem(405, 'method_not_allowed', { Allow: 'PATCH' })
    if (url.search || request.headers.get('origin') !== url.origin) return problem(403, 'request_denied')
    const input = await readJson(request, 4096)
    if (!input || !integer(input.version, 1) || typeof input.action !== 'string' || !Object.hasOwn(actions, input.action)) return invalid()
    const action = input.action as keyof typeof actions
    const { from, to } = actions[action]
    const approving = action === 'APPROVE'
    if (!exactFields(input, approving ? ['version','action','title','alt','caption','visibility'] : ['version','action'])) return invalid()
    const title = approving ? field(input.title, 120) : null
    const alt = approving ? field(input.alt, 160) : null
    const caption = approving ? field(input.caption, 500, true) : null
    if (approving && (!title || !alt || caption === undefined || alt === 'Foto enviada por convidado'
      || (input.visibility !== 'PRIVATE' && input.visibility !== 'INVITED'))) return invalid()
    // SQL values in the transition predicate come from the fixed action table.
    const statuses = from.map(value => `'${value}'`).join(',')
    const lifecycle = approving ? activeEvent : retainedEvent
    const allowed = approving ? `AND EXISTS (SELECT 1 FROM gallery_items p JOIN gallery_media m ON p.media_id=m.id
      JOIN gallery_albums a ON p.album_id=a.id WHERE p.id=s.id AND a.system_kind='guest_uploads'
      AND a.id=s.album_id AND a.deleted_at IS NULL AND p.deleted_at IS NULL AND m.id=s.media_id AND m.state='ACTIVE')` : ''
    const statements = [
      db.prepare(`UPDATE guest_photo_submissions AS s SET status=?4,version=version+1,updated_at=?1
        WHERE id=?2 AND version=?3 AND status IN (${statuses}) AND EXISTS (
          SELECT 1 FROM events e WHERE e.id=s.event_id AND ${lifecycle}) ${allowed} RETURNING id`)
        .bind(now, id, input.version, to),
      db.prepare(`INSERT INTO guest_photo_audit(event_id,submission_id,action,actor_ref,occurred_at,result)
        SELECT s.event_id,s.id,?3,?4,?1,CASE WHEN changes()>0 THEN 'SUCCESS' ELSE 'REJECTED' END
        FROM guest_photo_submissions s JOIN events e ON e.id=s.event_id WHERE s.id=?2 AND ${retainedEvent} RETURNING result`)
        .bind(now, id, action, actor),
    ]
    if (approving) statements.push(db.prepare(`UPDATE gallery_items SET title=?2,alt=?3,caption=?4,visibility=?5 WHERE id=?1 AND
      (SELECT result FROM guest_photo_audit WHERE id=last_insert_rowid() AND submission_id=?1)='SUCCESS'`)
      .bind(id, title ?? null, alt ?? null, caption ?? null, Number(input.visibility === 'INVITED')))
    const [updated, audited] = await db.batch(statements)
    if (!audited.results.length) return missing()
    if (!updated.results.length) return problem(409, 'mutation_conflict')
    if ((action === 'DELETE' || action === 'REJECT') && env.GALLERY_MEDIA)
      await cleanupGiftMedia(new GalleryRepository(db, actor, now), env.GALLERY_MEDIA).catch(() => undefined)
    return new Response(null, { status: 204, headers: sensitiveHeaders })
  } catch { return unavailable() }
}

export async function withdrawGuestPhoto(request: Request, url: URL, env: GuestGalleryEnv) {
  if (url.search) return invalid()
  if (request.method !== 'POST') return problem(405, 'method_not_allowed', { Allow: 'POST' })
  if (request.headers.get('origin') !== url.origin) return problem(403, 'request_denied')
  if (giftProtection(url, env).mode === 'disabled') return unavailable()
  try {
    const input = await readJson(request, 3072)
    if (!input || !exactFields(input, ['receipt','challenge']) || typeof input.receipt !== 'string' || input.receipt.length > 128) return invalid()
    const now = Date.now()
    const db = env.DB
    const blocked = await checkGiftAbuse(request, url, db, env, 'gallery_withdraw', input.challenge, now)
    if (blocked) return problem(blocked, 'protection_unavailable')
    if (/^[0-9a-f]{64}$/.test(input.receipt)) {
      const hash = await tokenHash(input.receipt)
      await db.batch([
        db.prepare(`UPDATE guest_photo_submissions AS s SET status='WITHDRAWN',version=version+1,updated_at=?1
          WHERE receipt_hash=?2 AND status NOT IN ('WITHDRAWN','DELETED')
          AND EXISTS (SELECT 1 FROM events e WHERE e.id=s.event_id AND ${retainedEvent})`).bind(now, hash),
        db.prepare(`INSERT INTO guest_photo_audit(event_id,submission_id,action,occurred_at,result)
          SELECT event_id,id,'WITHDRAW',?1,'SUCCESS' FROM guest_photo_submissions WHERE receipt_hash=?2 AND changes()>0`).bind(now, hash),
      ])
    }
    // Retirement is transactional. Admin cleanup can retry the physical purge separately.
    return json({ status: 'PROCESSED' })
  } catch { return unavailable() }
}
