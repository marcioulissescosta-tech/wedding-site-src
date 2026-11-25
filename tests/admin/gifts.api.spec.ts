import { expect, test } from '@playwright/test'
import { ACCESS_ASSERTION_HEADER } from '../../shared/admin'
import { ADMIN_GIFTS_API, GIFTS_API, PIX_CONFIRMATION, type AdminGift, type GiftDetail, type GiftContributionRow, type PixAdmin, type GiftAuditRow } from '../../shared/gifts'
import { adminGiftApi } from '../../worker/gifts/admin'
import { createPublicWorker } from '../../worker/public/index'
import type { GiftBucket, GiftDatabase } from '../../worker/gifts/storage'
import { createFixtureRuntime, fixtureGiftBucket } from '../../scripts/rsvp-fixtures'
import { call, fixture, runtime } from './helpers'
import { testPng } from '../../scripts/png-fixture'
import { sessionHeaders } from '../rsvp-fixtures'

const fields = { title: 'Presente para integração', description: 'Descrição fictícia', suggestedCents: 18001, sortOrder: 1 }
const local = () => createFixtureRuntime(process.env.ADMIN_TEST_STATE!)

async function newGift(eventId: string, title = fields.title) {
  const response = await call('/gifts', { method: 'POST', body: { ...fields, title, eventId } })
  expect(response.status).toBe(201)
  return ((await response.json()) as { id: string }).id
}

async function listing(id: string) {
  const { items } = await (await call('/gifts')).json() as { items: AdminGift[] }
  const result = items.find(item => item.id === id)
  expect(result).toBeDefined()
  return result!
}

async function publicRequest(db: GiftDatabase, bucket: GiftBucket, group: string, suffix: string, body?: object, invited = true) {
  const origin = runtime().bindings.PUBLIC_ORIGIN!
  const url = new URL(`${GIFTS_API}${suffix}`, origin)
  const worker = createPublicWorker()
  const dispatch = (request: Request) => worker.fetch(request, { DB: db, GIFT_MEDIA: bucket, ASSETS: { fetch } })
  const auth = invited ? await sessionHeaders(fixture(group).token, origin, dispatch) : undefined
  return dispatch(new Request(url, { method: body ? 'POST' : 'GET', headers: { ...auth, ...body && { Origin: origin, 'Content-Type': 'application/json' } },
    body: body ? JSON.stringify(body) : undefined }))
}

function upload(id: string, version: number, image: Uint8Array, headers?: Record<string, string>) {
  const { origin, credentials } = runtime()
  return fetch(`${origin}${ADMIN_GIFTS_API}/${id}/image`, { method: 'PUT', body: new Uint8Array(image), headers: {
    Origin: origin, [ACCESS_ASSERTION_HEADER]: credentials.valid, 'Content-Type': 'image/png', 'If-Match': String(version), 'X-Gift-Alt': 'Figura%20de%20teste', ...headers,
  } })
}

test('isolates writes, creates and edits gifts, protects R2 images and archives without erasing declarations', async () => {
  expect((await call('/gifts', { method: 'POST', body: {}, jwt: null })).status).toBe(403)
  expect((await call('/gifts/pix/fixture-invalid/proposal', { method: 'POST', body: {}, jwt: null })).status).toBe(403)
  const id = await newGift(fixture('giftCatalogue').eventId)
  expect((await upload(id, 1, testPng(), { [ACCESS_ASSERTION_HEADER]: '' })).status).toBe(403)
  expect((await call(`/gifts/${id}`, { method: 'PATCH', origin: 'https://outside.example.invalid', body: { ...fields, version: 1 } })).status).toBe(403)
  const update = { ...fields, title: 'Presente editado', suggestedCents: 18009, version: 1 }
  expect((await call(`/gifts/${id}`, { method: 'PATCH', body: update })).status).toBe(204)
  expect((await call(`/gifts/${id}`, { method: 'PATCH', body: update })).status).toBe(409)
  expect((await listing(id)).suggestedCents).toBe(18009)
  expect((await upload(id, 2, new TextEncoder().encode('fake PNG'))).status).toBe(400)
  expect((await upload(id, 2, testPng(), { 'X-Gift-Alt': '' })).status).toBe(400)
  const env = local()
  try {
    const db = await env.getD1Database('DB')
    const bucket = await fixtureGiftBucket(env)
    expect((await publicRequest(db, bucket, 'giftCatalogue', `/${id}`)).status).toBe(404)
    expect((await upload(id, 2, testPng())).status).toBe(204)
    const firstImage = (await listing(id)).mediaId!
    const preview = await call(`/gifts/${id}/image`)
    expect(preview.status).toBe(200)
    expect(preview.headers.get('cache-control')).toBe('private, no-store')
    expect(Buffer.from(await preview.arrayBuffer()).includes('Synthetic metadata')).toBe(false)
    expect((await publicRequest(db, bucket, 'giftCatalogue', `/media/${firstImage}`)).status).toBe(404)
    expect((await call(`/gifts/${id}/publication`, { method: 'POST', body: { version: 3, published: true } })).status).toBe(204)
    const publishedImage = await publicRequest(db, bucket, 'giftCatalogue', `/media/${firstImage}`)
    expect(publishedImage.status).toBe(200)
    expect((await publicRequest(db, bucket, 'giftCatalogue', `/media/${firstImage}`, undefined, false)).status).toBe(404)
    expect((await publicRequest(db, bucket, 'giftPix', `/media/${firstImage}`)).status).toBe(404)
    expect(publishedImage.headers.get('cache-control')).toBe('no-store')
    await publishedImage.arrayBuffer()
    const declaration = await publicRequest(db, bucket, 'giftCatalogue', `/${id}/contributions`, { name: 'Remetente sintético da integração', challenge: null, operationId: crypto.randomUUID() })
    expect(declaration.status).toBe(201)
    expect((await upload(id, 4, testPng())).status).toBe(204)
    const replaced = await listing(id)
    expect(replaced.published).toBe(0)
    expect(replaced.mediaId !== firstImage).toBe(true)
    expect((await publicRequest(db, bucket, 'giftCatalogue', `/media/${firstImage}`)).status).toBe(404)
    expect(await bucket.head(`gifts/${firstImage}.png`)).toBeNull()
    expect((await call(`/gifts/${id}/publication`, { method: 'POST', body: { version: 5, published: true } })).status).toBe(204)
    expect((await call(`/gifts/${id}/publication`, { method: 'POST', body: { version: 6, published: false } })).status).toBe(204)
    expect((await publicRequest(db, bucket, 'giftCatalogue', `/media/${replaced.mediaId}`)).status).toBe(404)
    expect((await call(`/gifts/${id}/image`, { method: 'DELETE', body: { version: 7 } })).status).toBe(204)
    expect(await bucket.head(`gifts/${replaced.mediaId}.png`)).toBeNull()
    expect((await call(`/gifts/${id}/archive`, { method: 'POST', body: { version: 8 } })).status).toBe(204)
    expect((await publicRequest(db, bucket, 'giftCatalogue', `/${id}`)).status).toBe(404)
    const rows = await (await call(`/gifts/contributions?giftId=${id}&mode=FREE`)).json() as { items: GiftContributionRow[] }
    expect(rows.items).toMatchObject([{ senderName: 'Remetente sintético da integração', status: 'DECLARED' }])
    expect((await call(`/gifts/contributions?giftId=${id}`, { jwt: null })).status).toBe(403)
    const audit = await (await call('/gifts/audit?limit=50')).json() as { items: GiftAuditRow[] }
    expect(audit.items.map(row => row.action)).toEqual(expect.arrayContaining(['GIFT_CREATE', 'GIFT_UPDATE', 'IMAGE_ATTACH', 'IMAGE_PURGE', 'GIFT_UNPUBLISH', 'GIFT_ARCHIVE']))
  } finally { await env.dispose() }
})

test('only publishes approved Pix after a different recent identity re-enters the key', async () => {
  const event = fixture('giftPix').eventId
  const base = `/gifts/pix/${event}`
  const second = runtime().credentials.second
  const key = crypto.randomUUID()
  const data = { version: 0, key, receiver: 'Recebedor Síntese', city: 'Cidade teste', published: true, confirmation: PIX_CONFIRMATION }
  expect((await call(`${base}/proposal`, { method: 'POST', body: { ...data, key: 'invalid' } })).status).toBe(400)
  expect((await call(`${base}/proposal`, { method: 'POST', body: { ...data, confirmation: '' } })).status).toBe(400)
  expect((await call(`${base}/proposal`, { method: 'POST', body: data })).status).toBe(204)
  const settings = await (await call(base)).text()
  expect(settings.includes(key)).toBe(false)
  const pending = JSON.parse(settings) as PixAdmin
  expect(pending.current).toBeNull()
  const body = { key, proposalId: pending.proposal!.id, confirmation: PIX_CONFIRMATION }
  expect((await call(`${base}/approval`, { method: 'POST', body })).status).toBe(409)
  expect((await call(`${base}/approval`, { method: 'POST', body, jwt: runtime().credentials.sameAccount })).status).toBe(409)
  expect((await call(`${base}/approval`, { method: 'POST', body, jwt: runtime().credentials.staleSecond })).status).toBe(403)
  expect((await call(`${base}/approval`, { method: 'POST', body: { ...body, key: crypto.randomUUID() }, jwt: second })).status).toBe(409)
  expect((await call(`${base}/approval`, { method: 'POST', body, jwt: second })).status).toBe(204)
  expect((await call(`${base}/approval`, { method: 'POST', body, jwt: second })).status).toBe(409)
  const id = await newGift(event, 'Presente de verificação Pix')
  expect((await call(`/gifts/${id}/publication`, { method: 'POST', body: { version: 1, published: true } })).status).toBe(204)
  const env = local()
  try {
    const db = await env.getD1Database('DB')
    const bucket = await fixtureGiftBucket(env)
    const result = await (await publicRequest(db, bucket, 'giftPix', `/${id}`)).json() as GiftDetail
    expect(result.pix?.key === key && result.pix.copyCode.includes(key)).toBe(true)
    expect(result.pix?.testOnly).toBe(true)
    expect(result.pix?.receiver).toBe('RECEBEDOR SINTESE')
    const { items } = await (await call('/gifts/audit?limit=50')).json() as { items: GiftAuditRow[] }
    const relevant = items.filter(row => row.targetId === body.proposalId)
    expect(relevant.some(row => row.action === 'PIX_APPROVE' && row.result === 'SUCCESS')).toBe(true)
    expect(new Set(relevant.filter(row => row.result === 'SUCCESS').map(row => row.actor)).size).toBe(2)
    expect(JSON.stringify(relevant).includes(key)).toBe(false)
  } finally { await env.dispose() }
})

test('fails safely on R2 and D1 partial failures and cleans unattached objects', async () => {
  const id = await newGift(fixture('giftFailure').eventId, 'Presente para falha sintética')
  const env = local()
  try {
    const db = await env.getD1Database('DB')
    const bucket = await fixtureGiftBucket(env)
    const url = new URL(`${ADMIN_GIFTS_API}/${id}/image`, runtime().origin)
    const req = () => new Request(url, { method: 'PUT', body: new Uint8Array(testPng()), headers: {
      Origin: url.origin, 'Content-Type': 'image/png', 'If-Match': '1', 'X-Gift-Alt': 'Figura%20ficticia',
    } })
    const actor = { actor: 'a'.repeat(64), account: 'b'.repeat(64), issuedAt: Date.now() }
    const r2Failure: GiftBucket = {
      get: key => bucket.get(key), delete: key => bucket.delete(key),
      async put(key, data, options) { await bucket.put(key, data, options); throw new Error('Synthetic R2 acknowledgement failure') },
    }
    expect((await adminGiftApi(req(), url, { DB: db, GIFT_MEDIA: r2Failure }, actor)).status).toBe(503)
    let fail = true
    const d1Failure: GiftDatabase = {
      prepare: sql => db.prepare(sql), async batch(statements) {
        if (fail) { fail = false; throw new Error('Synthetic D1 write failure') }
        return db.batch(statements)
      },
    }
    expect((await adminGiftApi(req(), url, { DB: d1Failure, GIFT_MEDIA: bucket }, actor)).status).toBe(503)
    const gift = await listing(id)
    expect(gift.mediaId).toBeNull()
    expect(gift.version).toBe(1)
    const { results } = await db.prepare('SELECT object_key, state FROM gift_media WHERE event_id = ?').bind(gift.eventId).all()
    const assets = results as { object_key: string; state: string }[]
    expect(assets).toHaveLength(2)
    for (const asset of assets) { expect(asset.state).toBe('PURGED'); expect(await bucket.head(asset.object_key)).toBeNull() }
  } finally { await env.dispose() }
})
