import { expect, test } from '@playwright/test'
import { invitationDestination } from '../shared/publicRoutes'
import { INVITATION_ACCESS_API } from '../shared/rsvp'
import { createPublicWorker } from '../worker/public/index'
import { databaseRuntime, fixture, sessionHeaders } from './rsvp-fixtures'
import { HOUR, seedGroup } from '../scripts/rsvp-fixtures'
import { INVITED_CONTENT_API } from '../shared/siteContent'

test('returns only the public health status as JSON', async ({ request }) => {
  const response = await request.get('/api/health')

  expect(response.status()).toBe(200)
  expect(response.headers()['content-type']).toMatch(/^application\/json\b/)
  expect(response.headers()['cache-control']).toBe('no-store')
  expect(response.headers()['referrer-policy']).toBe('no-referrer')
  expect(await response.json()).toEqual({ status: 'ok', service: 'wedding-site' })
})

test('serves the home as a static asset with the referrer policy', async ({ request }) => {
  const response = await request.get('/')

  expect(response.status()).toBe(200)
  expect(response.headers()['content-type']).toMatch(/^text\/html\b/)
  expect(response.headers()['referrer-policy']).toBe('no-referrer')
})

test('allows only the home and technical entry and privacy pages anonymously', async ({ request }) => {
  for (const path of ['/', '/convite', '/privacidade']) {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status()).toBe(200)
    expect(response.headers()['content-type']).toContain('text/html')
  }
  const auth = await sessionHeaders(fixture('active').token)
  for (const path of ['/historia', '/evento', '/presentes', '/galeria', '/mural', '/rsvp', '/enviar-fotos']) {
    const blocked = await request.get(path + '?ignored=https://external.invalid', { maxRedirects: 0 })
    expect(blocked.status()).toBe(302)
    expect(blocked.headers().location).toBe('/convite?destino=' + encodeURIComponent(path))
    expect(blocked.headers()['cache-control']).toBe('private, no-store')
    expect(blocked.headers()['x-robots-tag']).toContain('noindex')
    expect(blocked.headers().vary).toContain('Cookie')
    expect(await blocked.text()).toBe('')
    const allowed = await request.get(path, { headers: { Cookie: auth.Cookie }, maxRedirects: 0 })
    expect(allowed.status()).toBe(200)
    expect(allowed.headers()['cache-control']).toBe('private, no-store')
    expect(allowed.headers()['content-type']).toContain('text/html')
  }
  for (const [path, destination] of [['/hospedagem', '/evento#hospedagem'], ['/nossa-historia', '/historia']]) {
    for (const [headers, location] of [[{}, '/convite?destino=' + encodeURIComponent(destination)], [{ Cookie: auth.Cookie }, destination]] as const) {
      const redirect = await request.get(path + '?destino=https://external.invalid', { headers, maxRedirects: 0 })
      expect(redirect.status()).toBe(302)
      expect(redirect.headers().location).toBe(location)
      expect(redirect.headers()['cache-control']).toBe('private, no-store')
      expect(await redirect.text()).toBe('')
    }
  }
  expect((await request.get(INVITATION_ACCESS_API, { headers: { Cookie: auth.Cookie } })).status()).toBe(404)
  expect(await (await request.get(INVITATION_ACCESS_API, { headers: auth })).json()).toEqual({})
})

test('denies future pages, endpoints and media even when present in static assets', async ({ request }) => {
  const worker = createPublicWorker()
  let assetReads = 0
  const env: Parameters<typeof worker.fetch>[1] = {
    ASSETS: { async fetch() { assetReads++; return new Response('PRIVATE TEST ASSET') } },
    DB: { prepare() { throw new Error('unexpected D1 read') }, async batch() { throw new Error('unexpected D1 batch') } },
  }
  for (const pathname of ['/nova-historia', '/nova-historia.html', '/api/futuro', '/visual/foto-privada.webp', '/assets/index-aBcD1234.js', '/site-assets/foto-aBcD1234.webp', '/index.html', '/mural.html']) {
    const response = await worker.fetch(new Request('http://127.0.0.1:4173' + pathname), env)
    expect(response.status).toBe(404)
    expect((await request.get(pathname)).status()).toBe(404)
  }
  expect(assetReads).toBe(0)
})

test('revalidates legacy destinations and protects editorial content by event', async ({ request }) => {
  const state = databaseRuntime()
  try {
    const db = await state.getD1Database('DB')
    const group = await seedGroup(db, 'Link legado após RSVP', { eventId: fixture('active').eventId })
    const original = await db.prepare('SELECT rsvp_deadline_at AS deadline FROM events WHERE id=?').bind(group.eventId).first<{ deadline: number }>()
    const auth = await sessionHeaders(group.token)
    const outside = await sessionHeaders(fixture('other').token)
    try {
      await db.prepare('UPDATE events SET rsvp_deadline_at=? WHERE id=?').bind(Date.now() - HOUR, group.eventId).run()
      expect((await request.get('/hospedagem', { headers: auth, maxRedirects: 0 })).headers().location).toBe('/evento#hospedagem')
      expect((await request.get(INVITED_CONTENT_API, { headers: auth })).status()).toBe(200)
      expect((await request.get(INVITED_CONTENT_API, { headers: outside })).status()).toBe(404)
      await db.prepare("UPDATE invitations SET state='REVOKED' WHERE id=?").bind(group.invitationId).run()
      const denied = await request.get('/hospedagem', { headers: auth, maxRedirects: 0 })
      expect(denied.headers().location).toBe('/convite?destino=%2Fevento%23hospedagem')
      expect(await denied.text()).toBe('')
      expect((await request.get(INVITED_CONTENT_API, { headers: auth })).status()).toBe(404)
    } finally {
      await db.prepare('UPDATE events SET rsvp_deadline_at=? WHERE id=?').bind(original!.deadline, group.eventId).run()
    }
  } finally { await state.dispose() }
})

for (const path of ['/api', '/api/unknown', '/api/admin', '/api/galeria', '/api/health/', '/convite/rota-inexistente', '/admin', '/visual/inexistente.webp']) {
  test(`returns JSON 404 for ${path}, including browser navigation`, async ({ request }) => {
    const response = await request.get(path, {
      headers: { Accept: 'text/html', 'Sec-Fetch-Mode': 'navigate' },
    })

    expect(response.status()).toBe(404)
    expect(response.headers()['content-type']).toMatch(/^application\/json\b/)
    expect(await response.json()).toEqual({ error: 'not_found' })
  })
}

test('accepts only approved internal content routes as return destinations', () => {
  for (const value of ['https://external.invalid', '//external.invalid', '/\\external.invalid', '/convite',
    '/privacidade', '/galeria?destino=//external.invalid', '/galeria/', '/galeria#fragment', '/nova-pagina'])
    expect(invitationDestination(value)).toBeUndefined()
  expect(invitationDestination('/galeria')).toBe('/galeria')
  expect(invitationDestination('/rsvp')).toBe('/rsvp')
  expect(invitationDestination('/evento#hospedagem')).toBe('/evento#hospedagem')
  expect(invitationDestination('/evento#outro')).toBeUndefined()
})

test('rejects a write to the health endpoint', async ({ request }) => {
  const response = await request.post('/api/health', { data: { status: 'changed' } })

  expect(response.status()).toBe(405)
  expect(response.headers().allow).toBe('GET')
  expect(await response.json()).toEqual({ error: 'method_not_allowed' })
})
