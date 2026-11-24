import { expect, test, type Locator } from '@playwright/test'
import { ACCESS_ASSERTION_HEADER } from '../../shared/admin'
import { testPng } from '../../scripts/png-fixture'
import { fixture, runtime } from './helpers'

test('edits a gallery and previews a private photo with touch and keyboard controls', async ({ page, hasTouch }, info) => {
  const { origin, credentials } = runtime()
  const activate = (target: Locator) => hasTouch ? target.tap() : target.click()
  await page.route(url => url.origin === origin, route => route.continue({
    headers: { ...route.request().headers(), [ACCESS_ASSERTION_HEADER]: credentials.valid },
  }))
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto(origin + '/#galeria-admin')
  const gallery = page.getByRole('region', { name: 'Galeria', exact: true })
  await gallery.getByLabel('Evento da galeria').selectOption(fixture(info.project.name).eventId)
  const albumTitle = `Álbum fictício ${info.project.name}`
  await activate(gallery.getByText('Novo álbum', { exact: true }))
  await gallery.getByRole('textbox', { name: 'Título do álbum' }).fill(albumTitle)
  await activate(gallery.getByRole('button', { name: 'Criar álbum' }))
  const editor = gallery.getByRole('region', { name: 'Editar álbum' })
  await expect(editor.getByRole('heading', { name: albumTitle })).toBeVisible()
  const photos = editor.getByRole('region', { name: 'Fotos do álbum' })
  await activate(photos.getByText('Nova foto', { exact: true }))
  const create = photos.locator('details').filter({ hasText: 'Nova foto' })
  await create.getByLabel('Título da foto').fill('Imagem de teste')
  await create.getByLabel('Texto alternativo da foto').fill('Descrição dos pixels')
  await activate(create.getByRole('button', { name: 'Criar foto' }))
  const detail = photos.locator('details').filter({ hasText: 'Imagem de teste' })
  const summary = detail.locator('summary')
  if (hasTouch) await summary.tap()
  else { await summary.focus(); await page.keyboard.press('Enter') }
  await expect(detail.getByLabel('Visibilidade')).toHaveValue('PRIVATE')
  await detail.getByLabel('Arquivo de imagem', { exact: false }).setInputFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: testPng() })
  await activate(detail.getByRole('button', { name: 'Enviar imagem' }))
  const preview = detail.getByRole('img', { name: 'Descrição dos pixels' })
  await expect.poll(() => preview.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(2)
  await detail.getByLabel('Visibilidade').selectOption('PUBLIC')
  await expect(detail.getByText('Permissão combinada com o álbum Privado.')).toBeVisible()
  await activate(detail.getByRole('button', { name: 'Salvar visibilidade' }))
  await activate(page.getByRole('dialog').getByRole('button', { name: 'Confirmar' }))
  await expect(detail.getByLabel('Visibilidade')).toHaveValue('PUBLIC')
  const settings = gallery.getByRole('region', { name: 'Layout da galeria' })
  await settings.getByLabel('Preset provisório').selectOption('CAROUSEL')
  await activate(settings.getByRole('button', { name: 'Salvar layout' }))
  await expect(settings.getByLabel('Preset provisório')).toHaveValue('CAROUSEL')
  for (const width of [320, 375, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: width === 768 ? 390 : 780 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
})
