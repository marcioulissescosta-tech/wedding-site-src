import { expect, test } from '@playwright/test'

for (const [width, height] of [[320, 640], [375, 667], [390, 844], [844, 390], [768, 1024], [1280, 800]]) {
  test(`keeps the home usable at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')

    await expect(page.getByRole('heading', { level: 1, name: 'Luzia e Marcio' })).toBeVisible()
    const event = page.getByRole('region', { name: 'Informações do evento' })
    await expect(event.getByText('Data e horário', { exact: true })).toBeVisible()
    await expect(event.getByText('Local', { exact: true })).toBeVisible()
    await expect(event.getByText('A definir', { exact: true })).toHaveCount(2)
    const link = page.getByRole('link', { name: 'Consultar status da API' })
    await link.scrollIntoViewIfNeeded()
    await expect(link).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  })
}

test('shows keyboard focus and opens the health endpoint', async ({ page }) => {
  await page.goto('/')
  const link = page.getByRole('link', { name: 'Consultar status da API' })
  await expect(link).toBeVisible()

  await page.keyboard.press('Tab')
  await expect(link).toBeFocused()
  await expect(link).toHaveCSS('outline-style', 'solid')

  const health = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/health')
  await page.keyboard.press('Enter')
  expect((await health).status()).toBe(200)
  await expect(page).toHaveURL(/\/api\/health$/)
})
