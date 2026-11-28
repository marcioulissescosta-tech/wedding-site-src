import { GUEST_PHOTO_BATCH, GUEST_PHOTO_QUOTA, GUEST_PHOTO_SOURCE_BYTES, GUEST_UPLOADS,
  PHOTO_CONSENT_VERSION, type GuestPhotoResult } from '../../shared/guestPhotos'
import { isOpaqueId } from '../../shared/rsvp'
import { checkGiftAbuse, giftProtection, type GiftAbuseBindings } from '../gifts/abuse'
import { cleanupGiftMedia } from '../gifts/media'
import { loopback } from '../gifts/storage'
import { json, problem } from '../public/responses'
import { readSession, sessionReceipt } from '../public/rsvp/api'
import { authorizedSession } from '../public/rsvp/repository'
import { tokenHash } from '../public/rsvp/security'
import { exactFields, readJson } from '../public/rsvp/validation'
import { guestPhotoBody, imageTypes, readGuestImage, type GuestCodecs, type GuestImageType } from './guest-image'
import type { GalleryEnv } from './public'
import { GalleryRepository } from './repository'

export interface GuestGalleryEnv extends GalleryEnv, GiftAbuseBindings { GUEST_GALLERY_LIVE_ENABLED?: string }
const denied = () => problem(404, 'invitation_unavailable')
const invalid = () => problem(400, 'invalid_input')
const unavailable = () => problem(503, 'temporarily_unavailable')
const throttled = () => problem(429, 'rate_limited', { 'Retry-After': '2' })
const auth = `WITH auth AS (${authorizedSession})`
const batchScope = `FROM auth a JOIN guest_photo_batches b ON b.invitation_id = a.id AND b.id = ?4
  JOIN json_each(b.operations) op ON op.value = ?5`
const localActor = '0'.repeat(64)
let processing = false

export function galleryUploadProtection(url: URL, env: GuestGalleryEnv) {
  return loopback(url) || env.GUEST_GALLERY_LIVE_ENABLED === 'true' ? giftProtection(url, env) : { mode: 'disabled' as const }
}

async function createBatch(request: Request, url: URL, env: GuestGalleryEnv) {
  const input = await readJson(request, 4096)
  if (!input || !exactFields(input, ['batchId','operations','consent','consentVersion','challenge'])
    || typeof input.batchId !== 'string' || !isOpaqueId(input.batchId)
    || input.consent !== true || input.consentVersion !== PHOTO_CONSENT_VERSION || !Array.isArray(input.operations)
    || input.operations.length < 1 || input.operations.length > GUEST_PHOTO_BATCH
    || new Set(input.operations).size !== input.operations.length
    || !input.operations.every((id: unknown) => typeof id === 'string' && isOpaqueId(id))) return invalid()
  const session = await readSession(request, url)
  if (!session) return denied()
  const now = Date.now(), db = env.DB
  const key = [session.context, session.hash, now, input.batchId] as const
  const operations = JSON.stringify(input.operations)
  const existing = await db.prepare(`${auth}
    SELECT b.operations,b.expires_at AS expires FROM auth a LEFT JOIN guest_photo_batches b ON b.invitation_id=a.id AND b.id=?4`)
    .bind(...key).first<{ operations: string | null; expires: number | null }>()
  if (!existing) return denied()
  if (existing.operations !== null) return existing.operations === operations && existing.expires! > now
    ? json({ batchId: input.batchId }) : problem(409, 'batch_conflict')
  const blocked = await checkGiftAbuse(request, url, db, env, 'gallery_batch', input.challenge, now)
  if (blocked) return problem(blocked, 'protection_unavailable')
  await db.batch([
    db.prepare('DELETE FROM guest_photo_batches WHERE id IN (SELECT id FROM guest_photo_batches WHERE expires_at <= ?1 ORDER BY expires_at LIMIT 25)').bind(now),
    db.prepare(`${auth} INSERT INTO guest_photo_batches(id,invitation_id,operations,consent_version,created_at,expires_at)
      SELECT ?4,a.id,?5,?6,?3,?3+1800000 FROM auth a
      WHERE (SELECT count(*) FROM guest_photo_batches b WHERE b.invitation_id=a.id AND b.expires_at>?3) < 75
      ON CONFLICT DO NOTHING`).bind(...key, operations, PHOTO_CONSENT_VERSION),
  ])
  const batch = await db.prepare(`${auth} SELECT b.operations FROM auth a JOIN guest_photo_batches b
    ON b.invitation_id=a.id AND b.id=?4 WHERE b.expires_at>?3`).bind(...key).first<{ operations: string }>()
  return batch?.operations === operations ? json({ batchId: input.batchId }, 201) : problem(409, 'batch_conflict')
}

async function putPhoto(request: Request, url: URL, env: GuestGalleryEnv, batchId: string, operationId: string, loadCodecs: () => Promise<GuestCodecs>) {
  const type = request.headers.get('content-type') ?? ''
  const length = request.headers.get('content-length')
  const encoding = request.headers.get('content-encoding')
  const discardLimit = GUEST_PHOTO_SOURCE_BYTES + 65_536
  if (!Object.hasOwn(imageTypes, type) || (encoding && encoding !== 'identity')) return problem(415, 'invalid_image')
  if (length !== null && (!/^\d{1,12}$/.test(length) || Number(length) > discardLimit)) return problem(413, 'image_too_large')
  const session = await readSession(request, url)
  if (!session) return denied()
  const db = env.DB, bucket = env.GALLERY_MEDIA
  if (!bucket) return unavailable()
  const now = Date.now()
  const authKey = [session.context, session.hash] as const
  const scoped = (at: number) => [...authKey, at, batchId, operationId] as const
  const batch = await db.prepare(`${auth} SELECT a.id AS invitationId, a.event_id AS eventId,
    s.id, s.receipt_hash AS receiptHash, (SELECT count(*) FROM guest_photo_submissions x WHERE x.invitation_id=a.id) AS total
    ${batchScope} LEFT JOIN guest_photo_submissions s ON s.batch_id=b.id AND s.operation_id=?5 AND s.invitation_id=a.id
    WHERE b.expires_at > ?3 OR s.id IS NOT NULL`)
    .bind(...scoped(now)).first<{ invitationId: string; eventId: string; id: string | null; receiptHash: string | null; total: number }>()
  if (!batch) return denied()
  const receipt = await sessionReceipt(request, url, 'guest-photo-receipt-v1', batchId + '\n' + operationId)
  if (!receipt) return denied()
  const receiptHash = await tokenHash(receipt)
  if (!batch.id && batch.total >= GUEST_PHOTO_QUOTA) return problem(409, 'gallery_quota')
  if (processing) return throttled()
  processing = true
  const lease = crypto.randomUUID()
  const scope = 'invite:' + batch.invitationId
  const stageId = crypto.randomUUID()
  const objectKey = `gallery/${stageId}.png`
  let staged = false
  let leased = false
  try {
    if (!loopback(url)) {
      const ip = request.headers.get('CF-Connecting-IP')
      if (!ip || ip.length > 45 || !env.GIFT_RATE_LIMIT) return denied()
      const key = await tokenHash('gallery-file\n' + ip + '\n' + env.GIFT_TURNSTILE_SECRET)
      if (!(await env.GIFT_RATE_LIMIT.limit({ key })).success) return throttled()
    }
    leased = Boolean(await db.prepare(`INSERT INTO guest_photo_limits(scope,window_start,attempts,operation,leased_until)
      VALUES (?1,?2,1,?3,?4) ON CONFLICT(scope) DO UPDATE SET window_start=excluded.window_start,
      attempts=CASE WHEN window_start=excluded.window_start THEN attempts+1 ELSE 1 END,
      operation=excluded.operation,leased_until=excluded.leased_until
      WHERE leased_until<=?5 AND (window_start<>excluded.window_start OR attempts<75) RETURNING scope`)
      .bind(scope, Math.floor(now / 60_000), lease, now + 120_000, now).first())
    if (!leased) return throttled()
    if (Number(length) > GUEST_PHOTO_SOURCE_BYTES) {
      // Discard a bounded near-limit body so an HTTP proxy can deliver 413 while the client is still writing.
      await guestPhotoBody(request, false, discardLimit)
      return problem(413, 'image_too_large')
    }
    if (batch.id) {
      const read = await guestPhotoBody(request, false)
      if (read === 'too_large') return problem(413, 'image_too_large')
      if (!read) return problem(400, 'invalid_image')
      const stillValid = await db.prepare(`${auth} SELECT 1 FROM auth a WHERE a.id=?4`)
        .bind(...authKey, Date.now(), batch.invitationId).first()
      return stillValid ? json({ id: batch.id, receipt: batch.receiptHash === receiptHash ? receipt : null } satisfies GuestPhotoResult) : denied()
    }
    const image = await readGuestImage(request, type as GuestImageType, await loadCodecs())
    if (image === 'too_large') return problem(413, 'image_too_large')
    if (!image) return problem(400, 'invalid_image')
    await db.prepare(`INSERT INTO gallery_media(id,event_id,object_key,bytes,width,height,created_at) VALUES (?,?,?,?,?,?,?)`)
      .bind(stageId, batch.eventId, objectKey, image.data.byteLength, image.width, image.height, Date.now()).run()
    staged = true
    await bucket.put(objectKey, image.data, { httpMetadata: { contentType: 'image/png' } })
    const id = crypto.randomUUID()
    const at = Date.now()
    const [, , , result] = await db.batch<{ id: string }>([
      db.prepare(`${auth} INSERT INTO gallery_albums(id,event_id,title,description,created_at,updated_at,system_kind)
        SELECT ?6,a.event_id,'Fotos Enviadas','',?3,?3,'guest_uploads' ${batchScope}
        WHERE b.expires_at>?3 ON CONFLICT DO NOTHING`).bind(...scoped(at), crypto.randomUUID()),
      db.prepare(`${auth} INSERT INTO gallery_items(id,event_id,album_id,title,label,caption,alt,created_at,updated_at)
        SELECT ?6,a.event_id,g.id,'Foto enviada','','','Foto enviada por convidado',?3,?3
        ${batchScope} JOIN gallery_albums g ON g.event_id=a.event_id AND g.system_kind='guest_uploads'
        JOIN guest_photo_limits l ON l.scope='invite:' || a.id AND l.operation=?7 AND l.leased_until>?3
        WHERE b.expires_at>?3 AND g.deleted_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM guest_photo_submissions s WHERE s.invitation_id=a.id AND s.batch_id=?4 AND s.operation_id=?5)
          AND (SELECT count(*) FROM guest_photo_submissions s WHERE s.invitation_id=a.id)<50`).bind(...scoped(at), id, lease),
      db.prepare('UPDATE gallery_items SET media_id=? WHERE id=?').bind(stageId, id),
      db.prepare(`INSERT INTO guest_photo_submissions(id,event_id,invitation_id,album_id,media_id,batch_id,operation_id,
        receipt_hash,consent_version,consent_at,source_bytes,created_at,updated_at)
        SELECT p.id,p.event_id,b.invitation_id,p.album_id,p.media_id,b.id,?2,?3,b.consent_version,b.created_at,?4,?5,?5
        FROM gallery_items p JOIN guest_photo_batches b ON b.id=?6 WHERE p.id=?1 RETURNING id`)
        .bind(id, operationId, receiptHash, image.sourceBytes, at, batchId),
    ])
    if (!result.results.length) {
      const current = await db.prepare(`${auth} SELECT (SELECT count(*) FROM guest_photo_submissions s WHERE s.invitation_id=a.id) AS total
        ${batchScope} WHERE b.expires_at>?3`).bind(...scoped(Date.now())).first<{ total: number }>()
      return !current ? denied() : current.total >= GUEST_PHOTO_QUOTA ? problem(409, 'gallery_quota') : problem(409, 'batch_conflict')
    }
    staged = false
    return json({ id, receipt } satisfies GuestPhotoResult, 201)
  } finally {
    processing = false
    if (leased) await db.prepare('UPDATE guest_photo_limits SET operation=NULL,leased_until=0 WHERE scope=? AND operation=?')
      .bind(scope, lease).run().catch(() => undefined)
    if (staged) {
      await db.prepare("UPDATE gallery_media SET state='RETIRED' WHERE id=? AND state='STAGED'").bind(stageId).run().catch(() => undefined)
      await cleanupGiftMedia(new GalleryRepository(db, localActor, Date.now()), bucket).catch(() => undefined)
    }
  }
}

export async function guestGalleryUpload(request: Request, url: URL, env: GuestGalleryEnv,
  loadCodecs: () => Promise<GuestCodecs> = async () => (await import('./guest-codecs')).guestCodecs) {
  if (url.search) return invalid()
  if (galleryUploadProtection(url, env).mode === 'disabled') return unavailable()
  if (url.pathname === GUEST_UPLOADS + '/protection')
    return request.method === 'GET' ? json(galleryUploadProtection(url, env)) : problem(405, 'method_not_allowed', { Allow: 'GET' })
  if (request.headers.get('origin') !== url.origin) return problem(403, 'request_denied')
  try {
    if (url.pathname === GUEST_UPLOADS)
      return request.method === 'POST' ? await createBatch(request, url, env) : problem(405, 'method_not_allowed', { Allow: 'POST' })
    const [batch, op, ...extra] = url.pathname.slice(GUEST_UPLOADS.length + 1).split('/')
    if (!op || !isOpaqueId(batch) || !isOpaqueId(op) || extra.length) return denied()
    return request.method === 'PUT' ? await putPhoto(request, url, env, batch, op, loadCodecs) : problem(405, 'method_not_allowed', { Allow: 'PUT' })
  } catch { return unavailable() }
}
