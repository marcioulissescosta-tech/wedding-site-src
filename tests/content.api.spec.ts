import { expect, test } from '@playwright/test'
import { CONTENT_API, INVITED_CONTENT_API, type SiteContent } from '../shared/siteContent'
import { syntheticStory } from '../scripts/site-content-fixtures'
import { adminContent } from '../worker/content/admin'
import { databaseRuntime, fixture, sessionHeaders } from './rsvp-fixtures'

test('exposes only an approved snapshot on the public Worker with no cache or mutations', async ({ request }) => {
  const response = await request.get(CONTENT_API)
  expect(response.ok()).toBe(true)
  expect(response.headers()['cache-control']).toBe('no-store')
  const projected = await response.json() as SiteContent
  expect(projected).toEqual({})
  expect((await request.get(INVITED_CONTENT_API)).status()).toBe(404)
  const auth = await sessionHeaders(fixture('active').token)
  const invited = await request.get(INVITED_CONTENT_API, { headers: auth })
  expect(await invited.json()).toEqual({ story: syntheticStory })
  expect(invited.headers()['cache-control']).toBe('private, no-store')
  expect((await request.get(CONTENT_API, { headers: auth })).ok()).toBe(true)
  expect((await request.post(CONTENT_API, { data: {} })).status()).toBe(405)
  expect((await request.get(CONTENT_API + '?eventId=fixture-not-public')).status()).toBe(400)
  expect((await request.get('/api/admin/content/selection')).status()).toBe(404)
  expect((await request.get('/api/content/preview')).status()).toBe(404)
})

test('shows newly approved D1 content on reload and removes it after withdrawal without building again', async ({ page }) => {
  const local = databaseRuntime()
  try {
    const db = await local.getD1Database('DB')
    const event = fixture('active').eventId
    const base = 'http://127.0.0.1:5174'
    const mutate = (action: string, method: string, body: object) => {
      const url = new URL(`/api/admin/content/${event}/home${action}`, base)
      return adminContent(new Request(url, { method, headers: { Origin: base, 'Content-Type': 'application/json' },
        body: JSON.stringify(body) }), url, db, {}, 'a'.repeat(64))
    }
    const intro = 'Texto sintético publicado durante o teste.'
    const text = page.getByText(intro, { exact: true })
    await page.goto('/')
    expect((await mutate('', 'PATCH', { revision: 0, draft: { headline: '', welcome: '', introduction: intro } })).status).toBe(204)
    await page.reload()
    await expect(text).toHaveCount(0)
    expect((await mutate('/publish', 'POST', { revision: 1, approve: true })).status).toBe(204)
    try {
      await page.reload()
      await expect(text).toBeVisible()
    } finally {
      expect((await mutate('/unpublish', 'POST', { revision: 2 })).status).toBe(204)
    }
    await page.reload()
    await expect(page.getByText('Mensagem de boas-vindas provisória')).toBeVisible()
    await expect(text).toHaveCount(0)
  } finally { await local.dispose() }
})
