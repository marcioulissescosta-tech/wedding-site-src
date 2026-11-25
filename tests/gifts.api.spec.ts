import { expect, test } from '@playwright/test'
import { GIFTS_API, INVITED_GIFTS_API, type GiftDetail } from '../shared/gifts'
import { checkGiftAbuse, localGiftLimit } from '../worker/gifts/abuse'
import { pixChecksum } from '../worker/gifts/pix'
import { giftFixture } from './gift-fixtures'
import { databaseRuntime, fixture, sessionHeaders } from './rsvp-fixtures'

const origin = 'http://127.0.0.1:4173'
function post(path: string, data?: object, headers?: Record<string, string>) {
  return fetch(origin + path, { method: 'POST', headers: { Origin: origin, ...data && { 'Content-Type': 'application/json' }, ...headers },
    body: data ? JSON.stringify(data) : undefined })
}

test('lists only published gifts and returns coherent approved synthetic Pix data', async () => {
  const auth = await sessionHeaders(fixture('active').token)
  const closed = await sessionHeaders(fixture('giftClosed').token)
  const get = (suffix: string, headers = auth) => fetch(`${origin}${GIFTS_API}/${suffix}`, { headers })
  const catalog = await (await get('catalog')).json() as { items: { id: string }[] }
  expect(catalog.items.map(item => item.id)).toEqual([giftFixture('active').id])
  expect(catalog.items.map(item => item.id)).not.toContain(giftFixture('hidden').id)
  const response = await get(giftFixture('active').id)
  expect(response.headers.get('cache-control')).toBe('no-store')
  const detail = await response.json() as GiftDetail
  expect(detail.suggestedCents).toBe(12345)
  expect(detail.pix?.testOnly).toBe(true)
  expect(detail.pix?.receiver).toBe('RECEBEDOR FICTICIO')
  const code = detail.pix!.copyCode
  expect(pixChecksum('123456789')).toBe('29B1')
  expect(code.slice(-4) === pixChecksum(code.slice(0, -4))).toBe(true)
  expect(code.includes(`0136${detail.pix!.key}`) && code.includes('5406123.45') && code.includes('62070503***')).toBe(true)
  expect((await (await get(giftFixture('closed').id, closed)).json() as GiftDetail).pix).toBeNull()
  expect((await get(giftFixture('closed').id)).status).toBe(404)
  expect((await get(giftFixture('hidden').id)).status).toBe(404)
  expect((await fetch(`${origin}${GIFTS_API}/catalog`)).status).toBe(404)
  expect((await post('/api/admin/gifts', {})).status).toBe(404)
})

test('registers independent contributions and deduplicates simultaneous retries while preserving identity and visibility', async () => {
  const auth = await sessionHeaders(fixture('active').token)
  const path = `${GIFTS_API}/${giftFixture('active').id}/contributions`
  const first = { name: 'Declarante fictícia A', operationId: crypto.randomUUID(), challenge: null }
  const second = { name: 'Declarante fictícia B', operationId: crypto.randomUUID(), challenge: null }
  expect((await post(path, first)).status).toBe(404)
  const results = await Promise.all([post(path, first, auth), post(path, first, auth), post(path, second, auth)])
  for (const result of results) {
    expect(result.status).toBe(201)
    expect(await result.json()).toEqual({ status: 'DECLARED' })
  }
  expect((await post(path, { ...first, name: 'Nome diferente' }, auth)).status).toBe(409)
  expect((await post(path, { ...first, guestId: fixture('other').guests[0].id }, auth)).status).toBe(400)
  expect((await post(path, { ...first, name: '  ' }, auth)).status).toBe(400)
  expect((await post(path, { ...first, operationId: crypto.randomUUID() }, { ...auth, Origin: 'https://outside.example.invalid' })).status).toBe(403)
  expect((await post(`${GIFTS_API}/${giftFixture('hidden').id}/contributions`, first, auth)).status).toBe(409)
  const runtime = databaseRuntime()
  try {
    const db = await runtime.getD1Database('DB')
    const { results } = await db.prepare(`SELECT sender_name, invitation_id, guest_id, declaration_status FROM gift_contributions
      WHERE id IN (?, ?) ORDER BY sender_name`).bind(first.operationId, second.operationId).all()
    expect(results).toEqual([first.name, second.name].map(sender_name => ({ sender_name, invitation_id: null, guest_id: null, declaration_status: 'DECLARED' })))
  } finally { await runtime.dispose() }
})

test('uses only participants from a valid same-event invitation even after RSVP, and fails closed on revocation', async () => {
  const data = fixture('giftClosed')
  const auth = await sessionHeaders(data.token)
  const base = `${INVITED_GIFTS_API}/${giftFixture('closed').id}`
  const read = await post(`${base}/senders`, { challenge: null }, auth)
  expect(read.status).toBe(200)
  expect(read.headers.get('cache-control')).toBe('no-store')
  const { senders } = await read.json() as { senders: { id: string; name: string }[] }
  expect(senders.map(sender => sender.id).sort()).toEqual(data.guests.map(guest => guest.id).sort())
  expect(Object.keys(senders[0]).sort()).toEqual(['id', 'name'])
  expect((await post(`${base}/senders`, { challenge: null })).status).toBe(404)
  expect((await post(`${INVITED_GIFTS_API}/${giftFixture('active').id}/senders`, { challenge: null }, auth)).status).toBe(404)
  const operationId = crypto.randomUUID()
  const contribution = { challenge: null, operationId, guestId: data.guests[0].id }
  expect((await post(`${base}/contributions`, { ...contribution, guestId: fixture('other').guests[0].id }, auth)).status).toBe(404)
  expect((await post(`${base}/contributions`, { ...contribution, name: 'Nome inventado' }, auth)).status).toBe(400)
  expect((await post(`${base}/contributions`, contribution, auth)).status).toBe(201)
  const runtime = databaseRuntime()
  try {
    const db = await runtime.getD1Database('DB')
    expect(await db.prepare('SELECT invitation_id, guest_id, sender_name FROM gift_contributions WHERE id = ?').bind(operationId).first())
      .toEqual({ invitation_id: data.invitationId, guest_id: data.guests[0].id, sender_name: data.guests[0].name })
    await db.prepare("UPDATE invitations SET state = 'REVOKED' WHERE id = ?").bind(data.invitationId).run()
    try {
      expect((await post(`${base}/senders`, { challenge: null }, auth)).status).toBe(404)
      expect((await post(`${base}/contributions`, contribution, auth)).status).toBe(404)
    } finally { await db.prepare("UPDATE invitations SET state = 'ACTIVE' WHERE id = ?").bind(data.invitationId).run() }
  } finally { await runtime.dispose() }
})

test('requires both production gates and validates Turnstile server response, plus durable local counting', async () => {
  const url = new URL('https://gifts.example.invalid/api/gifts/protection')
  const request = new Request(url, { headers: { 'CF-Connecting-IP': '192.0.2.55' } })
  const runtime = databaseRuntime()
  try {
    const db = await runtime.getD1Database('DB')
    const now = Date.now()
    expect(await checkGiftAbuse(request, url, db, {}, 'gift_sender', 'synthetic-challenge', now)).toBe(503)
    const env = { GIFT_PUBLIC_ORIGIN: url.origin, GIFT_TURNSTILE_SECRET: 'fixture-secret', GIFT_TURNSTILE_SITE_KEY: 'fixture-site',
      GIFT_RATE_LIMIT: { async limit() { return { success: true } } } }
    const verifier = async (_: RequestInfo | URL, options?: RequestInit) => {
      expect((options?.body as URLSearchParams).has('response')).toBe(true)
      return Response.json({ success: true, hostname: url.hostname, action: 'gift_sender' })
    }
    expect(await checkGiftAbuse(request, url, db, env, 'gift_sender', 'synthetic-challenge', now, verifier)).toBeUndefined()
    expect(await checkGiftAbuse(request, url, db, env, 'gift_submit', 'synthetic-challenge', now, verifier)).toBe(403)
    expect(await checkGiftAbuse(request, url, db, { ...env, GIFT_RATE_LIMIT: { async limit() { return { success: false } } } }, 'gift_sender', 'challenge', now, verifier)).toBe(429)
    const window = 30_000
    await db.prepare("DELETE FROM gift_local_limits WHERE scope = 'gift_sender'").run()
    const attempts = await Promise.all([1, 2, 3].map(() => localGiftLimit(db, 'gift_sender', window, 2)))
    expect(attempts.filter(Boolean)).toHaveLength(2)
    expect(await localGiftLimit(db, 'gift_sender', window + 60_000, 2)).toBe(true)
  } finally { await runtime.dispose() }
})
