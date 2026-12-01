import { expect, test } from '@playwright/test'
import { ACCESS_ASSERTION_HEADER } from '../../shared/admin'
import { ADMIN_GIFTS_API, GIFTS_API, PIX_CONFIRMATION, type AdminCatalog, type AdminGift, type GiftDetail, type GiftContributionRow, type PixAdmin, type GiftAuditRow } from '../../shared/gifts'
import { adminGiftApi } from '../../worker/gifts/admin'
import { ItemPixRepository } from '../../worker/gifts/item-pix'
import { simulationCode } from '../../worker/gifts/pix'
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

test('paginates and filters the protected catalog without disclosing financial material', async () => {
  const prefix = 'Item de consulta ' + crypto.randomUUID().slice(0, 8)
  const event = fixture('giftCatalogue').eventId
  const first = await newGift(event, prefix + ' A')
  const second = await newGift(event, prefix + ' B')
  const route = '/gifts/catalog?q=' + encodeURIComponent(prefix.toUpperCase())
  expect((await call(route, { jwt: null })).status).toBe(403)
  expect((await call('/gifts/' + first, { jwt: null })).status).toBe(403)
  expect((await call(route + '&published=2')).status).toBe(400)
  const response = await call(route + '&limit=1')
  expect(response.status).toBe(200)
  expect(response.headers.get('cache-control')).toBe('private, no-store')
  const page = await response.json() as AdminCatalog
  expect(page).toMatchObject({ total: 2, hasMore: true })
  expect(page.items[0]).toMatchObject({ pixState: null, messageCount: 0 })
  for (const key of ['payload', 'bankUrl', 'fingerprint', 'receiver']) expect(page.items[0]).not.toHaveProperty(key)
  const next = await (await call(route + '&limit=1&offset=1')).json() as AdminCatalog
  expect(next.hasMore).toBe(false)
  expect(next.counts).toEqual(page.counts)
  expect(next.metrics).toEqual(page.metrics)
  expect(new Set([page.items[0].id, next.items[0].id])).toEqual(new Set([first, second]))
  expect((await call('/gifts/' + first + '/publication', { method: 'POST', body: { version: 1, published: true } })).status).toBe(204)
  expect(await (await call(route + '&published=1')).json()).toMatchObject({ total: 1, items: [{ id: first }] })
  expect(await (await call(route + '&published=0')).json()).toMatchObject({ total: 1, items: [{ id: second }] })
  expect((await call('/gifts/' + second + '/archive', { method: 'POST', body: { version: 1 } })).status).toBe(204)
  expect((await call('/gifts/' + second)).status).toBe(404)
  expect(await (await call(route)).json()).toMatchObject({ total: 1, items: [{ id: first }] })
})

test('moves catalog positions atomically, rejecting stale and cross-event references', async () => {
  const prefix = 'Ordem sintética ' + crypto.randomUUID().slice(0, 8)
  const eventId = fixture('giftCatalogue').eventId
  const a = await newGift(eventId, prefix + ' A')
  const b = await newGift(eventId, prefix + ' B')
  const foreign = await newGift(fixture('giftPix').eventId, 'Referência externa ' + crypto.randomUUID().slice(0, 8))
  const path = '/gifts/' + a + '/position'
  const body = { version: 1, referenceId: b, referenceVersion: 1, position: 'after' }
  expect((await call(path, { method: 'PATCH', body, jwt: null })).status).toBe(403)
  expect((await call(path, { method: 'PATCH', body: { ...body, referenceId: a } })).status).toBe(400)
  expect((await call(path, { method: 'PATCH', body: { ...body, referenceId: foreign } })).status).toBe(409)
  const concurrent = await Promise.all([call(path, { method: 'PATCH', body }), call(path, { method: 'PATCH', body })])
  expect(concurrent.map(result => result.status).sort()).toEqual([204, 409])
  const catalog = await (await call('/gifts/catalog?q=' + encodeURIComponent(prefix))).json() as AdminCatalog
  expect(catalog.items.map(gift => gift.id)).toEqual([b, a])
  expect(catalog.items.every(gift => gift.suggestedCents === fields.suggestedCents && gift.pixState === null)).toBe(true)
})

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
    expect(publishedImage.headers.get('cache-control')).toBe('private, no-store')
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
    expect((await listing(id)).declarationCount).toBe(1)
    expect((await call(`/gifts/contributions?giftId=${id}`, { jwt: null })).status).toBe(403)
    const audit = await (await call('/gifts/audit?limit=50')).json() as { items: GiftAuditRow[] }
    expect(audit.items.map(row => row.action)).toEqual(expect.arrayContaining(['GIFT_CREATE', 'GIFT_UPDATE', 'IMAGE_ATTACH', 'IMAGE_PURGE', 'GIFT_UNPUBLISH', 'GIFT_ARCHIVE']))
  } finally { await env.dispose() }
})

test('publishes individual Pix with two recent identities and atomically suspends changed prices', async () => {
  const event = fixture('giftPix').eventId
  const id = await newGift(event, 'Presente de teste Pix A')
  const other = await newGift(event, 'Presente de teste Pix B')
  const base = `/gifts/${id}/pix`
  const second = runtime().credentials.second
  const payload = 'DEMO-INTEGRACAO-A'
  const data = { version: 0, kind: 'SIMULATION', receiver: 'RECEBEDOR FICTICIO', payload,
    bankUrl: null, qrPayload: null, confirmation: PIX_CONFIRMATION }
  for (const gift of [id, other]) {
    expect((await call(`/gifts/${gift}/publication`, { method: 'POST', body: { version: 1, published: true } })).status).toBe(204)
  }
  const env = local()
  try {
    const db = await env.getD1Database('DB')
    const bucket = await fixtureGiftBucket(env)
    const detail = async (gift: string) => await (await publicRequest(db, bucket, 'giftPix', `/${gift}`)).json() as GiftDetail
    const otherBase = `/gifts/${other}/pix`
    await db.prepare(`INSERT INTO gift_pix(event_id,key_uuid,receiver,city,published,test_only,version,updated_at)
      VALUES (?, ?, 'LEGADO FICTICIO', 'TESTE', 1, 1, 1, ?)`).bind(event, '!'.repeat(36), Date.now()).run()
    expect((await detail(id)).pix).toBeNull()
    expect((await call(`/gifts/pix/${event}`)).status).toBe(404)
    expect((await call(base, { jwt: null })).status).toBe(403)
    expect((await call(base + '/proposal', { method: 'POST', body: { ...data, qrPayload: 'DEMO-DIVERGENTE' } })).status).toBe(400)
    expect((await call(base + '/proposal', { method: 'POST', body: { ...data, payload: 'invalid' } })).status).toBe(422)
    const bank = 'payments.example.invalid'
    const bankMaterial = { ...data, kind: 'BANK_LINK_WITH_VERIFIABLE_QR', bankUrl: 'https://' + bank + '/fixture', payload: '' }
    async function bankRequest(body: Record<string, unknown>) {
      const now = Date.now()
      const repo = new ItemPixRepository(db, { actor: 'd'.repeat(64), account: 'e'.repeat(64), issuedAt: now }, now)
      return repo.mutate(await listing(id), 'proposal', body, new URL('https://admin.example.invalid'),
        { GIFTS_PIX_BANK_HOSTS: bank })
    }
    expect((await bankRequest({ ...bankMaterial, bankUrl: 'http://' + bank + '/fixture' })).status).toBe(400)
    const unverified = await bankRequest(bankMaterial)
    expect(unverified.status).toBe(422)
    expect(await unverified.json()).toEqual({ error: 'pix_bank_verification_pending' })
    // An imported artifact reserved for another gift cannot be reused, even at the same price.
    const foreignMaterial = crypto.randomUUID()
    const now = Date.now()
    await db.prepare(`INSERT INTO gift_item_pix(id,event_id,gift_id,version,cents,kind,test_only,receiver,payload,fingerprint,
      proposer,proposer_actor,created_at,expires_at,updated_at)
      VALUES (?,?,?,1,?,'SIMULATION',1,?,?,?,?,?,?,?,?)`).bind(foreignMaterial, event, other, fields.suggestedCents,
      data.receiver, simulationCode(id, fields.suggestedCents, payload), 'a'.repeat(64), 'b'.repeat(64), 'c'.repeat(64),
      now, now + 900_000, now).run()
    try {
      expect((await call(base + '/proposal', { method: 'POST', body: data })).status).toBe(409)
    } finally {
      await db.prepare('DELETE FROM gift_item_pix WHERE id = ?').bind(foreignMaterial).run()
    }
    const proposed = await Promise.all([call(base + '/proposal', { method: 'POST', body: data }),
      call(base + '/proposal', { method: 'POST', body: data })])
    expect(proposed.map(result => result.status).sort()).toEqual([204, 409])
    const settings = await (await call(base)).text()
    expect(settings).not.toContain(payload)
    const pending = JSON.parse(settings) as PixAdmin
    expect(pending.current).toBeNull()
    expect((await call(base + '/qr?version=1')).status).toBe(404)
    expect((await detail(id)).pix).toBeNull()
    const approval = { payload, proposalId: pending.proposal!.id, version: pending.version, confirmation: PIX_CONFIRMATION }
    const atExpiry = pending.proposal!.expiresAt
    const simulatedIdentity = { actor: 'd'.repeat(64), account: 'e'.repeat(64), issuedAt: atExpiry }
    const expiring = new ItemPixRepository(db, simulatedIdentity, atExpiry)
    expect((await expiring.mutate(await listing(id), 'approval', approval, new URL(runtime().origin), {})).status).toBe(409)
    expect((await call(base + '/approval', { method: 'POST', body: approval })).status).toBe(409)
    expect((await call(base + '/approval', { method: 'POST', body: approval, jwt: runtime().credentials.sameAccount })).status).toBe(409)
    expect((await call(base + '/approval', { method: 'POST', body: approval, jwt: runtime().credentials.staleSecond })).status).toBe(403)
    expect((await call(base + '/approval', { method: 'POST', body: { ...approval, payload: 'DEMO-DIVERGENTE' }, jwt: second })).status).toBe(409)
    expect((await call(otherBase + '/approval', { method: 'POST', body: approval, jwt: second })).status).toBe(409)
    const approved = await Promise.all([call(base + '/approval', { method: 'POST', body: approval, jwt: second }),
      call(base + '/approval', { method: 'POST', body: approval, jwt: second })])
    expect(approved.map(result => result.status).sort()).toEqual([204, 409])
    expect((await detail(id)).pix).toMatchObject({ kind: 'SIMULATION', cents: fields.suggestedCents, receiver: data.receiver, testOnly: true })
    expect((await call(base + '/qr?version=1', { jwt: null })).status).toBe(403)
    expect((await call(otherBase + '/qr?version=1')).status).toBe(404)
    const qr = await call(base + '/qr?version=1')
    expect(qr.status).toBe(200)
    expect(qr.headers.get('content-type')).toBe('image/svg+xml')
    expect(qr.headers.get('cache-control')).toBe('private, no-store')
    expect(await qr.text()).toMatch(/^<svg/)
    await expect(db.batch([
      db.prepare('UPDATE gifts SET suggested_cents = suggested_cents + 1 WHERE id = ?').bind(id),
      db.prepare("UPDATE gift_item_pix SET payload = 'DEMO-INVALID' WHERE id = ?").bind(approval.proposalId),
    ])).rejects.toThrow('pix_immutable_material')
    expect((await detail(id)).pix?.cents).toBe(fields.suggestedCents)
    expect((await detail(other)).pix).toBeNull()
    expect((await publicRequest(db, bucket, 'giftPix', `/${id}`, undefined, false)).status).toBe(404)
    const secondPayload = 'DEMO-INTEGRACAO-B'
    expect((await call(otherBase + '/proposal', { method: 'POST', body: { ...data, payload: secondPayload } })).status).toBe(204)
    const otherPending = await (await call(otherBase)).json() as PixAdmin
    expect((await call(otherBase + '/approval', { method: 'POST', jwt: second,
      body: { ...approval, proposalId: otherPending.proposal!.id, payload: secondPayload } })).status).toBe(204)
    const otherPix = (await detail(other)).pix
    expect(otherPix?.copyCode).toContain(secondPayload)
    expect((await call(`/gifts/${id}`, { method: 'PATCH', body: { ...fields, version: 2 } })).status).toBe(204)
    expect((await detail(id)).pix?.copyCode).toContain(payload)
    expect((await call(base + '/proposal', { method: 'POST', body: { ...data, version: 1 } })).status).toBe(204)
    const replacement = await (await call(base)).json() as PixAdmin
    expect(replacement.current?.version).toBe(1)
    expect(replacement.proposal?.version).toBe(2)
    expect((await detail(id)).pix?.copyCode).toContain(payload)
    expect((await call(`/gifts/${id}`, { method: 'PATCH', body: { ...fields, suggestedCents: fields.suggestedCents + 1, version: 3 } })).status).toBe(204)
    expect((await detail(id)).pix).toBeNull()
    expect((await call(base + '/qr?version=1')).status).toBe(404)
    expect((await detail(other)).pix).toEqual(otherPix)
    const latestOther = await listing(other)
    expect((await call(`/gifts/${other}/publication`, { method: 'POST', body: { version: latestOther.version, published: false } })).status).toBe(204)
    expect((await publicRequest(db, bucket, 'giftPix', `/${other}`)).status).toBe(404)
    expect((await call(`/gifts/${other}/publication`, { method: 'POST', body: { version: latestOther.version + 1, published: true } })).status).toBe(204)
    expect((await detail(other)).pix).toEqual(otherPix)
    expect((await call(base + '/approval', { method: 'POST', jwt: second,
      body: { ...approval, version: 2, proposalId: replacement.proposal!.id } })).status).toBe(409)
    expect((await call(otherBase + '/revoke', { method: 'POST', body: { version: 1, confirmation: PIX_CONFIRMATION } })).status).toBe(204)
    expect((await detail(other)).pix).toBeNull()
    expect((await call(`/gifts/${other}/archive`, { method: 'POST', body: { version: latestOther.version + 2 } })).status).toBe(204)
    expect((await call(otherBase + '/proposal', { method: 'POST', body: { ...data, version: 1 } })).status).toBe(404)
    const { items } = await (await call('/gifts/audit?limit=50')).json() as { items: GiftAuditRow[] }
    const relevant = items.filter(row => row.targetId === id && row.action.startsWith('ITEM_PIX'))
    expect(relevant.some(row => row.action === 'ITEM_PIX_APPROVE' && row.result === 'SUCCESS')).toBe(true)
    expect(new Set(relevant.filter(row => row.result === 'SUCCESS').map(row => row.actor)).size).toBe(2)
    expect(JSON.stringify(relevant)).not.toContain(payload)
    expect(await db.prepare('SELECT published FROM gift_pix WHERE event_id = ?').bind(event).first()).toMatchObject({ published: 1 })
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
