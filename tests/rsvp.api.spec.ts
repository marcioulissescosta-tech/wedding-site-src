import { expect, test } from '@playwright/test'
import { INVITATION_API, RSVP_CONTEXT_HEADER, type GuestChange, type InvitationView } from '../shared/rsvp'
import { RsvpRepository } from '../worker/public/rsvp/repository'
import { invitationApi } from '../worker/public/rsvp/api'
import { createToken, tokenHash } from '../worker/public/rsvp/security'
import { toUtcMilliseconds } from '../worker/public/rsvp/time'
import { databaseRuntime, fixture } from './rsvp-fixtures'

const origin = 'http://127.0.0.1:4173'
const call = (path: string, init: RequestInit = {}) => fetch(`${origin}${INVITATION_API}${path}`, init)

async function open(token?: string) {
  return call('/session', { method: 'POST', headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}) } })
}

async function client(key: string) {
  const response = await open(fixture(key).token)
  expect(response.status, 'session exchange').toBe(200)
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(response.headers.get('referrer-policy')).toBe('no-referrer')
  const setCookie = response.headers.get('set-cookie') ?? ''
  expect(/; HttpOnly; SameSite=Strict;/.test(setCookie), 'session cookie policy').toBe(true)
  expect(setCookie.includes('; Path=/api/;'), 'cookie scope').toBe(true)
  expect(setCookie.includes(fixture(key).token), 'original token is absent from the cookie').toBe(false)
  const body = await response.json() as { context: string }
  expect(Object.keys(body)).toEqual(['context'])
  const headers = { Cookie: setCookie.split(';')[0], [RSVP_CONTEXT_HEADER]: body.context }
  const request = (path: string, options: RequestInit = {}) => call(path, {
    ...options, headers: { ...headers, Origin: origin, ...options.headers },
  })
  const submit = (path: string, method: string, data: unknown) => request(path, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  })
  return {
    request, headers,
    async view(): Promise<InvitationView> {
      const result = await request('/current')
      expect(result.status).toBe(200)
      expect(result.headers.get('cache-control')).toBe('no-store')
      expect(result.headers.get('referrer-policy')).toBe('no-referrer')
      return result.json() as Promise<InvitationView>
    },
    add: (name: string) => submit('/guests', 'POST', { name }),
    modify: (id: string, change: GuestChange) => submit(`/guests/${id}`, 'PATCH', change),
    submit,
  }
}

test('returns only the authorized group and equal errors for unusable tokens', async () => {
  const active = await client('active')
  const view = await active.view()
  expect(view.groupName).toBe(fixture('active').groupName)
  expect(view.guests.map(guest => guest.id).sort()).toEqual(fixture('active').guests.map(guest => guest.id).sort())
  expect(view.maxAttendees).toBe(4)
  expect(view.maxAdditionalGuests).toBe(1)
  expect(Object.keys(view).sort()).toEqual(['groupName', 'guests', 'maxAdditionalGuests', 'maxAttendees', 'readOnly', 'remainingAdditionalGuests', 'remainingAttendees'])
  expect(Object.keys(view.guests[0]).sort()).toEqual(['id', 'name', 'status', 'type', 'version'])

  for (const token of [undefined, 'incorrect', createToken(), fixture('expired').token, fixture('revoked').token]) {
    const response = await open(token)
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'invitation_unavailable' })
    expect(response.headers.has('set-cookie')).toBe(false)
  }
  expect((await call('/current')).status).toBe(404)
  const other = await client('other')
  expect((await active.request('/current', { headers: { [RSVP_CONTEXT_HEADER]: other.headers[RSVP_CONTEXT_HEADER] } })).status).toBe(404)
})

test('persists individual states and denies nominal changes, forged group IDs and CSRF', async () => {
  const auth = await client('nominal')
  const attendee = fixture('nominal').guests[0].id
  const otherGuest = fixture('other').guests[0].id
  let version = 1
  for (const status of ['CONFIRMED', 'DECLINED', 'PENDING'] as const) {
    expect((await auth.modify(attendee, { action: 'respond', status, version })).status).toBe(204)
    version++
    const view = await auth.view()
    expect(view.guests.find(guest => guest.id === attendee)?.status).toBe(status)
    expect(view.guests.filter(guest => guest.id !== attendee).every(guest => guest.status === 'PENDING')).toBe(true)
    if (status === 'DECLINED') expect((await auth.add('Pessoa fictícia extra')).status).toBe(409)
  }
  for (const action of ['rename', 'replace', 'remove'] as const) {
    const change = action === 'remove' ? { action, version } : { action, version, name: 'Nome fictício' }
    expect((await auth.modify(attendee, change)).status).toBe(404)
  }
  expect((await auth.modify(otherGuest, { action: 'respond', status: 'CONFIRMED', version: 1 })).status).toBe(404)
  expect((await auth.submit('/guests', 'POST', { name: 'Fictício', invitation_id: fixture('other').invitationId })).status).toBe(400)
  const forbidden = await auth.request(`/guests/${attendee}`, {
    method: 'PATCH', headers: { Origin: 'https://example.invalid', 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'respond', version, status: 'CONFIRMED' }),
  })
  expect(forbidden.status).toBe(403)
  expect((await auth.view()).guests.find(guest => guest.id === attendee)?.status).toBe('PENDING')
})

test('serializes simultaneous confirmations and additions without overbooking or extra audit', async () => {
  const auth = await client('race')
  const results = await Promise.all(fixture('race').guests.map(guest => auth.modify(guest.id, { action: 'respond', version: 1, status: 'CONFIRMED' })))
  expect(results.map(response => response.status).sort()).toEqual([204, 409])
  expect(await results.find(response => response.status === 409)?.json()).toEqual({ error: 'attendee_limit' })
  const additions = await Promise.all([auth.add('Acompanhante fictício A'), auth.add('Acompanhante fictício B')])
  expect(additions.map(response => response.status).sort()).toEqual([201, 409])
  expect(await additions.find(response => response.status === 409)?.json()).toEqual({ error: 'additional_limit' })
  const view = await auth.view()
  expect(view.guests.filter(guest => guest.status === 'CONFIRMED')).toHaveLength(1)
  expect(view.guests.filter(guest => guest.type === 'ADDITIONAL')).toHaveLength(1)
  expect(view.remainingAttendees).toBe(0)
  expect(view.remainingAdditionalGuests).toBe(0)

  const runtime = databaseRuntime()
  try {
    const db = await runtime.getD1Database('DB')
    const { results: history } = await db.prepare('SELECT action FROM rsvp_history WHERE invitation_id = ? ORDER BY id')
      .bind(fixture('race').invitationId).all()
    expect(history).toEqual([{ action: 'RSVP_CHANGED' }, { action: 'ADDITIONAL_ADDED' }])
  } finally { await runtime.dispose() }
})

test('corrects, replaces and reuses only additional spots with name-free auditing', async () => {
  const auth = await client('lifecycle')
  expect((await auth.add('Primeiro fictício')).status).toBe(201)
  expect((await auth.add('Segundo fictício')).status).toBe(201)
  const guest = (await auth.view()).guests.find(person => person.name === 'Primeiro fictício')!
  expect((await auth.modify(guest.id, { action: 'respond', version: 1, status: 'DECLINED' })).status).toBe(204)
  expect((await auth.add('Excedente fictício')).status).toBe(409)
  expect((await auth.modify(guest.id, { action: 'rename', version: 2, name: 'Nome fictício corrigido' })).status).toBe(204)
  expect((await auth.view()).guests.find(person => person.id === guest.id)?.status).toBe('DECLINED')
  expect((await auth.modify(guest.id, { action: 'replace', version: 3, name: 'Substituto fictício' })).status).toBe(204)
  expect((await auth.modify(guest.id, { action: 'respond', version: 3, status: 'CONFIRMED' })).status).toBe(409)
  expect((await auth.view()).guests.find(person => person.id === guest.id)?.status).toBe('PENDING')
  expect((await auth.modify(guest.id, { action: 'remove', version: 4 })).status).toBe(204)
  expect((await auth.add('Nova pessoa fictícia')).status).toBe(201)
  const view = await auth.view()
  expect(view.guests.find(person => person.id === guest.id)).toBeUndefined()
  expect(view.remainingAdditionalGuests).toBe(0)
  const runtime = databaseRuntime()
  try {
    const db = await runtime.getD1Database('DB')
    const result = await db.prepare('SELECT * FROM rsvp_history WHERE guest_id = ? ORDER BY id').bind(guest.id).all()
    expect((result.results as { action: string }[]).map(row => row.action)).toEqual([
      'ADDITIONAL_ADDED', 'RSVP_CHANGED', 'ADDITIONAL_RENAMED', 'ADDITIONAL_REPLACED', 'ADDITIONAL_REMOVED',
    ])
    expect(JSON.stringify(result.results)).not.toMatch(/fictício|display_name/)
    expect(await db.prepare('SELECT display_name FROM guests WHERE id = ?').bind(guest.id).first()).toEqual({ display_name: null })
  } finally { await runtime.dispose() }
})

test('rejects invalid inputs without confirming an unnamed companion', async () => {
  const auth = await client('unnamed')
  for (const name of ['', ' ', 'x'.repeat(121), 'Pessoa\u0000 fictícia']) expect((await auth.add(name)).status).toBe(400)
  const guest = fixture('unnamed').guests[0]
  expect((await auth.modify(guest.id, { action: 'respond', version: 1, status: 'CONFIRMED' })).status).toBe(400)
  expect((await auth.submit(`/guests/${guest.id}`, 'PATCH', { action: 'respond', status: 'YES', version: 1 })).status).toBe(400)
  expect((await auth.request('/guests', { method: 'POST', body: '{}' })).status).toBe(400)
  expect((await auth.request('/guests', { method: 'POST', body: '{', headers: { 'Content-Type': 'application/json' } })).status).toBe(400)
  expect((await auth.add('x'.repeat(2049))).status).toBe(400)
  expect((await auth.view()).guests[0]).toMatchObject({ name: null, status: 'PENDING', version: 1 })
})

test('allows post-deadline reads and rejects every guest write', async () => {
  const auth = await client('closed')
  const view = await auth.view()
  expect(view.readOnly).toBe(true)
  const guest = view.guests.find(item => item.type === 'ADDITIONAL')!
  const changes: GuestChange[] = [
    { action: 'respond', status: 'CONFIRMED', version: 1 },
    { action: 'rename', name: 'Nome fictício', version: 1 },
    { action: 'replace', name: 'Nome fictício', version: 1 },
    { action: 'remove', version: 1 },
  ]
  for (const change of changes) {
    const response = await auth.modify(guest.id, change)
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'rsvp_closed' })
  }
  expect((await auth.add('Nome fictício')).status).toBe(409)
  expect(await auth.view()).toEqual(view)
})

test('enforces the exact UTC boundary in D1, independently of the browser', async () => {
  const deadline = toUtcMilliseconds('2030-02-03T20:30:00-03:00')
  expect(new Date(deadline).toISOString()).toBe('2030-02-03T23:30:00.000Z')
  expect(() => toUtcMilliseconds('2030-02-03T20:30:00')).toThrow()
  expect(() => toUtcMilliseconds('2030-02-30T20:30:00-03:00')).toThrow()
  const runtime = databaseRuntime()
  try {
    const db = await runtime.getD1Database('DB')
    const data = fixture('boundary')
    await db.batch([
      db.prepare('UPDATE events SET rsvp_deadline_at = ? WHERE id = ?').bind(deadline, data.eventId),
      db.prepare('UPDATE invitations SET expires_at = ? WHERE id = ?').bind(deadline + 60_000, data.invitationId),
    ])
    const repo = new RsvpRepository(db)
    const session = { context: crypto.randomUUID(), hash: await tokenHash(createToken()) }
    expect(await repo.openSession(await tokenHash(data.token), session, deadline - 1, deadline + 1000)).toBe(true)
    expect(await repo.changeGuest(session, deadline - 1, data.guests[0].id, { action: 'respond', status: 'CONFIRMED', version: 1 })).toBe(true)
    for (const now of [deadline, deadline + 1]) {
      expect(await repo.changeGuest(session, now, data.guests[0].id, { action: 'respond', status: 'DECLINED', version: 2 })).toBe(false)
      expect((await repo.view(session, now))?.readOnly).toBe(true)
    }
  } finally { await runtime.dispose() }
})

test('revocation, expiration and token rotation invalidate existing sessions', async () => {
  const runtime = databaseRuntime()
  try {
    const db = await runtime.getD1Database('DB')
    for (const [key, sql, value] of [
      ['revocable', 'state', 'REVOKED'], ['expiring', 'expires_at', Date.now() - 1], ['rotating', 'token_hash', await tokenHash(createToken())],
    ] as const) {
      const auth = await client(key)
      await db.prepare(`UPDATE invitations SET ${sql} = ? WHERE id = ?`).bind(value, fixture(key).invitationId).run()
      const response = await auth.request('/current')
      expect(response.status).toBe(404)
      expect(await response.json()).toEqual({ error: 'invitation_unavailable' })
      expect((await auth.add('Acompanhante fictício')).status).toBe(404)
    }
  } finally { await runtime.dispose() }
})

test('guards dynamic invitation pages and leaves admin and unknown routes isolated', async () => {
  const { token } = fixture('active')
  const page = await fetch(`${origin}/convite/${token}`)
  expect(page.status).toBe(200)
  expect(page.headers.get('cache-control')).toBe('no-store')
  expect(page.headers.get('referrer-policy')).toBe('no-referrer')
  expect(page.headers.get('x-robots-tag')).toBe('noindex, nofollow')
  expect((await page.text()).includes(token), 'credential absent from HTML').toBe(false)
  expect((await call('/session')).status).toBe(405)
  for (const path of ['/admin', '/internal', '/guests/not-an-id']) {
    const result = await call(path, { headers: { Accept: 'text/html', 'Sec-Fetch-Mode': 'navigate' } })
    expect(result.status).toBe(404)
    expect(await result.json()).toEqual({ error: 'not_found' })
  }
})

test('stores only credential hashes, restricts HTTPS cookies and revokes a closed session', async () => {
  const runtime = databaseRuntime()
  try {
    const db = await runtime.getD1Database('DB')
    const { token, invitationId } = fixture('active')
    const url = new URL(`https://rsvp.example.invalid${INVITATION_API}/session`)
    const response = await invitationApi(new Request(url, {
      method: 'POST', headers: { Origin: url.origin, Authorization: `Bearer ${token}` },
    }), url, db)
    expect(response.status).toBe(200)
    const cookieHeader = response.headers.get('set-cookie') ?? ''
    expect(cookieHeader.startsWith('__Secure-rsvp_session_') && cookieHeader.includes('Path=/api/; HttpOnly') && cookieHeader.endsWith('; Secure'), 'HTTPS-only cookie').toBe(true)
    const cookie = cookieHeader.split(';')[0]
    const sessionSecret = cookie.slice(cookie.indexOf('=') + 1)
    const { context } = await response.json() as { context: string }
    const session = await db.prepare('SELECT session_hash, invitation_token_hash FROM invitation_sessions WHERE context = ?')
      .bind(context).first() as { session_hash: string; invitation_token_hash: string }
    expect(session.session_hash === await tokenHash(sessionSecret), 'stored session digest').toBe(true)
    expect(session.invitation_token_hash === await tokenHash(token), 'stored invitation digest').toBe(true)
    const invitation = await db.prepare('SELECT token_hash FROM invitations WHERE id = ?').bind(invitationId).first() as { token_hash: string }
    expect(invitation.token_hash === await tokenHash(token), 'stored invitation credential digest').toBe(true)
    const current = new URL(`https://rsvp.example.invalid${INVITATION_API}/current`)
    const legacy = await invitationApi(new Request(current, {
      headers: { Cookie: `__Secure-rsvp_session=${sessionSecret}`, [RSVP_CONTEXT_HEADER]: context },
    }), current, db)
    expect(legacy.status).toBe(200)
    expect(legacy.headers.getSetCookie().some(header => header.startsWith(`__Secure-rsvp_session_${context}=`)
      && header.includes('Path=/api/;'))).toBe(true)

    const logout = await invitationApi(new Request(url, {
      method: 'DELETE', headers: { Origin: url.origin, Cookie: cookie, [RSVP_CONTEXT_HEADER]: context },
    }), url, db)
    expect(logout.status).toBe(204)
    expect(logout.headers.get('set-cookie')?.includes('Max-Age=0')).toBe(true)
    const replay = await invitationApi(new Request(current, {
      headers: { Cookie: cookie, [RSVP_CONTEXT_HEADER]: context },
    }), current, db)
    expect(replay.status).toBe(404)
  } finally { await runtime.dispose() }
})
