import { expect, test } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { GIFTS_API } from '../shared/gifts'
import { GIFT_AI_API, MURAL_API } from '../shared/messages'
import { INVITATION_API, RSVP_CONTEXT_HEADER } from '../shared/rsvp'
import { CONTENT_API, INVITED_CONTENT_API } from '../shared/siteContent'
import { checkGiftAbuse } from '../worker/gifts/abuse'
import { createPublicWorker } from '../worker/public/index'
import { allowCodeAttempt, codeConfig, reserveCodeAttempt } from '../worker/public/rsvp/code'
import { createShortCode, createToken, inviteHmac, normalizeShortCode, tokenHash } from '../worker/public/rsvp/security'
import { seedGroup } from '../scripts/rsvp-fixtures'
import { giftFixture } from './gift-fixtures'
import { databaseRuntime, fixture, sessionHeaders } from './rsvp-fixtures'

const origin = 'http://127.0.0.1:4173'
const codePath = `${INVITATION_API}/code/session`
const challengePath = `${INVITATION_API}/code/challenge`

test('requires fresh, matching Turnstile challenges and redeems each token atomically across public actions', async () => {
  const local = databaseRuntime()
  try {
    const db = await local.getD1Database('DB')
    const url = new URL('https://turnstile.example.invalid')
    const ip = '192.0.2.31'
    const request = new Request(url, { headers: { 'CF-Connecting-IP': ip } })
    const key = randomBytes(32).toString('hex')
    const secret = 'synthetic-turnstile-secret'
    const siteKey = 'synthetic-turnstile-site-key'
    const limit = { async limit() { return { success: true } } }
    const env = {
      GIFT_PUBLIC_ORIGIN: url.origin, GIFT_TURNSTILE_SITE_KEY: siteKey, GIFT_TURNSTILE_SECRET: secret, GIFT_RATE_LIMIT: limit,
      INVITE_CODE_PEPPER: key, INVITE_CODE_ORIGIN: url.origin, INVITE_CODE_ENABLED: 'true', INVITE_CODE_EDGE_LIMIT: limit,
      INVITE_CODE_TURNSTILE_SITE_KEY: siteKey, INVITE_CODE_TURNSTILE_SECRET: secret,
    }
    const config = codeConfig(url, env)!
    const success = (action: string, overrides: object = {}) => ({
      success: true, hostname: url.hostname, action, challenge_ts: new Date().toISOString(), ...overrides,
    })
    const mock = (token: string, payload: object): typeof fetch => async (endpoint, init) => {
      expect(endpoint).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify')
      expect(init).toMatchObject({ method: 'POST', redirect: 'error' })
      expect(Object.fromEntries(init!.body as URLSearchParams)).toEqual({ secret, response: token, remoteip: ip })
      return Response.json(payload)
    }
    const protect = (token: unknown, verify: typeof fetch) => checkGiftAbuse(request, url, db, env, 'gift_submit', token, Date.now(), verify)
    const code = (token: unknown, verify: typeof fetch) => allowCodeAttempt(request, url, db, env, config, token, Date.now(), verify)
    const unused: typeof fetch = async () => { throw new Error('unexpected Siteverify call') }
    expect(await protect(undefined, unused)).toBe(403)
    expect(await code(undefined, unused)).toBe(false)

    for (const rejection of [
      { success: false, 'error-codes': ['invalid-input-response'] },
      { success: false, 'error-codes': ['timeout-or-duplicate'] },
      success('gift_submit', { challenge_ts: new Date(Date.now() - 301_000).toISOString() }),
      success('gift_submit', { challenge_ts: undefined }),
      success('gift_submit', { hostname: 'outro.example.invalid' }),
      success('gallery_withdraw'),
    ]) {
      const token = crypto.randomUUID()
      expect(await protect(token, mock(token, rejection))).toBe(403)
    }
    expect(await protect(crypto.randomUUID(), async () => new Response(null, { status: 503 }))).toBe(503)

    const token = crypto.randomUUID()
    expect(await code(token, mock(token, success('invite_code')))).toBe(true)
    expect(await protect(token, mock(token, success('gift_submit')))).toBe(403)
    expect(await code(token, mock(token, success('invite_code')))).toBe(false)

    const concurrent = crypto.randomUUID()
    const verify = mock(concurrent, success('gift_submit'))
    const results = await Promise.all([protect(concurrent, verify), protect(concurrent, verify)])
    expect(results.filter(result => result === undefined)).toHaveLength(1)
    expect(results.filter(result => result === 403)).toHaveLength(1)
  } finally { await local.dispose() }
})

test('exchanges normalized codes and long links into the same session policy, and invalidates both on rotation', async () => {
  const local = databaseRuntime()
  try {
    const db = await local.getD1Database('DB')
    const pepper = randomBytes(32).toString('hex')
    const worker = createPublicWorker()
    const runtime = { DB: db, ASSETS: { fetch }, INVITE_CODE_PEPPER: pepper, INVITE_CODE_ORIGIN: origin, INVITE_CODE_DEMO: 'true' }
    const dispatch = (request: Request) => worker.fetch(request, runtime)
    const credentials = async (id: string) => {
      const code = createShortCode()
      const digest = await inviteHmac(pepper, 'invite-code', normalizeShortCode(code)!)
      await db.prepare('UPDATE invitations SET short_code_hash = ? WHERE id = ?').bind(digest, id).run()
      return { code, digest }
    }
    const group = await seedGroup(db, 'código', { eventId: fixture('active').eventId })
    const { code, digest } = await credentials(group.invitationId)
    const duplicate = await seedGroup(db, 'restrição única', { eventId: group.eventId })
    expect(await db.prepare('UPDATE OR IGNORE invitations SET short_code_hash = ? WHERE id = ? RETURNING id')
      .bind(digest, duplicate.invitationId).first()).toBeNull()
    const challenge = async () => (await (await dispatch(new Request(origin + challengePath))).json() as { proof: string }).proof
    const submit = (value: string, proof: string, headers: Record<string, string> = {}) => dispatch(new Request(origin + codePath, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ code: value, challenge: proof }),
    }))
    const proof = await challenge()
    const codeLogin = await submit(` ${code.replace('-', '').toLowerCase()} `, proof)
    expect(codeLogin.status).toBe(200)
    const context = (await codeLogin.json() as { context: string }).context
    const auth = { Cookie: codeLogin.headers.get('set-cookie')!.split(';')[0], [RSVP_CONTEXT_HEADER]: context }
    const fromLink = await sessionHeaders(group.token, origin, dispatch)
    const read = (path: string, headers: HeadersInit) => dispatch(new Request(origin + path, { headers }))
    for (const headers of [auth, fromLink]) {
      expect((await read(INVITED_CONTENT_API, headers)).status).toBe(200)
      expect((await read(`${GIFTS_API}/catalog`, headers)).status).toBe(200)
    }
    expect((await submit(code, proof)).status).toBe(404)
    const disabled = worker.fetch(new Request(origin + challengePath), { ...runtime, INVITE_CODE_DEMO: undefined })
    expect((await disabled).status).toBe(503)
    expect((await submit(code, await challenge(), { Origin: 'https://outro.example.invalid' })).status).toBe(403)
    const nextToken = createToken()
    const nextCode = createShortCode()
    await db.prepare('UPDATE invitations SET token_hash = ?, short_code_hash = ? WHERE id = ?')
      .bind(await tokenHash(nextToken), await inviteHmac(pepper, 'invite-code', normalizeShortCode(nextCode)!), group.invitationId).run()
    for (const headers of [auth, fromLink]) expect((await read(INVITED_CONTENT_API, headers)).status).toBe(404)
    const old = await submit(code, await challenge())
    expect(old.status).toBe(404)
    expect(await old.json()).toEqual({ error: 'invitation_unavailable' })
    expect((await submit(nextCode, await challenge())).status).toBe(200)
    expect((await dispatch(new Request(origin + INVITATION_API + '/session', { method: 'POST',
      headers: { Origin: origin, Authorization: `Bearer ${group.token}` } }))).status).toBe(404)
  } finally { await local.dispose() }
})

test('uses atomic global limits and progressive durable source limits', async () => {
  const local = databaseRuntime()
  try {
    const db = await local.getD1Database('DB')
    // Dedicated time buckets are discarded with the Playwright database.
    const now = Date.now() + 172_800_000
    const scope = crypto.randomUUID()
    const perSource = await Promise.all(Array.from({ length: 8 }, () => reserveCodeAttempt(db, scope, now)))
    expect(perSource.filter(Boolean)).toHaveLength(5)
    expect(await reserveCodeAttempt(db, scope, now + 4_999)).toBe(false)
    expect(await reserveCodeAttempt(db, scope, now + 5_000)).toBe(true)
    expect(await reserveCodeAttempt(db, scope, now + 14_999)).toBe(false)
    const nextMinute = (Math.floor(now / 60_000) + 2) * 60_000
    const distributed = await Promise.all(Array.from({ length: 70 }, () => reserveCodeAttempt(db, crypto.randomUUID(), nextMinute)))
    expect(distributed.filter(Boolean)).toHaveLength(60)
  } finally { await local.dispose() }
})

test('uses one response for unknown, malformed, revoked and expired codes, and rejects valid codes without protection', async () => {
  const local = databaseRuntime()
  try {
    const db = await local.getD1Database('DB')
    const pepper = randomBytes(32).toString('hex')
    const worker = createPublicWorker()
    const runtime = { DB: db, ASSETS: { fetch }, INVITE_CODE_PEPPER: pepper, INVITE_CODE_ORIGIN: origin, INVITE_CODE_DEMO: 'true' }
    const now = Date.now()
    const codes = await Promise.all([{ state: 'REVOKED' as const }, { expiry: now - 1000 }, {}].map(async (options, index) => {
      const group = await seedGroup(db, `resposta genérica ${index}`, options)
      const code = createShortCode()
      await db.prepare('UPDATE invitations SET short_code_hash = ? WHERE id = ?')
        .bind(await inviteHmac(pepper, 'invite-code', normalizeShortCode(code)!), group.invitationId).run()
      return code
    }))
    const challenge = async () => (await (await worker.fetch(new Request(origin + challengePath), runtime)).json() as { proof: string }).proof
    const denied = async (code: string, proof: string) => {
      const start = performance.now()
      const response = await worker.fetch(new Request(origin + codePath, { method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ code, challenge: proof }) }), runtime)
      expect(response.status).toBe(404)
      expect(await response.json()).toEqual({ error: 'invitation_unavailable' })
      expect(response.headers.has('set-cookie')).toBe(false)
      return performance.now() - start
    }
    const elapsed = []
    for (const value of [createShortCode(), '!', codes[0], codes[1]]) elapsed.push(await denied(value, await challenge()))
    // Loose timing guard for local emulation. Uniform status and payload are the hard assertions.
    expect(Math.max(...elapsed) - Math.min(...elapsed)).toBeLessThan(2000)
    await denied(codes[2], 'missing-valid-proof')
    await denied(codes[2], await challenge())
  } finally { await local.dispose() }
})

test('keeps legacy paths private and binds editorial selection, catalogue and gift IDs to the correct event', async () => {
  const selected = await sessionHeaders(fixture('active').token)
  const outside = await sessionHeaders(fixture('other').token)
  const afterDeadline = await sessionHeaders(fixture('giftClosed').token)
  const get = (path: string, headers?: HeadersInit) => fetch(origin + path, { headers })
  const restricted = [INVITED_CONTENT_API, `${GIFTS_API}/catalog`, `${GIFTS_API}/protection`, `${GIFTS_API}/${giftFixture('active').id}`, MURAL_API, GIFT_AI_API]
  for (const path of restricted) {
    const blocked = await get(path)
    expect(blocked.status).toBe(404)
    expect(blocked.headers.get('cache-control')).toBe('private, no-store')
    expect(blocked.headers.get('vary')).toContain(RSVP_CONTEXT_HEADER)
  }
  expect((await get(INVITED_CONTENT_API, outside)).status).toBe(404)
  expect((await get(INVITED_CONTENT_API, selected)).status).toBe(200)
  expect((await get(`${GIFTS_API}/${giftFixture('active').id}`, outside)).status).toBe(404)
  expect((await get(`${GIFTS_API}/${giftFixture('closed').id}`, afterDeadline)).status).toBe(200)
  const legacy = await (await get(CONTENT_API, selected)).json()
  expect(legacy).not.toHaveProperty('story')
  const local = databaseRuntime()
  try {
    const db = await local.getD1Database('DB')
    const { eventId } = fixture('active')
    const { deadline } = (await db.prepare('SELECT rsvp_deadline_at AS deadline FROM events WHERE id = ?').bind(eventId).first<{ deadline: number }>())!
    try {
      await db.prepare('UPDATE events SET rsvp_deadline_at = ? WHERE id = ?').bind(Date.now() - 1000, eventId).run()
      expect((await get(INVITED_CONTENT_API, selected)).status).toBe(200)
      expect((await get(`${GIFTS_API}/${giftFixture('active').id}`, selected)).status).toBe(200)
      await db.prepare('UPDATE site_content_selection SET event_id = ? WHERE id = 1').bind(fixture('other').eventId).run()
      expect((await get(INVITED_CONTENT_API, selected)).status).toBe(404)
      expect((await get(INVITED_CONTENT_API, outside)).status).toBe(200)
    } finally {
      await db.batch([db.prepare('UPDATE events SET rsvp_deadline_at = ? WHERE id = ?').bind(deadline, eventId),
        db.prepare('UPDATE site_content_selection SET event_id = ? WHERE id = 1').bind(eventId)])
    }
  } finally { await local.dispose() }
})
