import { expect, test, type Locator } from '@playwright/test'
import { ACCESS_ASSERTION_HEADER } from '../../shared/admin'
import { runtime } from './helpers'
import { messageFixtures } from './messages-fixtures'

test('filters protected messages and moderates with confirmation using touch or keyboard', async ({ page, hasTouch }, info) => {
  const { origin, credentials } = runtime()
  await page.route(url => url.origin === origin, route => route.continue({
    headers: { ...route.request().headers(), [ACCESS_ASSERTION_HEADER]: credentials.valid },
  }))
  const activate = (target: Locator) => hasTouch ? target.tap() : target.click()
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto(origin + '/#mensagens-admin')
  const section = page.getByRole('region', { name: 'Mensagens de votos' })
  const { privateBody, browserMessages } = messageFixtures()
  const body = browserMessages[info.project.name]
  const row = section.getByRole('listitem').filter({ hasText: body })
  const filter = section.getByLabel('Filtrar mensagens')
  await expect(row.getByText(body)).toBeVisible()
  await expect(section.getByText(privateBody)).toHaveCount(0)
  await filter.selectOption('PRIVATE')
  await expect(section.getByText(privateBody)).toBeVisible()
  await expect(section.getByRole('button', { name: 'Aprovar publicação', exact: true })).toHaveCount(0)
  await filter.selectOption('queue')
  const approve = row.getByRole('button', { name: 'Aprovar publicação', exact: true })
  if (hasTouch) await approve.tap()
  else { await approve.focus(); await page.keyboard.press('Enter') }
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading')).toHaveText('Aprovar publicação no mural?')
  await activate(dialog.getByRole('button', { name: 'Confirmar' }))
  await expect(row).toHaveCount(0)
  await filter.selectOption('APPROVED')
  await expect(row.getByText(body)).toBeVisible()
  await activate(row.getByRole('button', { name: 'Despublicar do mural' }))
  await activate(dialog.getByRole('button', { name: 'Confirmar' }))
  await expect(row).toHaveCount(0)
  await filter.selectOption('UNPUBLISHED')
  await expect(row.getByText(body)).toBeVisible()
  for (const width of [320, 375, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: width === 768 ? 390 : 780 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
})
