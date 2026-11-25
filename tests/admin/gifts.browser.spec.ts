import { expect, test, type Locator } from '@playwright/test'
import { ACCESS_ASSERTION_HEADER } from '../../shared/admin'
import { fixture, runtime } from './helpers'
import { testPng } from '../../scripts/png-fixture'

test('operates the gift editor and protected image with keyboard or touch', async ({ page, hasTouch }, info) => {
  const { origin, credentials } = runtime()
  await page.route(url => url.origin === origin, route => route.continue({
    headers: { ...route.request().headers(), [ACCESS_ASSERTION_HEADER]: credentials.valid },
  }))
  const activate = (locator: Locator) => hasTouch ? locator.tap() : locator.click()
  const title = `Presente sintético ${info.project.name}`
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto(`${origin}/#presentes-admin`)
  const catalog = page.getByRole('region', { name: 'Catálogo de presentes' })
  await catalog.getByLabel('Evento do presente').selectOption(fixture(info.project.name).eventId)
  await catalog.getByRole('textbox', { name: 'Título do presente' }).fill(title)
  await catalog.getByRole('textbox', { name: 'Descrição' }).fill('Item fictício e simbólico')
  await catalog.getByRole('textbox', { name: 'Valor fixo (R$)', exact: true }).fill('12,34')
  await activate(catalog.getByRole('button', { name: 'Criar presente' }))
  const editor = catalog.locator(':scope > details').filter({ hasText: title })
  const disclosure = editor.locator(':scope > summary')
  if (hasTouch) await disclosure.tap()
  else { await disclosure.focus(); await page.keyboard.press('Enter') }
  await editor.getByLabel('Selecionar imagem', { exact: false }).setInputFiles({
    name: 'synthetic.png', mimeType: 'image/png', buffer: testPng(),
  })
  await editor.getByLabel('Texto alternativo da imagem').fill('Imagem sintética')
  await activate(editor.getByRole('button', { name: 'Enviar imagem' }))
  const image = editor.getByRole('img', { name: 'Imagem sintética' })
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(2)
  await activate(editor.getByRole('button', { name: 'Publicar presente', exact: true }))
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading')).toHaveText('Publicar presente?')
  await activate(dialog.getByRole('button', { name: 'Confirmar' }))
  await expect(disclosure).toContainText('Publicado')
  await activate(editor.getByText('Configuração Pix do presente', { exact: true }))
  await expect(editor.getByRole('region', { name: 'Configuração Pix' }).getByLabel('Código de simulação')).toBeVisible()
  for (const width of [320, 375, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: width === 768 ? 390 : 780 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
})
