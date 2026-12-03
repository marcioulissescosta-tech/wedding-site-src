import { expect, test } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { GIFTS_API, INVITED_GIFTS_API } from '../shared/gifts'
import { GIFT_AI_API, MURAL_API, REVOKE_API } from '../shared/messages'
import { INVITATION_API, RSVP_CONTEXT_HEADER } from '../shared/rsvp'
import { protectionResponse, suggestGiftMessage } from '../worker/gifts/ai'
import { candidateModel } from '../worker/gifts/message-generation'
import { giftFixture } from './gift-fixtures'
import { databaseRuntime, fixture, sessionHeaders } from './rsvp-fixtures'

const origin = 'http://127.0.0.1:4173'
const receipt = () => randomBytes(32).toString('hex')
const post = (path: string, body: object, headers?: Record<string, string>) => fetch(origin + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, ...headers }, body: JSON.stringify(body),
})
const draft = { body: 'Votos sintéticos de uma contribuição.', consent: false, mode: 'MANUAL' }

test('stores one private message atomically, rejects changed replays, and denies anonymous mural reads', async () => {
  const auth = await sessionHeaders(fixture('active').token)
  const id = giftFixture('active').id
  const operationId = crypto.randomUUID()
  const code = receipt()
  const payload = { name: 'Remetente sintético', receipt: code, operationId, message: draft, challenge: null }
  const path = `${GIFTS_API}/${id}/contributions`
  const send = (data: object) => post(path, data, auth)
  const same = await Promise.all([send(payload), send(payload)])
  for (const response of same) {
    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ status: 'DECLARED', messageSaved: true })
  }
  expect((await send({ ...payload, message: { ...draft, consent: true } })).status).toBe(409)
  expect((await send({ ...payload, message: { ...draft, body: 'Conteúdo alterado' } })).status).toBe(409)
  expect((await send({ ...payload, receipt: receipt() })).status).toBe(409)
  expect((await send({ ...payload, message: { ...draft, moderation_status: 'APPROVED' } })).status).toBe(400)
  expect((await send({ ...payload, message: { ...draft, body: 'á'.repeat(501) } })).status).toBe(400)
  expect((await fetch(origin + MURAL_API)).status).toBe(404)
  const mural = await fetch(origin + MURAL_API, { headers: auth })
  expect(mural.headers.get('cache-control')).toBe('private, no-store')
  expect(await mural.json()).toEqual({ items: [], nextCursor: null, layout: 'CARDS' })
  expect((await fetch(origin + '/api/admin/gifts/messages')).status).toBe(404)
  const runtime = databaseRuntime()
  try {
    const db = await runtime.getD1Database('DB')
    const stored = await db.prepare(`SELECT m.body, m.moderation_status, m.publication_consent_at, c.receipt_hash
      FROM gift_messages m JOIN gift_contributions c ON c.id = m.gift_contribution_id WHERE c.id = ?`).bind(operationId).all()
    expect(stored.results).toHaveLength(1)
    const record = stored.results[0] as { receipt_hash: string; moderation_status: string; body: string; publication_consent_at: null }
    expect(record).toMatchObject({ body: draft.body, moderation_status: 'PRIVATE', publication_consent_at: null })
    expect(record.receipt_hash.length === 64 && record.receipt_hash !== code).toBe(true)
    const failureId = crypto.randomUUID()
    await db.prepare(`CREATE TRIGGER test_message_rollback BEFORE INSERT ON gift_messages
      WHEN NEW.body = 'FALHA SINTÉTICA' BEGIN SELECT RAISE(ABORT, 'test'); END`).run()
    try {
      expect((await send({ ...payload, receipt: receipt(), operationId: failureId, message: { ...draft, body: 'FALHA SINTÉTICA' } })).status).toBe(503)
      expect(await db.prepare('SELECT id FROM gift_contributions WHERE id = ?').bind(failureId).first()).toBeNull()
    } finally { await db.prepare('DROP TRIGGER test_message_rollback').run() }
  } finally { await runtime.dispose() }
})

test('authenticates attachments after the declaration and never trusts names or group IDs from the client', async () => {
  const picked = giftFixture('closed').id
  const group = fixture('giftClosed')
  const signed = await fetch(origin + INVITATION_API + '/session', { method: 'POST',
    headers: { Origin: origin, Authorization: `Bearer ${group.token}` } })
  expect(signed.status).toBe(200)
  const context = (await signed.json() as { context: string }).context
  const auth = { Cookie: signed.headers.get('set-cookie')!.split(';')[0], [RSVP_CONTEXT_HEADER]: context }
  const operationId = crypto.randomUUID()
  const guestId = group.guests[0].id
  const base = `${INVITED_GIFTS_API}/${picked}`
  expect((await post(base + '/contributions', { operationId, guestId, challenge: null }, auth)).status).toBe(201)
  const attach = { operationId, guestId, receipt: receipt(), challenge: null, message: { ...draft, consent: true } }
  expect((await post(base + '/message', attach)).status).toBe(404)
  expect((await post(base + '/message', { ...attach, guestId: fixture('other').guests[0].id }, auth)).status).toBe(404)
  expect((await post(base + '/message', { ...attach, name: 'Pessoa forjada' }, auth)).status).toBe(400)
  expect((await post(base + '/message', attach, auth)).status).toBe(201)
  expect((await post(base + '/message', attach, auth)).status).toBe(201)
  expect((await post(base + '/contributions', { operationId, guestId, challenge: null }, auth)).status).toBe(201)
  expect((await post(base + '/message', { ...attach, message: draft }, auth)).status).toBe(404)
  const free = { operationId: crypto.randomUUID(), receipt: receipt(), challenge: null }
  const freeBase = `${GIFTS_API}/${picked}`
  expect((await post(freeBase + '/contributions', { ...free, name: 'Pessoa fictícia livre', message: null }, auth)).status).toBe(201)
  expect((await post(freeBase + '/message', { ...free, receipt: receipt(), message: draft }, auth)).status).toBe(409)
  expect((await post(freeBase + '/message', { ...free, message: draft }, auth)).status).toBe(201)
  expect((await post(REVOKE_API, { receipt: free.operationId, challenge: null })).status).toBe(400)
  expect((await post(REVOKE_API, { receipt: attach.receipt, challenge: null }, { Origin: 'https://other.example.invalid' })).status).toBe(403)
})

test('runs suggestions with the isolated browser cookie and limits, without persisting a message', async () => {
  const fixtureRuntime = databaseRuntime()
  try {
    const db = await fixtureRuntime.getD1Database('DB')
    const before = await db.prepare('SELECT count(*) AS total FROM gift_messages').first()
    const auth = await sessionHeaders(fixture('active').token)
    const info = await fetch(origin + GIFTS_API + '/protection', { headers: auth })
    expect(await info.json()).toMatchObject({ suggestion: true })
    const cookie = info.headers.get('set-cookie')!
    expect(cookie).toMatch(/HttpOnly; SameSite=Strict/)
    const payload = { giftId: giftFixture('active').id, tone: 'divertido', challenge: null }
    expect((await post(GIFT_AI_API, payload)).status).toBe(404)
    expect((await post(GIFT_AI_API, payload, auth)).status).toBe(403)
    const cookies = { ...auth, Cookie: `${auth.Cookie}; ${cookie.split(';')[0]}` }
    expect((await post(GIFT_AI_API, { ...payload, prompt: 'Texto arbitrário' }, cookies)).status).toBe(400)
    expect((await post(GIFT_AI_API, { ...payload, giftId: giftFixture('hidden').id }, cookies)).status).toBe(404)
    const requests = await Promise.all(Array.from({ length: 5 }, () => post(GIFT_AI_API, payload, cookies)))
    expect(requests.map(response => response.status).sort()).toEqual([200, 200, 200, 429, 429])
    for (const response of requests.filter(response => response.ok)) expect(await response.json()).toEqual({ suggestion: expect.stringMatching(/risadas/) })
    expect(await db.prepare('SELECT count(*) AS total FROM gift_messages').first()).toEqual(before)
  } finally { await fixtureRuntime.dispose() }
})

test('requires production validation and budgets before calling the adapter and sends only controlled context', async () => {
  const fixtureRuntime = databaseRuntime()
  try {
    const db = await fixtureRuntime.getD1Database('DB')
    const base = 'https://test-gifts.example.invalid'
    const url = new URL(GIFT_AI_API, base)
    const calls: unknown[] = []
    const env = {
      DB: db, GIFT_PUBLIC_ORIGIN: base, GIFT_TURNSTILE_SITE_KEY: 'synthetic-site', GIFT_TURNSTILE_SECRET: 'synthetic-secret',
      GIFT_RATE_LIMIT: { async limit() { return { success: true } } },
      GIFT_AI_ENABLED: 'true', GIFT_AI_MODEL: candidateModel,
      GIFT_AI_BROWSER_DAILY: '1', GIFT_AI_SOURCE_DAILY: '1', GIFT_AI_ORIGIN_DAILY: '1', GIFT_AI_GLOBAL_DAILY: '200',
      AI: { async run(_model: string, input: object) { calls.push(input); return { response: '<unsafe>' } } },
    }
    const info = protectionResponse(new Request(base), new URL(base), env)
    const cookie = info.headers.get('set-cookie')!.split(';')[0]
    const privateValue = 'informacao-sintetica-a-excluir'
    const req = () => new Request(url, { method: 'POST', headers: { Origin: base, Cookie: cookie, 'CF-Connecting-IP': '192.0.2.4',
      'Content-Type': 'application/json', Authorization: privateValue, [RSVP_CONTEXT_HEADER]: privateValue },
    body: JSON.stringify({ giftId: giftFixture('active').id, tone: 'elegante', challenge: privateValue + crypto.randomUUID() }) })
    const valid = async () => Response.json({ success: true, hostname: url.hostname, action: 'gift_ai', challenge_ts: new Date().toISOString() })
    const event = fixture('active').eventId
    expect((await suggestGiftMessage(req(), url, { ...env, GIFT_AI_GLOBAL_DAILY: undefined }, event, undefined, valid)).status).toBe(503)
    expect((await suggestGiftMessage(req(), url, env, event, undefined, async () =>
      Response.json({ success: true, hostname: 'wrong.invalid', action: 'gift_ai', challenge_ts: new Date().toISOString() }))).status).toBe(403)
    expect(calls).toHaveLength(0)
    expect((await suggestGiftMessage(req(), url, env, event, undefined, valid)).status).toBe(503)
    expect((await suggestGiftMessage(req(), url, env, event, undefined, valid)).status).toBe(429)
    expect(calls).toHaveLength(1)
    const sent = JSON.stringify(calls[0])
    expect(sent).toContain('Elegante')
    expect(sent).not.toContain(privateValue)
    expect(sent).not.toContain(giftFixture('active').id)
    expect(sent).not.toContain(giftFixture('active').title)
    expect((await db.prepare('SELECT sum(failed) AS failures FROM gift_ai_metrics').first<{ failures: number }>())?.failures).toBeGreaterThan(0)
  } finally { await fixtureRuntime.dispose() }
})
