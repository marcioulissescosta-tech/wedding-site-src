import { expect, test } from '@playwright/test'
import { INVITED_GALLERY_API } from '../shared/gallery'
import { galleryFixture } from './gallery-fixtures'
import { fixture, openFixture } from './rsvp-fixtures'
import { abstractImage } from '../scripts/demo/image'

test('requires an invitation for legacy PUBLIC albums and opens accessible photos', async ({ page, hasTouch }) => {
  const { public: publicAlbum, invited, private: privateAlbum } = galleryFixture()
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto('/galeria')
  await expect(page).toHaveURL(/\/convite\?destino=%2Fgaleria$/)
  await expect(page.getByRole('heading', { name: 'Acesso por convite' })).toBeVisible()
  await expect(page.getByText(publicAlbum.title)).toHaveCount(0)
  const group = fixture('gallery')
  await page.goto(`/convite#${group.token}`)
  await expect(page).toHaveURL(/\/galeria$/)
  const gallery = page.getByRole('main')
  await expect(gallery.locator('input[type=file]')).toHaveCount(0)
  const album = gallery.getByRole('button', { name: `Abrir álbum ${publicAlbum.title}` })
  await expect(album).toBeVisible()
  await expect(gallery.getByText(invited.title)).toBeVisible()
  if (hasTouch) await album.tap()
  else { await album.focus(); await page.keyboard.press('Enter') }
  await expect(gallery.getByRole('heading', { name: publicAlbum.title })).toBeFocused()
  const photo = publicAlbum.items[2]
  const control = gallery.getByRole('button', { name: `Ampliar ${photo.title}` })
  await control.scrollIntoViewIfNeeded()
  await expect(control.getByRole('img', { name: photo.alt })).toBeVisible()
  if (hasTouch) await control.tap()
  else { await control.focus(); await page.keyboard.press('Enter') }
  const dialog = page.getByRole('dialog', { name: photo.title })
  await expect(dialog.getByRole('img', { name: photo.alt })).toBeVisible()
  for (const width of [320, 375, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: width === 768 ? 390 : 780 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  if (hasTouch) await dialog.getByRole('button', { name: 'Fechar foto' }).tap()
  else {
    await page.keyboard.press('Escape')
    await expect(control).toBeFocused()
  }
  await expect(dialog).toHaveCount(0)
  await gallery.getByRole('button', { name: 'Próximo álbum →' }).click()
  await expect(gallery.getByRole('heading', { name: invited.title })).toBeVisible()
  await gallery.getByRole('button', { name: '← Álbum anterior' }).click()
  await expect(gallery.getByRole('heading', { name: publicAlbum.title })).toBeVisible()
  await gallery.getByRole('button', { name: '← Álbum anterior' }).click()
  await expect(gallery.getByRole('heading', { name: invited.title })).toBeVisible()
  const book = gallery.locator('.book-shell')
  const finger = { pointerType: 'touch', isPrimary: true, clientX: 220, clientY: 100 }
  await book.dispatchEvent('pointerdown', finger)
  await book.dispatchEvent('pointerup', { ...finger, clientX: 90, clientY: 240 })
  await expect(gallery.getByRole('heading', { name: invited.title })).toBeVisible()
  await book.dispatchEvent('pointerdown', finger)
  await book.dispatchEvent('pointerup', { ...finger, clientX: 90, clientY: 105 })
  await expect(gallery.getByRole('heading', { name: publicAlbum.title })).toBeVisible()
  await page.route(`**${INVITED_GALLERY_API}/albums/${invited.id}?*`, async route => {
    const response = await route.fetch()
    const result = await response.json()
    await route.fulfill({ response, json: { ...result, layout: 'CAROUSEL' } })
  })
  await page.goto('/galeria')
  await gallery.getByRole('button', { name: `Abrir álbum ${invited.title}` }).click()
  await expect(gallery.getByRole('img', { name: invited.items[1].alt })).toBeVisible()
  await gallery.getByRole('button', { name: 'Próxima foto' }).click()
  await expect(gallery.getByRole('img', { name: invited.items[2].alt })).toBeVisible()
  await expect(gallery.getByText(privateAlbum.title)).toHaveCount(0)
})
test('sends multiple files after consent and separates receipts from previews', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 760 })
  await openFixture(page, info.project.name)
  await page.goto('/galeria')
  await page.getByRole('link', { name: 'Enviar minhas fotos' }).click()
  await expect(page).toHaveURL(/\/enviar-fotos$/)
  const form = page.getByRole('region', { name: 'Selecione suas fotos' })
  const submit = form.getByRole('button', { name: 'Enviar fotos', exact: true })
  await form.getByLabel('Fotos', { exact: true }).setInputFiles([
    { name: 'forma-ficticia.png', mimeType: 'image/png', buffer: Buffer.from(abstractImage(3)) },
    { name: 'corrompida.png', mimeType: 'image/png', buffer: Buffer.from([80, 75, 3, 4]) },
    { name: 'remover.png', mimeType: 'image/png', buffer: Buffer.from(abstractImage(2)) },
  ])
  await form.getByRole('button', { name: 'Remover foto 3' }).click()
  await expect(form.getByRole('img', { name: 'Prévia local da foto 1' })).toBeVisible()
  const consent = form.getByRole('checkbox')
  await expect(consent).not.toBeChecked()
  await expect(submit).toBeDisabled()
  await consent.check()
  await submit.click()
  await expect(form.getByText('Recebida e aguardando análise.')).toBeVisible()
  await expect(form.getByText('Arquivo inválido ou dimensões incompatíveis.')).toBeVisible()
  const receipts = form.getByRole('region', { name: 'Comprovantes privados' })
  await expect(receipts.getByLabel('Comprovante da foto 1')).toHaveValue(/^[a-f0-9]{64}$/)
  await expect(receipts.getByLabel('Comprovante da foto 2')).toHaveCount(0)
  await form.getByRole('link', { name: 'Voltar à galeria' }).click()
  await expect(page.getByRole('button', { name: 'Abrir álbum Fotos Enviadas' })).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

test('centers a single photo and fits the entire image inside the book', async ({ page }) => {
  const { invited } = galleryFixture()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route(`**${INVITED_GALLERY_API}/albums/${invited.id}?*`, async route => {
    const response = await route.fetch()
    const result = await response.json()
    await route.fulfill({ response, json: { ...result, items: result.items.slice(0, 1) } })
  })
  await openFixture(page, 'gallery')
  await page.goto('/galeria')
  await page.getByRole('button', { name: `Abrir álbum ${invited.title}` }).click()
  const mosaic = page.getByRole('list', { name: 'Fotografias do álbum' })
  const frame = mosaic.getByRole('button')
  const image = frame.getByRole('img')
  await expect(image).toHaveCSS('object-fit', 'contain')
  await expect.poll(() => image.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const bounds = await mosaic.boundingBox()
    const photo = await frame.boundingBox()
    expect(Math.abs(photo!.x + photo!.width / 2 - (bounds!.x + bounds!.width / 2))).toBeLessThan(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
})

test('accepts an active invitation after RSVP and denies a revoked invitation on the upload route', async ({ page }) => {
  await page.goto('/enviar-fotos')
  await expect(page).toHaveURL(/\/convite\?destino=%2Fenviar-fotos$/)
  await page.goto(`/convite#${fixture('gallery').token}`)
  await expect(page).toHaveURL(/\/enviar-fotos$/)
  await expect(page.getByLabel('Fotos', { exact: true })).toBeVisible()

  await page.goto(`/convite#${fixture('galleryRevoked').token}`)
  await expect(page.getByRole('alert')).toContainText('Convite indisponível')
  await page.goto('/enviar-fotos')
  await expect(page.getByRole('heading', { name: 'Acesso por convite' })).toBeVisible()
  await expect(page.locator('input[type=file]')).toHaveCount(0)
})
