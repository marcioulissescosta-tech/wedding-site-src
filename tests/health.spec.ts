import { expect, test } from '@playwright/test'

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

test('serves public links requested directly, without a navigation header', async ({ request }) => {
  const response = await request.get('/evento')

  expect(response.status()).toBe(200)
  expect(response.headers()['content-type']).toMatch(/^text\/html\b/)
  expect(response.headers()['referrer-policy']).toBe('no-referrer')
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

test('rejects a write to the health endpoint', async ({ request }) => {
  const response = await request.post('/api/health', { data: { status: 'changed' } })

  expect(response.status()).toBe(405)
  expect(response.headers().allow).toBe('GET')
  expect(await response.json()).toEqual({ error: 'method_not_allowed' })
})
