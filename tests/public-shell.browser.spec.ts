import { expect, test, type Locator } from '@playwright/test'
import { openFixture } from './rsvp-fixtures'

const routes = [
  '/', '/historia', '/evento', '/presentes', '/mural',
  '/galeria', '/enviar-fotos', '/games', '/convite', '/rsvp', '/privacidade',
] as const

for (const [width, height] of [[320, 780], [390, 844], [768, 1024], [1440, 900]]) {
  test(`public header and footer stay consistent at ${width}x${height}`, async ({ page, hasTouch }) => {
    await page.setViewportSize({ width, height })
    await openFixture(page)
    const measure = (element: Locator) => element.evaluate(node => {
      const style = getComputedStyle(node)
      return [style.font, style.color, style.backgroundColor, style.padding, style.borderBottomWidth]
    })
    const header = page.getByRole('banner')
    const footer = page.getByRole('contentinfo')
    const toggle = header.getByRole('button', { name: 'Menu' })
    const nav = header.getByRole('navigation', { name: 'Principal' })
    let expected: { header: string[]; links: string[][]; footer: string[]; height: number } | undefined

    for (const route of routes) {
      expect((await page.goto(route))?.status()).toBe(200)
      await expect(footer.getByRole('link', { name: 'Privacidade e retirada de autorização' })).toHaveAttribute('href', '/privacidade')
      await expect(footer).toContainText('Luzia & Marcio')
      expect(await page.evaluate(() => document.documentElement.scrollWidth), route).toBeLessThanOrEqual(width)
      const height = (await header.boundingBox())!.height
      const mobile = width <= 760
      if (mobile) {
        await expect(nav).toBeHidden()
        await expect(header.getByRole('link', { name: 'Meu Convite' })).toHaveAttribute('href', '/convite')
        if (hasTouch) await toggle.tap()
        else await toggle.press('Enter')
      }
      await expect(nav).toBeVisible()
      const links = await nav.getByRole('link').all()
      expect(links.length).toBe(8)
      await expect(nav.getByRole('link', { name: 'Privacidade' })).toHaveCount(0)
      await expect(nav.getByRole('link', { name: 'Meu Convite' })).toHaveAttribute('href', '/convite')
      const actual = { header: await measure(header), links: await Promise.all(links.map(measure)), footer: await measure(footer), height }
      expect(actual.links.map(([font, , , padding, border]) => [font, padding, border]).slice(0, -1))
        .toEqual(Array(links.length - 1).fill([actual.links[0][0], actual.links[0][3], actual.links[0][4]]))
      // Home uses a photo overlay. Compare its layout and check its theme separately.
      if (route === '/') {
        expect(actual.header[2]).toBe(mobile ? 'rgb(39, 55, 49)' : 'rgba(0, 0, 0, 0)')
        expect(actual.links[0][1]).toBe('rgb(255, 255, 255)')
        expect(actual.links.at(-1)?.[2]).toBe('rgb(255, 254, 252)')
      }
      const comparison = {
        ...actual,
        header: actual.header.filter((_, index) => index !== 2),
        links: actual.links.map(([font, , , padding, border]) => [font, padding, border]),
      }
      expected ??= comparison
      expect(comparison, route).toEqual(expected)

      expect(await page.evaluate(() => document.documentElement.scrollWidth), `menu aberto: ${route}`).toBeLessThanOrEqual(width)
      if (mobile) {
        if (hasTouch) await toggle.tap()
        else {
          await links[1].press('Escape')
          await expect(toggle).toBeFocused()
        }
        await expect(nav).toBeHidden()
      }
    }
  })
}

test('keeps the desktop navigation and invitation inside the narrow desktop viewport', async ({ page }) => {
  await openFixture(page)
  for (const path of ['/', '/historia', '/convite']) {
    await page.goto(path)
    const nav = page.getByRole('navigation', { name: 'Principal' })
    for (const width of [761, 768, 780, 799, 800]) {
      await page.setViewportSize({ width, height: 700 })
      await expect(nav).toBeVisible()
      const invite = await nav.getByRole('link', { name: 'Meu Convite' }).boundingBox()
      expect(invite!.x + invite!.width).toBeLessThanOrEqual(width)
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(width)
    }
  }
})
