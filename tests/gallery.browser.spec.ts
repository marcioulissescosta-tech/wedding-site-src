import { expect, test } from '@playwright/test'
import { INVITED_GALLERY_API } from '../shared/gallery'
import { galleryFixture } from './gallery-fixtures'
import { fixture } from './rsvp-fixtures'

test('requires an invitation for legacy PUBLIC albums and opens accessible photos', async ({ page, hasTouch }) => {
  const { public: publicAlbum, invited, private: privateAlbum } = galleryFixture()
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto('/galeria')
  await expect(page).toHaveURL(/\/convite\?destino=%2Fgaleria$/)
  await expect(page.getByRole('heading', { name: 'Acesso restrito' })).toBeVisible()
  await expect(page.getByText(publicAlbum.title)).toHaveCount(0)
  const group = fixture('gallery')
  await page.goto(`/convite#${group.token}`)
  await expect(page).toHaveURL(/\/galeria$/)
  const gallery = page.getByRole('main')
  const album = gallery.getByRole('button', { name: `Abrir álbum ${publicAlbum.title}` })
  await expect(album).toBeVisible()
  await expect(gallery.getByText(invited.title)).toBeVisible()
  if (hasTouch) await album.tap()
  else { await album.focus(); await page.keyboard.press('Enter') }
  await expect(gallery.getByRole('heading', { name: publicAlbum.title })).toBeFocused()
  const photo = publicAlbum.items[2]
  const control = gallery.getByRole('button', { name: `Ampliar ${photo.title}` })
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
