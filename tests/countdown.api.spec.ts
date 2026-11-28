import { expect, test } from '@playwright/test'
import { EVENT_COUNTDOWN_API, eventCountdown, type EventTiming } from '../shared/eventCountdown'
import { CONTENT_API, INVITED_CONTENT_API } from '../shared/siteContent'
import { RSVP_CONTEXT_HEADER } from '../shared/rsvp'
import { HOUR, seedGroup } from '../scripts/rsvp-fixtures'
import { adminContent } from '../worker/content/admin'
import { fingerprint, type ContentBindings } from '../worker/content/public'
import { createPublicWorker } from '../worker/public/index'
import { databaseRuntime, fixture, sessionHeaders } from './rsvp-fixtures'

test('uses the event civil day across New Year, leap day and daylight saving time', () => {
  const iso = Date.parse
  const calculate = eventCountdown(iso('2032-01-01T18:15:30-03:00'), 'America/Sao_Paulo')
  expect(calculate(iso('2031-12-31T02:00:00Z'))).toEqual({ kind: 'countdown', days: 1, hours: 19, minutes: 15, seconds: 30 })
  expect(calculate(iso('2032-01-01T02:59:59.999Z'))).toEqual({ kind: 'countdown', days: 0, hours: 18, minutes: 15, seconds: 31 })
  for (const instant of ['2032-01-01T03:00:00Z', '2032-01-01T21:15:30Z', '2032-01-02T02:59:59.999Z'])
    expect(calculate(iso(instant))).toEqual({ kind: 'today' })
  expect(calculate(iso('2032-01-02T03:00:00Z'))).toEqual({ kind: 'hidden' })
  expect(eventCountdown(iso('2032-02-29T12:00:00Z'), 'UTC')(iso('2032-02-29T00:00:00Z'))).toEqual({ kind: 'today' })
  const spring = eventCountdown(iso('2030-03-10T18:00:00-04:00'), 'America/New_York')
  expect(spring(iso('2030-03-09T18:00:00-05:00'))).toEqual({ kind: 'countdown', days: 0, hours: 23, minutes: 0, seconds: 0 })
  const fall = eventCountdown(iso('2030-11-03T18:00:00-05:00'), 'America/New_York')
  expect(fall(iso('2030-11-02T18:00:00-04:00'))).toEqual({ kind: 'countdown', days: 1, hours: 1, minutes: 0, seconds: 0 })
  expect(fall(iso('2030-11-04T04:59:59.999Z'))).toEqual({ kind: 'today' })
  expect(fall(iso('2030-11-04T05:00:00Z'))).toEqual({ kind: 'hidden' })
  expect(eventCountdown(0, 'Invalid/Zone')(0)).toEqual({ kind: 'hidden' })
  expect(eventCountdown(Number.NaN, 'UTC')(0)).toEqual({ kind: 'hidden' })
})

test('requires a live session for the selected event and the current approved publication', async () => {
  const runtime = databaseRuntime()
  try {
    const db = await runtime.getD1Database('DB')
    const event = fixture('active').eventId
    const group = await seedGroup(db, 'Contador', { eventId: event })
    const outside = await seedGroup(db, 'Outro evento do contador')
    const now = Date.now()
    const timing: EventTiming = { eventAt: now + 14 * 24 * HOUR, timeZone: 'America/Sao_Paulo' }
    const origin = 'http://127.0.0.1:4173'
    const worker = createPublicWorker()
    const base = { DB: db, ASSETS: { async fetch() { return new Response('<html lang="pt-BR"></html>') } } }
    const approved = { SITE_EVENT_DETAILS_APPROVED: event }
    const dispatch = (request: Request, gate: ContentBindings = approved) => worker.fetch(request, { ...base, ...gate })
    const auth = await sessionHeaders(group.token, origin, dispatch)
    const other = await sessionHeaders(outside.token, origin, dispatch)
    const request = (headers: HeadersInit = auth, path = EVENT_COUNTDOWN_API, method = 'GET', gate: ContentBindings = approved) =>
      dispatch(new Request(origin + path, { headers, method }), gate)
    const checkEmpty = async (response: Response) => {
      expect(response.status).toBe(204)
      expect(await response.text()).toBe('')
    }
    const checkDenied = async (response: Response) => {
      expect(response.status).toBe(404)
      expect(await response.json()).toEqual({ error: 'invitation_unavailable' })
    }
    const adminOrigin = 'http://127.0.0.1:5174'
    const moderate = (action: string, method: string, body: object) => {
      const url = new URL(`/api/admin/content/${event}/event${action}`, adminOrigin)
      return adminContent(new Request(url, { method, headers: { Origin: adminOrigin, 'Content-Type': 'application/json' },
        body: JSON.stringify(body) }), url, db, approved, 'a'.repeat(64))
    }
    const previous = await db.prepare('SELECT rsvp_deadline_at AS deadline FROM events WHERE id=?').bind(event).first<{ deadline: number }>()
    try {
      await checkEmpty(await request())
      await db.prepare('UPDATE events SET event_at=?, rsvp_deadline_at=? WHERE id=?').bind(timing.eventAt, now - HOUR, event).run()
      expect((await moderate('', 'PATCH', { revision: 0, draft: {
        notice: 'Evento fictício de teste.', instructions: '', venue: 'Salão fictício', address: 'Endereço fictício', map: false,
      } })).status).toBe(204)
      await checkEmpty(await request())
      expect((await moderate('/publish', 'POST', { revision: 1, approve: true })).status).toBe(204)

      const response = await request()
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual(timing)
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      expect(response.headers.get('vary')).toBe('Cookie, X-RSVP-Context')
      expect(response.headers.get('x-frame-options')).toBe('DENY')
      expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow, noarchive')
      expect(response.headers.get('referrer-policy')).toBe('no-referrer')
      await checkDenied(await request({}))
      await checkDenied(await request({ Cookie: auth.Cookie }))
      await checkDenied(await request({ [RSVP_CONTEXT_HEADER]: auth[RSVP_CONTEXT_HEADER] }))
      await checkDenied(await request(other))
      expect((await request(auth, EVENT_COUNTDOWN_API, 'HEAD')).status).toBe(405)
      expect((await request(auth, EVENT_COUNTDOWN_API, 'POST')).status).toBe(405)
      expect((await request(auth, EVENT_COUNTDOWN_API + '?event=other')).status).toBe(400)
      await checkEmpty(await request(auth, EVENT_COUNTDOWN_API, 'GET', {}))
      await checkEmpty(await request(auth, EVENT_COUNTDOWN_API, 'GET', { SITE_EVENT_DETAILS_APPROVED: outside.eventId }))
      for (const path of ['/', '/convite', '/privacidade', CONTENT_API, INVITED_CONTENT_API])
        expect(await (await request({}, path)).text()).not.toContain(String(timing.eventAt))

      await db.prepare('UPDATE events SET event_at=? WHERE id=?').bind(timing.eventAt + 1, event).run()
      await checkEmpty(await request())
      await db.prepare("UPDATE events SET event_at=?, time_zone='UTC' WHERE id=?").bind(timing.eventAt, event).run()
      await checkEmpty(await request())
      await db.prepare("UPDATE events SET time_zone='Invalid/Zone' WHERE id=?").bind(event).run()
      const setFingerprint = (value: string) => db.prepare("UPDATE site_content SET event_fingerprint=? WHERE event_id=? AND section='event'").bind(value, event).run()
      await setFingerprint(await fingerprint(timing.eventAt, 'Invalid/Zone'))
      await checkEmpty(await request())
      const past = now - 48 * HOUR
      await db.prepare('UPDATE events SET time_zone=?, event_at=?, rsvp_deadline_at=? WHERE id=?').bind(timing.timeZone, past, past - HOUR, event).run()
      await setFingerprint(await fingerprint(past, timing.timeZone))
      await checkEmpty(await request())
      await db.prepare('UPDATE events SET shutdown_at=? WHERE id=?').bind(now, event).run()
      await checkDenied(await request())
      await db.prepare('UPDATE events SET event_at=?, shutdown_at=NULL WHERE id=?').bind(timing.eventAt, event).run()
      await setFingerprint(await fingerprint(timing.eventAt, timing.timeZone))

      await db.prepare('UPDATE site_content_selection SET event_id=NULL WHERE id=1').run()
      await checkDenied(await request())
      await db.prepare('UPDATE site_content_selection SET event_id=? WHERE id=1').bind(event).run()
      for (const sql of [
        'UPDATE invitation_sessions SET expires_at=1 WHERE context=?',
        'UPDATE invitations SET expires_at=1 WHERE id=?',
        "UPDATE invitations SET state='REVOKED' WHERE id=?",
        'UPDATE invitations SET token_hash=lower(hex(randomblob(32))) WHERE id=?',
      ]) {
        const candidate = await seedGroup(db, 'Sessão afetada', { eventId: event })
        const credentials = await sessionHeaders(candidate.token, origin, dispatch)
        expect((await request(credentials)).status).toBe(200)
        await db.prepare(sql).bind(sql.includes('context') ? credentials[RSVP_CONTEXT_HEADER] : candidate.invitationId).run()
        await checkDenied(await request(credentials))
      }
      expect((await moderate('/unpublish', 'POST', { revision: 2 })).status).toBe(204)
      await checkEmpty(await request())
    } finally {
      await db.batch([
        db.prepare("DELETE FROM site_content WHERE event_id=? AND section='event'").bind(event),
        db.prepare('UPDATE site_content_selection SET event_id=? WHERE id=1').bind(event),
        db.prepare("UPDATE events SET shutdown_at=NULL,event_at=NULL,time_zone='America/Sao_Paulo',rsvp_deadline_at=? WHERE id=?").bind(previous!.deadline, event),
      ])
    }
  } finally { await runtime.dispose() }
})
