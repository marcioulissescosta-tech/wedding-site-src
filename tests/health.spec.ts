import { expect, test } from '@playwright/test'
import { invitationDestination } from '../shared/publicRoutes'
import { INVITATION_ACCESS_API } from '../shared/rsvp'
import { createPublicWorker } from '../worker/public/index'
import { fixture, sessionHeaders } from './rsvp-fixtures'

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
  for (const path of ['/nossa-historia', '/evento', '/hospedagem', '/presentes', '/galeria', '/mural']) {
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
})

test('rejects a write to the health endpoint', async ({ request }) => {
  const response = await request.post('/api/health', { data: { status: 'changed' } })

  expect(response.status()).toBe(405)
  expect(response.headers().allow).toBe('GET')
  expect(await response.json()).toEqual({ error: 'method_not_allowed' })
})
