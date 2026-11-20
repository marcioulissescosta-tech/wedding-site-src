import { expect, test } from '@playwright/test'

test('opens the health endpoint by touch on the mobile layout', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1, name: 'Luzia e Marcio' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  )
  const link = page.getByRole('link', { name: 'Consultar status da API' })
  expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44)

  const health = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/health')
  await link.tap()
  expect((await health).status()).toBe(200)
  await expect(page).toHaveURL(/\/api\/health$/)
})
