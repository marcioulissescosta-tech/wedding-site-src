import { expect, test } from '@playwright/test'
import { ACCESS_ASSERTION_HEADER, ADMIN_API, RSVP_TABLE_COLUMNS, type AdminAuditEntry, type AdminGuest, type AdminInvitation, type AdminParticipantsPage, type EventOption, type IssuedInvitation, type Page } from '../../shared/admin'
import { ADMIN_PAGES } from '../../shared/admin-pages'
import { INVITATION_API, RSVP_CONTEXT_HEADER, isInvitationToken } from '../../shared/rsvp'
import adminWorker from '../../worker/admin/index'
import { accessConfig, authorize } from '../../worker/admin/access'
import publicWorker from '../../worker/public/index'
import { invitationApi } from '../../worker/public/rsvp/api'
import { tokenHash } from '../../worker/public/rsvp/security'
import { activeEvent } from '../../worker/gifts/storage'
import { civilTimeInstant } from '../../shared/eventTime'
import { createFixtureRuntime, HOUR, seedGroup } from '../../scripts/rsvp-fixtures'
import { expirationFields, expirationInstant, readExpiration } from '../../admin/src/expiration'
import { dateLabel } from '../../admin/src/components'
import type { AdminAuditPage, AdminSummary } from '../../shared/admin'
import { call, fixture, runtime } from './helpers'

test('returns the wedding instant and time zone separately from the RSVP deadline', async () => {
  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    const deadline = Date.parse('2031-08-01T02:00:00Z')
    const eventAt = Date.parse('2031-12-06T16:30:00Z')
    const { eventId } = await seedGroup(db, 'Datas distintas', { deadline })
    const list = async () => (await (await call('/events')).json() as EventOption[]).find(event => event.id === eventId)!
    expect(await list()).toMatchObject({ deadline, eventAt: null, timeZone: 'America/Sao_Paulo' })
    await db.prepare('UPDATE events SET event_at = ? WHERE id = ?').bind(eventAt, eventId).run()
    const event = await list()
    expect(event).toMatchObject({ deadline, eventAt, timeZone: 'America/Sao_Paulo' })
    expect(dateLabel(event.eventAt!, event.timeZone)).toBe('06/12/2031, 13:30 America/Sao_Paulo')
  } finally { await local.dispose() }
})

test('stores the approved shutdown as integer UTC milliseconds and closes at that instant', async () => {
  const timeZone = 'America/Sao_Paulo'
  const deadline = Date.parse(civilTimeInstant('2027-07-31', '23:00', timeZone))
  const eventAt = Date.parse(civilTimeInstant('2027-12-04', '13:30', timeZone))
  const shutdown = civilTimeInstant('2027-12-05', '23:59', timeZone)
  expect(shutdown).toBe('2027-12-06T02:59:00.000Z')
  const shutdownAt = Date.parse(shutdown)
  expect(shutdownAt).toBe(1828061940000)

  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    const { eventId } = await seedGroup(db, 'Encerramento sintético', { deadline })
    await db.prepare('UPDATE events SET event_at=?, shutdown_at=? WHERE id=?').bind(eventAt, shutdownAt, eventId).run()
    expect(await db.prepare(`SELECT time_zone, rsvp_deadline_at, event_at, shutdown_at, typeof(shutdown_at) AS storage
      FROM events WHERE id=?`).bind(eventId).first()).toEqual({
      time_zone: timeZone, rsvp_deadline_at: deadline, event_at: eventAt, shutdown_at: shutdownAt, storage: 'integer',
    })
    const active = (now: number) => db.prepare(`SELECT id FROM events e WHERE ${activeEvent} AND e.id=?2`).bind(now, eventId).first()
    expect(await active(shutdownAt - 1)).toEqual({ id: eventId })
    expect(await active(shutdownAt)).toBeNull()
  } finally { await local.dispose() }
})

test('guards HTML, built assets, data and CSV with real signed Access assertions', async () => {
  const { origin, credentials } = runtime()
  const headers = { [ACCESS_ASSERTION_HEADER]: credentials.valid }
  const entry = await fetch(origin, { headers, redirect: 'manual' })
  expect(entry.status).toBe(302)
  expect(entry.headers.get('location')).toBe('/resumo')
  const shell = await fetch(origin + '/resumo', { headers })
  for (const { path } of ADMIN_PAGES) {
    const direct = await fetch(origin + path, { headers })
    expect(direct.status).toBe(200)
    expect(direct.headers.get('content-type')).toContain('text/html')
    expect(direct.headers.get('cache-control')).toBe('private, no-store')
    expect((await fetch(origin + path, { headers, method: 'HEAD' })).status).toBe(200)
    expect((await fetch(origin + path, { headers, method: 'POST' })).status).toBe(405)
  }
  expect((await fetch(origin + '/outra-pagina', { headers })).status).toBe(404)
  expect(shell.status).toBe(200)
  expect(shell.headers.get('cache-control')).toBe('private, no-store')
  expect(shell.headers.get('referrer-policy')).toBe('no-referrer')
  const asset = (await shell.text()).match(/src="(\/assets\/[^"]+\.js)"/)?.[1]
  expect(Boolean(asset)).toBe(true)
  for (const path of ['/', ...ADMIN_PAGES.map(page => page.path), asset!, `${ADMIN_API}/summary`, `${ADMIN_API}/participants`, `${ADMIN_API}/export`]) {
    for (const jwt of [undefined, credentials.outside]) {
      const result = await fetch(origin + path, { headers: jwt ? { [ACCESS_ASSERTION_HEADER]: jwt } : { 'Cf-Access-Authenticated-User-Email': 'operador-a@example.invalid', 'X-Admin-User': 'operador-a@example.invalid' } })
      expect(result.status).toBe(403)
      expect(await result.json()).toEqual({ error: 'access_denied' })
    }
  }
  const js = await fetch(origin + asset, { headers })
  expect(js.status).toBe(200)
  expect(js.headers.get('cache-control')).toBe('private, no-store')
  expect((await call('/session', { jwt: credentials.second })).status).toBe(200)
  const unknown = await call('/unknown')
  expect(unknown.status).toBe(404)
  expect(await unknown.json()).toEqual({ error: 'not_found' })
  expect((await call('/export', { method: 'POST', body: { q: '', invitationId: null, status: null }, jwt: null })).status).toBe(403)

  for (const path of ['/admin', `${ADMIN_API}/summary`, `${ADMIN_API}/participants`, asset!]) {
    const response = await publicWorker.fetch(new Request(`http://127.0.0.1:4173${path}`, { headers }),
      new Proxy({} as Parameters<typeof publicWorker.fetch>[1], { get() { throw new Error('Private asset or data was requested by the public Worker.') } }))
    expect(response.status).toBe(404)
  }
})

test('lists individual participants across groups with protected search, totals and pagination', async () => {
  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    await seedGroup(db, 'Exportação <grupo> & síntese', {
      guests: [{ name: 'Convidado <nominal> & síntese', type: 'REGISTERED', status: 'CONFIRMED' }],
    })
  } finally { await local.dispose() }
  const first = await call('/participants?limit=2')
  expect(first.status).toBe(200)
  expect(first.headers.get('cache-control')).toBe('private, no-store')
  const listing = await first.json() as AdminParticipantsPage
  expect(listing.matching).toBe(listing.confirmed + listing.pending + listing.declined)
  expect(listing.matching).toBeGreaterThan(2)
  const next = await (await call('/participants?limit=2&offset=2')).json() as AdminParticipantsPage
  expect(next.items).toHaveLength(2)
  expect(next.items.every(row => !listing.items.some(firstRow => firstRow.id === row.id))).toBe(true)
  for (const field of ['groupName', 'name'] as const) {
    const row = listing.items.find(row => row.name)!
    const q = encodeURIComponent(row[field]!.toUpperCase())
    const filtered = await (await call(`/participants?q=${q}&status=${row.status}&limit=50`)).json() as AdminParticipantsPage
    expect(filtered.items.some(item => item.id === row.id && item.invitationId === row.invitationId)).toBe(true)
    expect(filtered.items.every(item => item.status === row.status)).toBe(true)
  }
  expect((await call('/participants?status=INVALID')).status).toBe(400)
  expect((await call('/participants?limit=2&limit=3')).status).toBe(400)
  const full: AdminParticipantsPage['items'] = []
  for (let offset = 0; offset < listing.matching; offset += 50) {
    const page = await (await call('/participants?limit=50&offset=' + offset)).json() as AdminParticipantsPage
    full.push(...page.items)
  }
  expect(new Set(full.map(row => row.invitationId)).size).toBeGreaterThan(1)
  const logs = async () => (await (await call('/audit?source=ADMIN&limit=50')).json() as AdminAuditPage).items
  const before = await logs()
  const exported = await call('/export-table', { method: 'POST', body: {} })
  expect(exported.status).toBe(200)
  expect(exported.headers.get('cache-control')).toBe('private, no-store')
  expect(exported.headers.get('content-disposition')).toBe('attachment; filename="respostas-rsvp.html"')
  const html = await exported.text()
  expect([...html.matchAll(/<th scope="col">([^<]+)/g)].map(match => match[1])).toEqual([...RSVP_TABLE_COLUMNS])
  expect([...html.matchAll(/<td data-label="Nome do convidado">/g)]).toHaveLength(listing.matching)
  const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  expect([...html.matchAll(/<td data-label="Nome do convidado">([^<]*)<\/td>\s*<td data-label="Grupo do convite">([^<]*)/g)]
    .map(([, name, group]) => [name, group])).toEqual(full.map(row => [escape(row.name ?? 'Acompanhante sem nome'), escape(row.groupName)]))
  expect([...html.matchAll(/<span class="status ([^"]+)">/g)].map(([, status]) => status)).toEqual(full.map(row => row.status.toLowerCase()))
  expect(html).toContain('Convidado &lt;nominal&gt; &amp; síntese')
  expect(html).not.toMatch(/<(?:script|a|input|form|button)\b|\/convite[#?/]/i)
  const after = await logs()
  expect(after.filter(entry => !before.some(old => old.id === entry.id))[0]).toMatchObject({ action: 'RSVP_EXPORT', result: 'SUCCESS' })
  expect(html).not.toContain('Código do participante')
  expect((await call('/export-table', { method: 'POST', body: {}, jwt: null })).status).toBe(403)
  expect((await call('/export-table', { method: 'POST', body: { status: 'CONFIRMED' } })).status).toBe(400)
})

test('allows one to five explicitly configured unique administrative email addresses', async () => {
  const { origin, credentials, bindings } = runtime()
  const emails = ['operador-a@example.invalid', 'operador-b@example.invalid', 'terceiro@example.invalid',
    'operador-d@example.invalid', 'operador-e@example.invalid', 'operador-f@example.invalid']
  const configured = (list: unknown) => accessConfig({ ...bindings, ACCESS_ALLOWLIST: JSON.stringify(list) })
  for (const size of [1, 2, 3, 4, 5]) {
    const list = emails.slice(0, size)
    const config = configured(list.map(address => address.toUpperCase()))
    expect(config?.allowlist).toEqual(list)
    for (const [index, jwt] of [credentials.valid, credentials.second, credentials.outside].entries()) {
      const request = new Request(`${origin}${ADMIN_API}/session`, { headers: { [ACCESS_ASSERTION_HEADER]: jwt } })
      expect(Boolean(await authorize(request, config!))).toBe(index < size)
    }
  }
  for (const list of [[], emails, [emails[0], emails[0].toUpperCase()], [emails[0], 'invalid'], [emails[0], null],
    { emails }, emails[0]]) expect(configured(list)).toBeUndefined()
  expect(accessConfig({ ...bindings, ACCESS_ALLOWLIST: '[' })).toBeUndefined()
})

test('rejects JWT variants, absent bindings and alternate origins before touching D1 or assets', async () => {
  const { origin, credentials, bindings } = runtime()
  const [head, claims, signature] = credentials.valid.split('.')
  const altered = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(claims, 'base64url').toString()), sub: 'synthetic-altered' })).toString('base64url')
  const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${claims}.`
  const validIdentities = ['valid', 'second', 'sameAccount', 'staleSecond']
  const cases = [null, ...Object.entries(credentials).filter(([name]) => !validIdentities.includes(name)).map(([, token]) => token),
    `${head}.${altered}.${signature}`, none, 'malformed']
  for (const jwt of cases) expect((await call('/invitations', { jwt })).status).toBe(403)
  for (const name of validIdentities) expect((await call('/invitations', { jwt: credentials[name] })).status).toBe(200)

  let accesses = 0
  for (const [requestOrigin, assertion, config] of [
    [origin, credentials.missingKey, bindings],
    [origin, credentials.expired, bindings],
    [origin, credentials.valid, { ...bindings, ACCESS_JWKS_URL: undefined }],
    [origin, credentials.valid, { ...bindings, ACCESS_ALLOWLIST: '[]' }],
    [origin, credentials.valid, { ...bindings, ACCESS_ALLOWLIST: '["operador-a@example.invalid","OPERADOR-A@example.invalid"]' }],
    [origin, credentials.valid, { ...bindings, ACCESS_ALLOWLIST: '["operador-b@example.invalid","operador-c@example.invalid"]' }],
    ['https://alternate.example.invalid', credentials.valid, bindings],
  ] as const) {
    const env = new Proxy(config as Parameters<typeof adminWorker.fetch>[1], { get(target, key, receiver) {
      if (key === 'DB' || key === 'ASSETS') { accesses++; throw new Error('The guard accessed a sensitive binding.') }
      return Reflect.get(target, key, receiver)
    } })
    const response = await adminWorker.fetch(new Request(`${requestOrigin}${ADMIN_API}/invitations`, {
      headers: { [ACCESS_ASSERTION_HEADER]: assertion },
    }), env)
    expect(response.status).toBe(403)
  }
  expect(accesses).toBe(0)
  expect((await call('/invitations', { method: 'POST', body: {}, origin: 'https://outside.example.invalid' })).status).toBe(403)
})

const iso = (ms: number) => new Date(ms).toISOString()
const dbState = () => {
  if (!process.env.ADMIN_TEST_STATE) throw new Error('Missing isolated D1 state.')
  return createFixtureRuntime(process.env.ADMIN_TEST_STATE)
}

test('converts explicit civil date and time and rejects invalid or ambiguous values', async () => {
  for (const [zone, expected] of [['UTC', '2032-02-29T23:59:00.000Z'], ['America/Sao_Paulo', '2032-03-01T02:59:00.000Z'],
    ['America/New_York', '2032-03-01T04:59:00.000Z'], ['Europe/Lisbon', '2032-02-29T23:59:00.000Z']]) {
    expect(expirationInstant('2032-02-29', '23:59', zone)).toBe(expected)
    expect(expirationFields(Date.parse(expected), zone)).toMatchObject({ date: '2032-02-29', time: '23:59' })
  }
  expect(expirationInstant('2030-07-04', '11:59', 'Europe/Lisbon')).toBe('2030-07-04T10:59:00.000Z')
  expect(() => expirationInstant('2030-03-10', '02:30', 'America/New_York')).toThrow(/não existe/)
  expect(() => expirationInstant('2030-11-03', '01:30', 'America/New_York')).toThrow(/ocorre duas vezes/)
  expect(() => expirationInstant('2030-02-29', '23:59', 'UTC')).toThrow(/data válida/)
  expect(() => expirationInstant('2032-02-29', '24:11', 'UTC')).toThrow(/data válida/)
  expect(() => expirationInstant('2030-02-28', '10:00', 'Fuso/inexistente')).toThrow(/fuso IANA/)
  const data = new FormData()
  data.set('expiryDate', '2030-11-03')
  data.set('expiryTime', '01:30')
  data.set('expiryZone', 'America/New_York')
  expect(readExpiration(data, { instant: Date.parse('2030-11-03T06:30:05.123Z'), timeZone: 'America/New_York' })).toBe('2030-11-03T06:30:05.123Z')
})

test('paginates hundreds of group summaries and continues a filtered audit beyond the legacy offset cap', async () => {
  const local = dbState()
  try {
    const db = await local.getD1Database('DB')
    const group = fixture('read')
    const now = Date.now()
    const rows = await Promise.all(Array.from({ length: 205 }, async (_, index) => {
      const id = crypto.randomUUID()
      return db.prepare(`INSERT INTO invitations(id,event_id,group_name,token_hash,state,expires_at,max_attendees,max_additional_guests)
        VALUES (?,?,?,?,?,?,2,0)`).bind(id, group.eventId, `Escala sintética ${String(index).padStart(3, '0')}`, await tokenHash(id),
        index % 2 ? 'REVOKED' : 'ACTIVE', now + HOUR)
    }))
    for (let start = 0; start < rows.length; start += 50) await db.batch(rows.slice(start, start + 50))
    const a = await (await call('/invitations?q=Escala&limit=50&offset=0')).json() as { items: { id: string; timeZone: string }[]; hasMore: boolean }
    const b = await (await call('/invitations?q=Escala&limit=50&offset=200')).json() as typeof a
    expect([a.items.length, a.hasMore, b.items.length, b.hasMore]).toEqual([50, true, 5, false])
    expect(a.items.every(item => item.timeZone === 'America/Sao_Paulo' && !Object.hasOwn(item, 'token_hash') && !Object.hasOwn(item, 'code'))).toBe(true)
    const finalized = await (await call('/invitations?q=Escala&state=FINALIZED&limit=50&offset=100')).json() as typeof a
    expect(finalized.items).toHaveLength(3)
    await db.prepare(`WITH RECURSIVE fixture(n) AS (VALUES(1) UNION ALL SELECT n + 1 FROM fixture WHERE n < 10029)
      INSERT INTO admin_audit(actor_ref,action,invitation_id,event_id,occurred_at,result)
      SELECT ?,'INVITE_UPDATE',?,?,?,'SUCCESS' FROM fixture`).bind('a'.repeat(64), group.invitationId, group.eventId, now).run()
    const filter = `/audit?invitationId=${group.invitationId}&source=ADMIN&limit=25`
    expect((await call(filter, { jwt: null })).status).toBe(403)
    const edge = await (await call(filter + '&offset=10000')).json() as AdminAuditPage
    expect(edge.items).toHaveLength(25)
    expect(edge.nextCursor).toBeTruthy()
    const tail = await (await call(filter + '&before=' + edge.nextCursor)).json() as AdminAuditPage
    expect(tail.items.length).toBeGreaterThanOrEqual(4)
    expect(tail.items.every(item => item.invitationId === group.invitationId && item.source === 'ADMIN'
      && !edge.items.some(previous => previous.id === item.id))).toBe(true)
    expect((await call(filter + '&before=invalid')).status).toBe(400)
  } finally { await local.dispose() }
})

test('summarizes nominal responses, companion capacity and confirmed attendance separately', async () => {
  const local = dbState()
  try {
    const db = await local.getD1Database('DB')
    const summary = async () => (await (await call('/summary')).json()) as AdminSummary
    const before = await summary()
    const group = await seedGroup(db, 'Resumo sintético', { maxAdditional: 6, guests: [
      { type: 'REGISTERED', name: 'Nominal Pendente' },
      { type: 'REGISTERED', name: 'Nominal Confirmado', status: 'CONFIRMED' },
      { type: 'REGISTERED', name: 'Nominal Rejeitado', status: 'DECLINED' },
      { type: 'ADDITIONAL', name: 'Adicional Confirmado', status: 'CONFIRMED' },
      { type: 'ADDITIONAL', name: 'Adicional Legado Pendente' },
      { type: 'ADDITIONAL', name: 'Adicional Legado Rejeitado', status: 'DECLINED' },
      { type: 'ADDITIONAL', name: 'Adicional Removido' },
    ] })
    await seedGroup(db, 'Resumo sintético vazio', { maxAdditional: 2, guests: [] })
    const outside = await seedGroup(db, 'Resumo sintético fora da retenção', { maxAdditional: 3, guests: [
      { type: 'REGISTERED', name: 'Nominal fora da retenção', status: 'CONFIRMED' },
    ] })
    const now = Date.now()
    await db.prepare('UPDATE events SET rsvp_deadline_at = ?, event_at = ?, purge_deadline_at = ? WHERE id = ?')
      .bind(now - 3 * HOUR, now - 2 * HOUR, now - HOUR, outside.eventId).run()
    expect((await call(`/invitations/${group.invitationId}/guests/${group.guests.at(-1)!.id}`, {
      method: 'PATCH', body: { action: 'remove', version: 1 },
    })).status).toBe(204)
    const after = await summary()
    expect({ nominal: after.nominal - before.nominal, additionalSlots: after.additionalSlots - before.additionalSlots,
      available: after.availableAdditionalSlots - before.availableAdditionalSlots, pendingNominal: after.pendingNominal - before.pendingNominal,
      rejected: after.declined - before.declined, confirmed: after.confirmed - before.confirmed,
      confirmedNominal: after.confirmedNominal - before.confirmedNominal, confirmedAdditional: after.confirmedAdditional - before.confirmedAdditional,
    }).toEqual({ nominal: 3, additionalSlots: 8, available: 5, pendingNominal: 1, rejected: 2,
      confirmed: 2, confirmedNominal: 1, confirmedAdditional: 1 })
  } finally { await local.dispose() }
})

test('derives finalized from pending participants and keeps the existing invitation usable', async () => {
  const local = dbState()
  try {
    const db = await local.getD1Database('DB')
    const group = await seedGroup(db, 'Finalização sintética', { maxAdditional: 1, guests: [{ name: 'Nominal Fictício', type: 'REGISTERED' }] })
    const base = `/invitations/${group.invitationId}`
    const state = async () => (await (await call(base)).json()).state
    expect(await state()).toBe('ACTIVE')
    const session = await publicSession(db, group.token)
    expect((await call(`${base}/guests/${group.guests[0].id}`, { method: 'PATCH', body: {
      action: 'update', version: 1, name: 'Nominal Fictício', status: 'CONFIRMED',
    } })).status).toBe(204)
    expect(await state()).toBe('FINALIZED')
    expect((await session.current()).status).toBe(200)
    const list = async (filter: string) => (await (await call(`/invitations?q=${encodeURIComponent(group.groupName)}&state=${filter}`)).json()).items
    expect(await list('FINALIZED')).toHaveLength(1)
    expect(await list('ACTIVE')).toHaveLength(0)
    expect((await call(base + '/guests', { method: 'POST', body: { name: 'Acompanhante Fictício', type: 'ADDITIONAL' } })).status).toBe(201)
    expect(await state()).toBe('ACTIVE')
    await db.prepare('UPDATE invitations SET expires_at = ? WHERE id = ?').bind(Date.now() - 1, group.invitationId).run()
    expect(await state()).toBe('EXPIRED')
    await db.prepare("UPDATE invitations SET state = 'REVOKED' WHERE id = ?").bind(group.invitationId).run()
    expect(await state()).toBe('REVOKED')
  } finally { await local.dispose() }
})

async function publicSession(db: Parameters<typeof invitationApi>[2], secret: string, short = false) {
  const origin = runtime().bindings.PUBLIC_ORIGIN!
  const url = new URL(`${INVITATION_API}/${short ? 'code/' : ''}session`, origin)
  const env = { INVITE_CODE_ORIGIN: origin, INVITE_CODE_DEMO: 'true', INVITE_CODE_PEPPER: runtime().bindings.INVITE_CODE_PEPPER }
  const challengeUrl = new URL(`${INVITATION_API}/code/challenge`, origin)
  const challenge = short ? (await (await invitationApi(new Request(challengeUrl), challengeUrl, db, env)).json() as { proof: string }).proof : undefined
  const response = await invitationApi(new Request(url, { method: 'POST', headers: { Origin: origin,
    ...(short ? { 'Content-Type': 'application/json' } : { Authorization: `Bearer ${secret}` }) },
  body: short ? JSON.stringify({ code: secret, challenge }) : undefined }), url, db, env)
  const headers = new Headers({ Origin: origin })
  if (response.ok) {
    const { context } = await response.json() as { context: string }
    headers.set(RSVP_CONTEXT_HEADER, context)
    headers.set('Cookie', response.headers.get('Set-Cookie')!.split(';')[0])
  }
  return { status: response.status, current: async () => {
    const currentUrl = new URL(`${INVITATION_API}/current`, origin)
    return invitationApi(new Request(currentUrl, { headers }), currentUrl, db)
  }, update: async (guest: string) => {
    const path = new URL(`${INVITATION_API}/guests/${guest}`, origin)
    return invitationApi(new Request(path, { method: 'PATCH', headers: new Headers([...headers, ['Content-Type', 'application/json']]),
      body: JSON.stringify({ action: 'respond', status: 'DECLINED', version: 1 }) }), path, db)
  } }
}

test('issues both credentials once and invalidates sessions on rotation, expiry and revocation', async () => {
  const runtimeDb = dbState()
  try {
    const db = await runtimeDb.getD1Database('DB')
    const settings = { groupName: 'Grupo sintético gestão', maxAttendees: 3, maxAdditionalGuests: 1, expiresAt: iso(Date.now() + HOUR) }
    const initial = await call('/invitations', { method: 'POST', body: { ...settings, eventId: fixture('read').eventId, registered: ['Nominal sintético'] } })
    expect(initial.status).toBe(201)
    const created = await initial.json() as IssuedInvitation
    const link = new URL(created.link)
    expect(link.pathname).toBe('/convite')
    expect(link.origin).toBe(runtime().bindings.PUBLIC_ORIGIN)
    const token = link.hash.slice(1)
    expect(isInvitationToken(token)).toBe(true)
    const hash = await db.prepare('SELECT token_hash, short_code_hash FROM invitations WHERE id = ?').bind(created.id)
      .first<{ token_hash: string; short_code_hash: string }>()
    if (!hash) throw new Error('Missing stored credentials.')
    expect(hash.token_hash === await tokenHash(token)).toBe(true)
    expect(/^[a-f0-9]{64}$/.test(hash.short_code_hash) && !hash.short_code_hash.includes(created.code)).toBe(true)
    const base = `/invitations/${created.id}`
    const result = await call(base)
    const raw = await result.text()
    expect([token, created.code, hash.token_hash, hash.short_code_hash].some(secret => raw.includes(secret))).toBe(false)
    const guests = await (await call(`${base}/guests`)).json() as Page<AdminGuest>
    expect(guests.items).toMatchObject([{ type: 'REGISTERED', name: 'Nominal sintético', status: 'PENDING' }])
    const old = await publicSession(db, token)
    const oldCode = await publicSession(db, created.code, true)
    expect(old.status).toBe(200)
    expect(oldCode.status).toBe(200)

    const rotation = await call(`${base}/rotate`, { method: 'POST', body: { version: 1, expiresAt: null } })
    expect(rotation.status).toBe(200)
    const updated = await rotation.json() as IssuedInvitation
    const rotated = new URL(updated.link).hash.slice(1)
    expect(rotated !== token && isInvitationToken(rotated)).toBe(true)
    expect((await old.current()).status).toBe(404)
    expect((await oldCode.current()).status).toBe(404)
    expect((await publicSession(db, created.code, true)).status).toBe(404)
    expect((await publicSession(db, updated.code, true)).status).toBe(200)
    expect((await old.update(guests.items[0].id)).status).toBe(404)
    const live = await publicSession(db, rotated)
    expect(live.status).toBe(200)
    const expiry = await call(base, { method: 'PATCH', body: { ...settings, version: 2, expiresAt: iso(Date.now() - HOUR) } })
    expect(expiry.status).toBe(204)
    expect((await live.current()).status).toBe(404)
    expect((await call(base, { method: 'PATCH', body: { ...settings, version: 3 } })).status).toBe(409)
    const renewed = await call(`${base}/rotate`, { method: 'POST', body: { version: 3, expiresAt: settings.expiresAt } })
    expect(renewed.status).toBe(200)
    const replacement = await renewed.json() as IssuedInvitation
    const newToken = new URL(replacement.link).hash.slice(1)
    const active = await publicSession(db, newToken)
    expect(active.status).toBe(200)
    expect((await call(`${base}/revoke`, { method: 'POST', body: { version: 4 } })).status).toBe(204)
    expect((await active.current()).status).toBe(404)
    expect((await publicSession(db, replacement.code, true)).status).toBe(404)
    expect((await active.update(guests.items[0].id)).status).toBe(404)
    const audit = await (await call(`/audit?invitationId=${created.id}`)).text()
    expect([newToken, token, rotated, created.code, updated.code, replacement.code, hash.token_hash, hash.short_code_hash]
      .some(secret => audit.includes(secret))).toBe(false)
    expect(audit.includes('INVITE_REVOKE')).toBe(true)
  } finally { await runtimeDb.dispose() }
})

test('writes after the guest deadline, respects concurrent limits and keeps audit and records consistent', async () => {
  const data = fixture('closed')
  const base = `/invitations/${data.invitationId}`
  const runtimeDb = dbState()
  try {
    const db = await runtimeDb.getD1Database('DB')
    const guest = await publicSession(db, data.token)
    expect((await guest.update(data.guests[0].id)).status).toBe(409)
    const results = await Promise.all(data.guests.map(person => call(`${base}/guests/${person.id}`, { method: 'PATCH', body: {
      action: 'update', name: person.name, status: 'CONFIRMED', version: 1,
    } })))
    expect(results.map(response => response.status).sort()).toEqual([204, 409])
    const additions = await Promise.all(['Adicional sintético A', 'Adicional sintético B'].map(name => call(`${base}/guests`, { method: 'POST', body: { name, type: 'ADDITIONAL' } })))
    expect(additions.map(response => response.status).sort()).toEqual([201, 409])
    const invitation = await (await call(base)).json() as AdminInvitation
    expect(invitation).toMatchObject({ confirmed: 1, additional: 1 })
    for (const limits of [{ maxAttendees: 0, maxAdditionalGuests: 1 }, { maxAttendees: 1, maxAdditionalGuests: 0 }]) {
      expect((await call(base, { method: 'PATCH', body: { ...limits, version: 1, groupName: invitation.groupName, expiresAt: iso(invitation.expiresAt) } })).status).toBe(409)
    }
    const saved = await (await call(`${base}/guests`)).json() as Page<AdminGuest>
    const confirmed = saved.items.find(item => item.status === 'CONFIRMED')!
    const additional = saved.items.find(item => item.type === 'ADDITIONAL')!
    expect((await call(`${base}/guests/${additional.id}`, { method: 'PATCH', body: { action: 'replace', version: additional.version, name: 'Substituição sintética', status: 'PENDING' } })).status).toBe(204)
    expect((await call(`${base}/guests/${confirmed.id}`, { method: 'PATCH', body: { action: 'remove', version: confirmed.version } })).status).toBe(204)
    const publicView = await (await guest.current()).text()
    expect(publicView.includes(confirmed.name!) || publicView.includes('ADDITIONAL_REPLACED')).toBe(false)
    const audit = await (await call(`/audit?invitationId=${data.invitationId}`)).json() as Page<AdminAuditEntry>
    const writes = audit.items.filter(item => item.action === 'GUEST_UPDATE')
    expect(writes.filter(item => item.result === 'SUCCESS')).toHaveLength(2)
    expect(writes.filter(item => item.result === 'REJECTED')).toHaveLength(1)
    expect(writes.every(item => item.actor?.length === 64 && item.invitationId === data.invitationId && item.occurredAt > 0)).toBe(true)
    expect(audit.items.some(item => item.action === 'ADDITIONAL_REPLACED')).toBe(true)
  } finally { await runtimeDb.dispose() }
})

test('filters and paginates responses, validates deadlines and exports an audited UTF-8 CSV', async () => {
  const list = await (await call('/invitations?limit=1&state=ACTIVE')).json() as Page<AdminInvitation>
  expect(list.items).toHaveLength(1)
  expect(list.hasMore).toBe(true)
  expect((await call('/invitations?limit=51')).status).toBe(400)
  const data = fixture('deadline')
  const date = `/events/${data.eventId}/deadline`
  expect((await call(date, { method: 'PATCH', body: { version: 1, deadline: '2030-02-03T20:30:00' } })).status).toBe(400)
  expect((await call(date, { method: 'PATCH', body: { version: 1, deadline: '2030-02-03T20:30:00-03:00' } })).status).toBe(204)
  expect((await call(date, { method: 'PATCH', body: { version: 1, deadline: '2030-02-03T20:30:00-03:00' } })).status).toBe(409)
  const events = await (await call('/events')).json() as EventOption[]
  expect(iso(events.find(event => event.id === data.eventId)!.deadline)).toBe('2030-02-03T23:30:00.000Z')

  const report = fixture('read')
  const csv = await call('/export', { method: 'POST', body: { q: 'Relatório', invitationId: report.invitationId, status: 'PENDING' } })
  expect(csv.status).toBe(200)
  expect(csv.headers.get('content-type')).toBe('text/csv; charset=utf-8')
  expect(csv.headers.get('content-disposition')).toContain('attachment')
  expect(csv.headers.get('cache-control')).toBe('private, no-store')
  const bytes = new Uint8Array(await csv.arrayBuffer())
  expect(Array.from(bytes.slice(0, 3))).toEqual([239, 187, 191])
  const text = new TextDecoder().decode(bytes)
  expect(text).toContain('"Grupo fictício Relatório ação"')
  expect(text).toContain(`"'=""Ação"""`)
  expect(text).toContain(report.guests[0].id)
  expect(text.includes(report.token) || text.includes(await tokenHash(report.token))).toBe(false)
  const log = await (await call(`/audit?invitationId=${report.invitationId}`)).json() as Page<AdminAuditEntry>
  expect(log.items.some(entry => entry.action === 'RSVP_EXPORT' && entry.result === 'SUCCESS' && entry.actor)).toBe(true)
})

test('blocks writes at the configured shutdown and hides data after the retention deadline', async () => {
  const data = fixture('deadline')
  const runtimeDb = dbState()
  try {
    const db = await runtimeDb.getD1Database('DB')
    const now = Date.now()
    await db.prepare('UPDATE events SET rsvp_deadline_at = ?, event_at = ?, shutdown_at = ?, purge_deadline_at = ? WHERE id = ?')
      .bind(now - 2000, now - 1000, now - 500, now + HOUR, data.eventId).run()
    const base = `/invitations/${data.invitationId}`
    expect((await call(`${base}/guests`, { method: 'POST', body: { name: 'Pessoa fictícia', type: 'REGISTERED' } })).status).toBe(409)
    expect((await call(base)).status).toBe(200)
    await db.prepare('UPDATE events SET purge_deadline_at = ? WHERE id = ?').bind(now - 1, data.eventId).run()
    expect((await call(base)).status).toBe(404)
    const csv = await call('/export', { method: 'POST', body: { q: '', invitationId: data.invitationId, status: null } })
    expect(await csv.text()).not.toContain(data.groupName)
  } finally { await runtimeDb.dispose() }
})
test('protects recoverable invitation credentials and records only explicitly confirmed dispatches', async () => {
  const { invitationShareKey, openInvitation, sealInvitation } = await import('../../worker/admin/invite-credentials')
  const key = (await invitationShareKey('12'.repeat(32)))!
  const wrongKey = (await invitationShareKey('34'.repeat(32)))!
  const sampleToken = 'A'.repeat(43)
  const sampleHash = await tokenHash(sampleToken)
  const envelope = await sealInvitation(key, 'grupo-fixture', sampleHash, sampleToken, 'TEST-1234')
  expect(envelope).not.toBe(await sealInvitation(key, 'grupo-fixture', sampleHash, sampleToken, 'TEST-1234'))
  await expect(openInvitation(key, 'grupo-fixture', sampleHash, envelope)).resolves.toEqual({ token: sampleToken, code: 'TEST-1234' })
  await expect(openInvitation(key, 'outro-grupo', sampleHash, envelope)).rejects.toThrow()
  await expect(openInvitation(wrongKey, 'grupo-fixture', sampleHash, envelope)).rejects.toThrow()
  await expect(openInvitation(key, 'grupo-fixture', sampleHash, envelope + '00')).rejects.toThrow()

  const legacyRuntime = dbState()
  const legacy = await (async () => {
    try { return await seedGroup(await legacyRuntime.getD1Database('DB'), 'Grupo legado para compartilhamento') }
    finally { await legacyRuntime.dispose() }
  })()
  const legacyPath = `/invitations/${legacy.invitationId}`
  const legacyShare = await (await call(legacyPath + '/share')).json()
  expect(legacyShare.credentials).toBeNull()
  const created = await call('/invitations', { method: 'POST', body: {
    groupName: 'Compartilhamento fictício API', eventId: legacy.eventId,
    expiresAt: new Date(Date.now() + 48 * HOUR).toISOString(), maxAttendees: 2, maxAdditionalGuests: 1, registered: ['Participante sintético'],
  } })
  expect(created.status).toBe(201)
  const issued = await created.json()
  const base = `/invitations/${issued.id}`
  const share = await call(base + '/share')
  expect(share.status).toBe(200)
  expect(share.headers.get('cache-control')).toBe('private, no-store')
  expect(await share.json()).toMatchObject({ credentials: issued, invitation: { dispatchStatus: 'UNSENT', pending: 1 } })
  expect((await call(base + '/share', { jwt: null })).status).toBe(403)
  expect((await call(base + '/dispatches', { jwt: null })).status).toBe(403)
  expect(await (await call(base + '/dispatches')).json()).toEqual({ items: [], hasMore: false })
  const search = await (await call('/invitations/search', { method: 'POST', body: { q: issued.code, dispatch: 'UNSENT' } })).text()
  expect(search).toContain(issued.id)
  expect(search).not.toContain(issued.code)
  expect(search).not.toContain(issued.link)

  const local = dbState()
  try {
    const db = await local.getD1Database('DB')
    const stored = await db.prepare('SELECT share_credentials AS sealed, token_hash AS hash FROM invitations WHERE id=?')
      .bind(issued.id).first<{ sealed: string; hash: string }>()
    expect(stored?.sealed).toMatch(/^v1\.[a-f0-9]+\.[a-f0-9]+$/)
    const token = new URL(issued.link).hash.slice(1)
    expect(stored?.sealed.includes(token)).toBe(false)
    expect(stored?.hash).toBe(await tokenHash(token))
    const legacyRow = await db.prepare('SELECT share_credentials AS sealed FROM invitations WHERE id=?').bind(legacy.invitationId).first()
    expect(legacyRow?.sealed).toBeNull()
  } finally { await local.dispose() }

  const dispatch = { version: 1, channel: 'WHATSAPP', operation: crypto.randomUUID(), confirmed: true }
  const send = (body: object, options: { jwt?: string | null; origin?: string } = {}) =>
    call(base + '/dispatches', { method: 'POST', body, ...options })
  expect((await send(dispatch, { jwt: null })).status).toBe(403)
  expect((await send(dispatch, { origin: 'https://other.example.invalid' })).status).toBe(403)
  expect((await send({ ...dispatch, confirmed: false })).status).toBe(400)
  expect((await send({ ...dispatch, channel: 'SMS' })).status).toBe(400)
  expect((await send(dispatch)).status).toBe(204)
  expect((await send(dispatch)).status).toBe(204)
  expect((await send({ ...dispatch, channel: 'EMAIL', operation: crypto.randomUUID() }, { jwt: runtime().credentials.second })).status).toBe(204)
  const history = await (await call(base + '/dispatches?limit=1')).json()
  expect(history).toMatchObject({ hasMore: true, items: [{ channel: 'EMAIL', occurredAt: expect.any(Number), actor: expect.stringMatching(/^[a-f0-9]{64}$/) }] })
  const next = await (await call(base + '/dispatches?limit=1&offset=1')).json()
  expect(next.items[0].actor).not.toBe(history.items[0].actor)
  expect(await (await call(base + '/share')).json()).toMatchObject({ credentials: issued, invitation: { dispatchStatus: 'SENT', pending: 1 } })

  const rotated = await call(base + '/rotate', { method: 'POST', body: { version: 1, expiresAt: null } })
  expect(rotated.status).toBe(200)
  const replacement = await rotated.json()
  expect(replacement.link).not.toBe(issued.link)
  expect(replacement.code).not.toBe(issued.code)
  expect((await send(dispatch)).status).toBe(409)
  expect(await (await call(base + '/share')).json()).toMatchObject({ credentials: replacement, invitation: { dispatchStatus: 'UNSENT', pending: 1 } })
  expect((await (await call(base + '/dispatches')).json()).items).toHaveLength(2)
  const upgraded = await call(legacyPath + '/rotate', { method: 'POST', body: { version: legacyShare.invitation.version, expiresAt: null } })
  expect(upgraded.status).toBe(200)
  expect(await (await call(legacyPath + '/share')).json()).toMatchObject({ credentials: await upgraded.json() })
})
