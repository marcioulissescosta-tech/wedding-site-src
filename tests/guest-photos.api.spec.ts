import { expect, test } from '@playwright/test'
import { GUEST_UPLOADS, GUEST_WITHDRAW, PHOTO_CONSENT_VERSION, type GuestPhotoResult } from '../shared/guestPhotos'
import { INVITED_GALLERY_API } from '../shared/gallery'
import { RSVP_CONTEXT_HEADER } from '../shared/rsvp'
import { abstractImage, imageWidth, imageHeight } from '../scripts/demo/image'
import { fixtureGiftBucket, HOUR, seedGroup } from '../scripts/rsvp-fixtures'
import { checksum } from '../worker/gifts/png'
import { databaseRuntime, sessionHeaders } from './rsvp-fixtures'
import { guestGalleryUpload } from '../worker/gallery/guest-upload'
import { inviteHmac, tokenHash } from '../worker/public/rsvp/security'

const origin = 'http://127.0.0.1:4173'
const source = new Uint8Array(abstractImage(2))
const ids = (count: number) => Array.from({ length: count }, () => crypto.randomUUID())

function pngWithMetadata(size: number, tag = 'tEXt') {
  const result = new Uint8Array(size)
  const start = 33, length = size - source.length - 12
  const view = new DataView(result.buffer)
  result.set(source.subarray(0, start))
  view.setUint32(start, length)
  result.set(new TextEncoder().encode(tag + 'GPS-fixture'), start + 4)
  view.setUint32(start + 8 + length, checksum(result.subarray(start + 4, start + 8 + length)))
  result.set(source.subarray(start), start + 12 + length)
  return result
}

test('validates real JPEG, PNG and WebP originals and keeps submitted assets private', async ({ page }) => {
  const runtime = databaseRuntime()
  try {
    const db = await runtime.getD1Database('DB')
    const group = await seedGroup(db, 'Envio fictício após RSVP', { deadline: Date.now() - HOUR })
    const outside = await seedGroup(db, 'Outro evento de fotos')
    const guest = await sessionHeaders(group.token)
    const other = await sessionHeaders(outside.token)
    const batch = crypto.randomUUID(), operations = ids(10)
    const plan = { batchId: batch, operations, consent: true, consentVersion: PHOTO_CONSENT_VERSION, challenge: null }
    const create = (body = plan, headers: HeadersInit = guest) => fetch(origin + GUEST_UPLOADS, { method: 'POST',
      headers: { ...headers, Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const send = (index: number, body: Uint8Array<ArrayBuffer>, type = 'image/png', headers: HeadersInit = guest) =>
      fetch(`${origin}${GUEST_UPLOADS}/${batch}/${operations[index]}`, { method: 'PUT', headers: { ...headers, Origin: origin, 'Content-Type': type }, body })
    expect((await create({ ...plan, consent: false })).status).toBe(400)
    expect((await create({ ...plan, operations: ids(11) })).status).toBe(400)
    expect((await create(plan, {})).status).toBe(404)
    expect((await create()).status).toBe(201)
    expect((await send(0, source, 'image/png', other)).status).toBe(404)
    await page.goto('/')
    const encoded = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 32; canvas.height = 32
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#2d681b'; ctx.fillRect(0, 0, 32, 32)
      return ['image/jpeg', 'image/webp'].map(type => canvas.toDataURL(type))
    })
    const jpeg = Uint8Array.from(Buffer.from(encoded[0].split(',')[1], 'base64'))
    const metadata = new TextEncoder().encode('Exif\0\0GPS-fixture')
    const decoratedJpeg = new Uint8Array(jpeg.length + metadata.length + 4)
    decoratedJpeg.set(jpeg.subarray(0, 2))
    decoratedJpeg.set([255, 225, 0, metadata.length + 2], 2)
    decoratedJpeg.set(metadata, 6)
    decoratedJpeg.set(jpeg.subarray(2), 6 + metadata.length)
    const webp = Uint8Array.from(Buffer.from(encoded[1].split(',')[1], 'base64'))
    expect(encoded[1]).toMatch(/^data:image\/webp/)
    const sessionRow = await db.prepare('SELECT session_hash AS hash FROM invitation_sessions WHERE context=?')
      .bind(guest[RSVP_CONTEXT_HEADER]).first<{ hash: string }>()
    for (const [index, bytes, type] of [
      [0, decoratedJpeg, 'image/jpeg'], [1, webp, 'image/webp'], [2, pngWithMetadata(15_000_000), 'image/png'],
    ] as const) {
      const accepted = await send(index, bytes, type)
      expect(accepted.status).toBe(201)
      expect(accepted.headers.get('cache-control')).toBe('private, no-store')
      const result = await accepted.json() as GuestPhotoResult
      expect(result.receipt).toMatch(/^[a-f0-9]{64}$/)
      const dbOnly = await inviteHmac(sessionRow!.hash, 'guest-photo-receipt-v1', batch + '\n' + operations[index])
      expect(dbOnly === result.receipt).toBe(false)
      const stored = await db.prepare('SELECT receipt_hash AS hash FROM guest_photo_submissions WHERE id=?').bind(result.id).first<{ hash: string }>()
      expect(stored?.hash === await tokenHash(result.receipt!)).toBe(true)
      const replay = await send(index, bytes, type)
      expect(replay.status, 'retry de foto ' + index).toBe(200)
      expect(await replay.json()).toEqual(result)
      const media = await db.prepare(`SELECT m.id,m.object_key AS key FROM gallery_items p JOIN gallery_media m ON m.id=p.media_id WHERE p.id=?`)
        .bind(result.id).first<{ id: string; key: string }>()
      const bucket = await fixtureGiftBucket(runtime, 'GALLERY_MEDIA')
      const asset = await bucket.get(media!.key)
      const safe = Buffer.from(await new Response(asset!.body).arrayBuffer())
      expect(safe.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
      expect(safe.includes('GPS-fixture')).toBe(false)
      for (const path of ['/api/gallery', INVITED_GALLERY_API])
        expect((await fetch(origin + path + '/media/' + media!.id, { headers: guest })).status).toBe(404)
    }
    expect((await send(3, pngWithMetadata(15_000_001))).status).toBe(413)
    expect((await send(3, source, 'image/jpeg')).status).toBe(400)
    expect((await send(3, Uint8Array.of(80, 75, 3, 4), 'image/jpeg')).status).toBe(400)
    expect((await send(3, jpeg.slice(0, -2), 'image/jpeg')).status).toBe(400)
    expect((await send(3, pngWithMetadata(source.length + 80, 'acTL'))).status).toBe(400)
    const wide = source.slice()
    const header = new DataView(wide.buffer)
    header.setUint32(16, 6000)
    header.setUint32(29, checksum(wide.subarray(12, 29)))
    expect((await send(3, wide)).status).toBe(400)
    const polyglot = new Uint8Array(jpeg.length + 4)
    polyglot.set(jpeg); polyglot.set([80,75,3,4], jpeg.length)
    expect((await send(3, polyglot, 'image/jpeg')).status).toBe(400)
    const changed = await db.prepare('SELECT count(*) AS count FROM guest_photo_submissions WHERE invitation_id=?').bind(group.invitationId).first()
    expect(changed).toEqual({ count: 3 })
    const replayFromOtherSession = await send(0, decoratedJpeg, 'image/jpeg', await sessionHeaders(group.token))
    expect(await replayFromOtherSession.json()).toMatchObject({ receipt: null })
    await db.prepare('UPDATE invitation_sessions SET expires_at=1 WHERE context=?').bind(guest[RSVP_CONTEXT_HEADER]).run()
    expect((await send(3, source)).status).toBe(404)
  } finally { await runtime.dispose() }
})

test('enforces the fiftieth historical submission across sessions and recovers a failed attachment', async () => {
  const runtime = databaseRuntime()
  try {
    const db = await runtime.getD1Database('DB')
    const group = await seedGroup(db, 'Cota fictícia')
    const a = await sessionHeaders(group.token), b = await sessionHeaders(group.token)
    async function prepare() {
      const batch = crypto.randomUUID(), operations = ids(10)
      const response = await fetch(origin + GUEST_UPLOADS, { method: 'POST', headers: { ...a, Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ batchId: batch, operations, consent: true, consentVersion: PHOTO_CONSENT_VERSION, challenge: null }) })
      expect(response.status).toBe(201)
      return (index: number, headers = a) => fetch(`${origin}${GUEST_UPLOADS}/${batch}/${operations[index]}`, {
        method: 'PUT', body: source, headers: { ...headers, Origin: origin, 'Content-Type': 'image/png' },
      })
    }
    const first = await prepare()
    await db.prepare("CREATE TRIGGER test_guest_attach BEFORE INSERT ON guest_photo_submissions BEGIN SELECT RAISE(ABORT,'test'); END").run()
    try { expect((await first(0)).status).toBe(503) }
    finally { await db.prepare('DROP TRIGGER test_guest_attach').run() }
    expect(await db.prepare("SELECT count(*) AS count FROM gallery_items WHERE event_id=?").bind(group.eventId).first()).toEqual({ count: 0 })
    expect(await db.prepare("SELECT state FROM gallery_media WHERE event_id=?").bind(group.eventId).first()).toEqual({ state: 'PURGED' })
    const loaded = await first(0)
    expect(loaded.status).toBe(201)
    const receipt = (await loaded.json() as GuestPhotoResult).receipt
    const withdraw = (value: string | null, referer = origin) => fetch(origin + GUEST_WITHDRAW, { method: 'POST',
      headers: { Origin: referer, 'Content-Type': 'application/json' }, body: JSON.stringify({ receipt: value, challenge: null }) })
    expect((await withdraw(receipt, 'https://invalid.example')).status).toBe(403)
    for (const value of [receipt, receipt, 'invalid']) expect(await (await withdraw(value)).json()).toEqual({ status: 'PROCESSED' })
    expect(await db.prepare("SELECT status FROM guest_photo_submissions WHERE invitation_id=?").bind(group.invitationId).first()).toEqual({ status: 'WITHDRAWN' })
    const senders = [first, await prepare(), await prepare(), await prepare(), await prepare(), await prepare()]
    for (let index = 1; index < 49; index++) expect((await senders[Math.floor(index / 10)](index % 10)).status).toBe(201)
    const results = await Promise.all([senders[4](9, a), senders[5](0, b)])
    expect(results.filter(result => result.status === 201)).toHaveLength(1)
    expect((await senders[5](1, b)).status).toBe(409)
    expect(await db.prepare("SELECT count(*) AS count FROM guest_photo_submissions WHERE invitation_id=?").bind(group.invitationId).first()).toEqual({ count: 50 })
    expect(await db.prepare("SELECT count(*) AS count FROM gallery_albums WHERE system_kind='guest_uploads' AND event_id=?").bind(group.eventId).first()).toEqual({ count: 1 })
  } finally { await runtime.dispose() }
})

test('reconciles a failed bucket write and an interrupted upload without losing accepted photos', async () => {
  const runtime = databaseRuntime()
  try {
    const db = await runtime.getD1Database('DB')
    const bucket = await fixtureGiftBucket(runtime, 'GALLERY_MEDIA')
    const group = await seedGroup(db, 'Reconciliação fictícia')
    const headers = await sessionHeaders(group.token)
    const batchId = crypto.randomUUID(), operations = ids(2)
    const dispatch = (path: string, method: string, body: BodyInit, type: string, fail = false) => {
      const url = new URL(path, origin)
      return guestGalleryUpload(new Request(url, { method, headers: { ...headers, Origin: origin, 'Content-Type': type }, body }), url, {
        DB: db,
        GALLERY_MEDIA: fail ? { get: bucket.get.bind(bucket), delete: bucket.delete.bind(bucket), async put(key, bytes) {
          await bucket.put(key, bytes)
          throw new Error('synthetic lost R2 acknowledgement')
        } } : bucket,
      }, async () => ({
        async decode() { return { width: imageWidth, height: imageHeight, data: new Uint8ClampedArray(imageWidth * imageHeight * 4) } },
        async encode() { return source.buffer },
      }))
    }
    expect((await dispatch(GUEST_UPLOADS, 'POST', JSON.stringify({ batchId, operations, consent: true,
      consentVersion: PHOTO_CONSENT_VERSION, challenge: null }), 'application/json')).status).toBe(201)
    const path = GUEST_UPLOADS + '/' + batchId + '/' + operations[0]
    expect((await dispatch(path, 'PUT', source, 'image/png', true)).status).toBe(503)
    const retired = await db.prepare('SELECT state,object_key AS key FROM gallery_media WHERE event_id=?').bind(group.eventId).first<{ state: string; key: string }>()
    expect(retired?.state).toBe('PURGED')
    expect(await bucket.head(retired!.key)).toBeNull()
    expect((await dispatch(path, 'PUT', source, 'image/png')).status).toBe(201)
    const stage = crypto.randomUUID(), staleKey = 'gallery/' + stage + '.png'
    await db.prepare('INSERT INTO gallery_media(id,event_id,object_key,bytes,width,height,created_at) VALUES (?,?,?,?,?,?,?)')
      .bind(stage, group.eventId, staleKey, source.length, imageWidth, imageHeight, Date.now() - 2 * HOUR).run()
    await bucket.put(staleKey, source.buffer)
    const { GalleryRepository } = await import('../worker/gallery/repository')
    const { cleanupGiftMedia } = await import('../worker/gifts/media')
    expect((await cleanupGiftMedia(new GalleryRepository(db, '0'.repeat(64), Date.now()), bucket)).deleted).toBeGreaterThan(0)
    expect(await bucket.head(staleKey)).toBeNull()
    expect((await dispatch(path, 'PUT', source, 'image/png')).status).toBe(200)
  } finally { await runtime.dispose() }
})
