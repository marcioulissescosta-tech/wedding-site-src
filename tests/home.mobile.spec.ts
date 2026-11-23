import { expect, test } from '@playwright/test'

test('opens, closes and navigates the menu by touch', async ({ page }) => {
  await page.goto('/')
  const button = page.getByRole('button', { name: 'Menu' })
  const navigation = page.getByRole('navigation', { name: 'Principal' })
  await expect(button).toHaveAttribute('aria-expanded', 'false')
  await expect(navigation).toBeHidden()
  const closedButton = await button.boundingBox()
  expect(closedButton?.height).toBeGreaterThanOrEqual(44)

  await button.tap()
  await expect(button).toHaveAttribute('aria-expanded', 'true')
  await expect(navigation).toBeVisible()
  expect((await button.boundingBox())?.y).toBe(closedButton?.y)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)
  await button.tap()
  await expect(navigation).toBeHidden()

  await button.tap()
  const link = navigation.getByRole('link', { name: 'Meu convite' })
  expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44)
  await link.tap()
  await expect(page).toHaveURL(/\/convite$/)
  await expect(page.getByText(/Abra o link individual enviado pelos noivos/)).toBeVisible()
  await expect(navigation).toBeHidden()
})
