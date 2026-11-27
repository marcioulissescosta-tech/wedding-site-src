import { expect, test } from '@playwright/test'
import { ACCESS_ASSERTION_HEADER } from '../../shared/admin'
import { ADMIN_CONTENT_API, CONTENT_API, INVITED_CONTENT_API, eventDate, type SiteContent } from '../../shared/siteContent'
import { createFixtureRuntime } from '../../scripts/rsvp-fixtures'
import { adminContent } from '../../worker/content/admin'
import { publicContent } from '../../worker/content/public'
import { externalOrigin, eventDetails } from '../../worker/content/validation'
import adminWorker from '../../worker/admin/index'
import { invitationApi } from '../../worker/public/rsvp/api'
import { sessionHeaders } from '../rsvp-fixtures'
import { call, fixture, runtime } from './helpers'

const path = (id: string, section: string) => `/content/${id}/${section}`
const save = (route: string, revision: number, draft: object) => call(route, { method: 'PATCH', body: { revision, draft } })
const publish = (route: string, revision: number, jwt?: string) => call(route + '/publish', { method: 'POST', body: { revision, approve: true }, jwt })
const notice = { notice: 'Aviso sintético', instructions: 'Orientação fictícia', venue: '', address: '', map: false }
const home = { headline: 'Chamada de teste', welcome: 'Bem-vindos à prévia fictícia', introduction: 'Primeira linha.\nSegunda linha com acentuação.' }

async function select(id: string) {
  const state = await (await call('/content/selection')).json() as { revision: number }
  return call('/content/selection', { method: 'POST', body: { eventId: id, revision: state.revision, approve: true } })
}

test('isolates event snapshots, previews exact revisions and audits the two Access identities', async () => {
  const first = fixture('content').eventId
  const second = fixture('contentOther').eventId
  const route = path(first, 'home')
  const { bindings, credentials } = runtime()
  expect((await call(route, { jwt: null })).status).toBe(403)
  expect((await call(route + '/preview?revision=1', { jwt: credentials.outside })).status).toBe(403)
  expect((await call(route + '/publish', { jwt: credentials.badSignature, method: 'POST', body: { revision: 1, approve: true } })).status).toBe(403)
  const alternate = new Request('http://localhost:4173' + ADMIN_CONTENT_API + '/selection', { headers: { [ACCESS_ASSERTION_HEADER]: credentials.valid } })
  expect((await adminWorker.fetch(alternate, bindings as Parameters<typeof adminWorker.fetch>[1])).status).toBe(403)
  expect((await call(route, { origin: 'https://other.example.invalid', method: 'PATCH', body: { revision: 0, draft: home } })).status).toBe(403)
  expect((await select(first)).status).toBe(204)
  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    const url = new URL(CONTENT_API, 'https://public.example.invalid')
    const publicRead = async () => {
      const response = await publicContent(new Request(url), url, db, {})
      expect(response.headers.get('cache-control')).toBe('no-store')
      return await response.json() as SiteContent
    }
    expect((await save(route, 0, home)).status).toBe(204)
    expect(await publicRead()).toEqual({})
    const preview = await call(route + '/preview?revision=1', { jwt: credentials.second })
    expect((await preview.json()).draft).toEqual(home)
    expect(preview.headers.get('cache-control')).toBe('private, no-store')
    expect((await call(route + '/publish', { method: 'POST', body: { revision: 1, approve: false } })).status).toBe(400)
    const races = await Promise.all([publish(route, 1, credentials.second), publish(route, 1, credentials.second)])
    expect(races.map(response => response.status).sort()).toEqual([204, 409])
    expect(await publicRead()).toEqual({ home })
    const next = { ...home, welcome: 'Revisão fictícia posterior' }
    expect((await save(route, 2, next)).status).toBe(204)
    expect(await publicRead()).toEqual({ home })
    expect((await call(route + '/preview?revision=2')).status).toBe(409)
    expect((await publish(route, 2)).status).toBe(409)
    expect((await (await call(route + '/preview?revision=3')).json()).draft).toEqual(next)
    expect((await publish(route, 3)).status).toBe(204)
    expect(await publicRead()).toEqual({ home: next })
    const story = { blocks: [{ title: 'História de outro evento fictício', body: 'Texto sintético.' }] }
    expect((await save(path(second, 'story'), 0, story)).status).toBe(204)
    expect((await publish(path(second, 'story'), 1)).status).toBe(204)
    expect((await select(second)).status).toBe(204)
    expect(await publicRead()).toEqual({})
    const guestUrl = new URL(INVITED_CONTENT_API, url)
    const auth = await sessionHeaders(fixture('contentOther').token, url.origin, req => invitationApi(req, new URL(req.url), db))
    expect(await (await publicContent(new Request(guestUrl, { headers: auth }), guestUrl, db, {}, true)).json()).toEqual({ story })
    const before = await db.prepare('SELECT rsvp_deadline_at AS deadline FROM events WHERE id = ?').bind(second).first<{ deadline: number }>()
    const now = Date.now()
    await db.prepare('UPDATE events SET rsvp_deadline_at = ?, event_at = ?, shutdown_at = ? WHERE id = ?').bind(now - 30, now - 20, now - 10, second).run()
    try {
      expect(await publicRead()).toEqual({})
      await db.prepare('UPDATE events SET shutdown_at = NULL, purge_deadline_at = ? WHERE id = ?').bind(now - 10, second).run()
      expect(await publicRead()).toEqual({})
      expect((await call(path(second, 'story'))).status).toBe(404)
    } finally {
      await db.prepare('UPDATE events SET rsvp_deadline_at = ?, event_at = NULL, shutdown_at = NULL, purge_deadline_at = NULL WHERE id = ?')
        .bind(before!.deadline, second).run()
    }
    expect((await select(first)).status).toBe(204)
    expect((await call(route + '/unpublish', { method: 'POST', body: { revision: 4 } })).status).toBe(204)
    expect(await publicRead()).toEqual({})
    expect((await (await call(route)).json()).draft).toEqual(next)
    expect((await call(route, { method: 'DELETE', body: { revision: 5 } })).status).toBe(204)
    expect((await (await call(route)).json()).draft).toBeNull()
    const audit = await (await call(path(first, 'audit'))).json() as { items: { action: string; actor: string; result: string }[] }
    const saveActor = audit.items.find(entry => entry.action === 'SAVE')?.actor
    const publishActors = new Set(audit.items.filter(entry => entry.action === 'PUBLISH' && entry.result === 'SUCCESS').map(entry => entry.actor))
    expect(publishActors.size).toBe(2)
    expect(publishActors.has(saveActor!)).toBe(true)
    expect(JSON.stringify(audit)).not.toContain(home.introduction)
  } finally { await local.dispose() }
})

test('strictly validates text, links and FAQ while retaining accent and list order', async () => {
  const event = fixture('contentOther').eventId
  expect((await save(path(event, 'home'), 0, { ...home, welcome: '<img src=x onerror=alert(1)>' })).status).toBe(400)
  expect((await save(path(event, 'home'), 0, { ...home, headline: 'x'.repeat(121) })).status).toBe(400)
  expect((await save(path(event, 'home'), 0, { ...home, headline: '/convite#' + 'a'.repeat(43) })).status).toBe(400)
  for (const url of ['javascript:alert(1)', 'data:text/html,foo', 'http://example.com', 'https://example.com@redirect.com', 'https://www.google.com/url?q=evil', 'https://127.0.0.1/', 'https://fake.invalid']) {
    expect(externalOrigin(url)).toBeUndefined()
    expect((await save(path(event, 'lodging'), 0, { items: [{ title: 'Teste', body: 'Sintético', kind: 'TRANSPORT', url }] })).status).toBe(400)
  }
  expect((await save(path(event, 'lodging'), 0, { items: [{ title: 'Teste', body: 'Sintético', kind: 'TRANSPORT', url: 'https://example.com' }] })).status).toBe(204)
  expect((await (await call(path(event, 'lodging'))).json()).draft.items[0].url).toBe('https://example.com/')
  const entries = { items: [{ question: 'Onde está o mapa?', answer: 'Em preparação.' }, { question: 'Há transporte?', answer: 'Orientação sintética.' }] }
  expect((await save(path(event, 'faq'), 0, { items: [entries.items[1], { question: 'HA TRANSPORTE', answer: 'Duplicada' }] })).status).toBe(400)
  expect((await save(path(event, 'faq'), 0, entries)).status).toBe(204)
  expect((await (await call(path(event, 'faq') + '/preview?revision=1')).json()).draft).toEqual(entries)
})

test('gates event facts and map on DEC-010, valid operational data and review of the same timestamp', async () => {
  const event = fixture('content').eventId
  expect((await select(event)).status).toBe(204)
  const route = path(event, 'event')
  const fakeFacts = { ...notice, venue: 'Cenário fictício de teste', address: 'Referência sintética sem endereço real', map: true }
  expect((await save(route, 0, { ...fakeFacts, eventAt: 1234 })).status).toBe(400)
  expect((await save(route, 0, fakeFacts)).status).toBe(204)
  expect((await publish(route, 1)).status).toBe(409)
  expect((await (await call(route + '/preview?revision=1')).json()).eventPreview.details).toBeNull()
  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    const before = (await db.prepare('SELECT rsvp_deadline_at AS deadline, event_at AS eventAt, time_zone AS timeZone FROM events WHERE id = ?')
      .bind(event).first<{ deadline: number; eventAt: number | null; timeZone: string }>())!
    expect(before.eventAt).toBeNull()
    expect(eventDetails(fakeFacts, before.deadline, 'Zona/Inexistente')).toBeUndefined()
    expect(eventDetails({ ...fakeFacts, address: '' }, before.deadline, before.timeZone)).toBeUndefined()
    const localEnv = { SITE_EVENT_DETAILS_APPROVED: event }
    const adminUrl = new URL('/api/admin' + route + '/publish', runtime().origin)
    const enabledPublish = () => adminContent(new Request(adminUrl, { method: 'POST',
      headers: { Origin: adminUrl.origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: 1, approve: true }) }),
    adminUrl, db, localEnv, 'a'.repeat(64))
    expect((await enabledPublish()).status).toBe(409)
    const instant = before.deadline + 60_000
    await db.prepare('UPDATE events SET event_at = ? WHERE id = ?').bind(instant, event).run()
    try {
      expect((await enabledPublish()).status).toBe(204)
      const url = new URL(INVITED_CONTENT_API, 'https://public.example.invalid')
      const headers = await sessionHeaders(fixture('content').token, url.origin, request => invitationApi(request, new URL(request.url), db))
      const current = async (env = {}) => (await (await publicContent(new Request(url, { headers }), url, db, env, true)).json() as SiteContent).event
      expect((await current())?.details).toBeNull()
      const facts = (await current(localEnv))?.details
      expect(facts).toMatchObject({ eventAt: instant, timeZone: before.timeZone })
      expect(new URL(facts!.mapUrl!).searchParams.get('query')).toBe(fakeFacts.address)
      expect(eventDate(instant, before.timeZone) === eventDate(instant, 'UTC')).toBe(false)
      await db.prepare('UPDATE events SET event_at = ? WHERE id = ?').bind(instant + 60_000, event).run()
      expect((await current(localEnv))?.details).toBeNull()
      expect((await db.prepare('SELECT rsvp_deadline_at AS deadline FROM events WHERE id = ?').bind(event).first())?.deadline).toBe(before.deadline)
    } finally { await db.prepare('UPDATE events SET event_at = NULL WHERE id = ?').bind(event).run() }
    expect((await call(route + '/unpublish', { method: 'POST', body: { revision: 2 } })).status).toBe(204)
    expect((await save(route, 3, notice)).status).toBe(204)
    expect((await publish(route, 4)).status).toBe(204)
  } finally { await local.dispose() }
})
