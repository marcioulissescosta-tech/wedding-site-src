import { expect, test } from '@playwright/test'
import { openFixture } from './rsvp-fixtures'

const routes = [
  '/', '/historia', '/evento', '/presentes', '/mural',
  '/galeria', '/enviar-fotos', '/convite', '/rsvp', '/privacidade',
] as const

for (const [width, height] of [[320, 780], [390, 844], [768, 1024], [1440, 900]]) {
  test(`public header and footer stay consistent at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openFixture(page)

    for (const route of routes) {
      await page.goto(route)
      const header = page.getByRole('banner')
      const footer = page.getByRole('contentinfo')
      const link = header.locator('nav[aria-label="Principal"] a[href="/historia"]')

      await expect(header).toBeVisible()
      await expect(footer).toHaveClass(/site-public-footer/)
      await expect(footer.getByRole('link', { name: 'Privacidade e retirada de autorização' })).toHaveAttribute('href', '/privacidade')
      await expect(footer).toContainText('Luzia & Marcio')

      const weight = await link.evaluate(element => Number(getComputedStyle(element).fontWeight))
      expect(weight, `navigation weight on ${route}`).toBeGreaterThanOrEqual(600)
      const surface = await footer.evaluate(element => getComputedStyle(element).backgroundColor)
      expect(surface, `footer surface on ${route}`).toBe('rgb(242, 241, 236)')

      expect(await page.evaluate(() => document.documentElement.scrollWidth), `horizontal overflow on ${route}`)
        .toBeLessThanOrEqual(width)

      const toggle = header.locator('.menu-toggle')
      if (await toggle.isVisible()) {
        await toggle.click()
        await expect(header.locator('#site-navigation')).toBeVisible()
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `menu overflow on ${route}`)
          .toBeLessThanOrEqual(width)
      }
    }
  })
}
