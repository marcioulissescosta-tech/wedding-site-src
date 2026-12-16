import { expect, test } from '@playwright/test'
import { ACCESS_ASSERTION_HEADER } from '../../shared/admin'
import type { GuestPhotoReview } from '../../shared/guestPhotos'
import { testPng } from '../../scripts/png-fixture'
import { fixture, runtime } from './helpers'

test('renders private thumbnails in the upload queue and falls back for missing media', async ({ page }, info) => {
  const { origin, credentials } = runtime()
  const eventId = fixture(info.project.name).eventId
  const approvedMedia = crypto.randomUUID()
  const missingMedia = crypto.randomUUID()
  const photo = (status: GuestPhotoReview['status'], title: string, mediaId: string | null): GuestPhotoReview => ({
    id: crypto.randomUUID(), eventId, version: 1, status, title, mediaId, createdAt: Date.now(),
    published: status === 'APPROVED', albumPublished: true, alt: 'Pixels fictícios', caption: '', visibility: 'INVITED',
  })
  const items = [
    photo('APPROVED', 'Envio aprovado fictício', approvedMedia),
    photo('REJECTED', 'Envio rejeitado fictício', null),
    photo('PENDING_REVIEW', 'Envio com arquivo indisponível', missingMedia),
  ]
  await page.route(url => url.origin === origin, route => {
    const { pathname } = new URL(route.request().url())
    if (pathname === '/api/admin/gallery/submissions') return route.fulfill({ json: { items, total: items.length, hasMore: false } })
    if (pathname === '/api/admin/gallery/media/' + approvedMedia) {
      return route.fulfill({ contentType: 'image/png', body: testPng() })
    }
    if (pathname === '/api/admin/gallery/media/' + missingMedia) return route.fulfill({ status: 404 })
    return route.continue({ headers: { ...route.request().headers(), [ACCESS_ASSERTION_HEADER]: credentials.valid } })
  })
  await page.goto(origin + '/galeria')
  await page.getByLabel('Evento da galeria').selectOption(eventId)
  const queue = page.getByRole('region', { name: 'Envios aguardando e já revisados' })
  const approved = queue.getByRole('row').filter({ hasText: items[0].title })
  await approved.scrollIntoViewIfNeeded()
  const thumbnail = approved.locator('.gallery-tile img')
  await expect(thumbnail).toHaveAttribute('src', '/api/admin/gallery/media/' + approvedMedia)
  await expect.poll(() => thumbnail.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(2)
  for (const item of items.slice(1)) {
    const row = queue.getByRole('row').filter({ hasText: item.title })
    await row.scrollIntoViewIfNeeded()
    await expect(row.locator('.gallery-tile')).toHaveText('▧')
    await expect(row.locator('.gallery-tile img')).toHaveCount(0)
  }
})

test('uploads photos, retries only failures and edits albums and photos in the gallery workspace', async ({ page }, info) => {
  const { origin, credentials } = runtime()
  const eventId = fixture(info.project.name).eventId
  const scheduled = fixture('content').eventId
  let successfulUploads = 0
  let attempts = 0
  page.on('response', response => {
    if (response.request().method() === 'PUT' && new URL(response.url()).pathname.endsWith('/upload') && response.ok()) successfulUploads++
  })
  await page.route(url => url.origin === origin, async route => {
    const req = route.request()
    if (new URL(req.url()).pathname === '/api/admin/events') {
      const response = await route.fetch({ headers: { ...req.headers(), [ACCESS_ASSERTION_HEADER]: credentials.valid } })
      const items = await response.json() as { id: string }[]
      return route.fulfill({ response, json: items.map(item =>
        item.id === scheduled ? { ...item, eventAt: Date.UTC(2031, 11, 6, 16, 30), timeZone: 'America/Sao_Paulo' } : item) })
    }
    if (req.method() === 'PUT' && new URL(req.url()).pathname.endsWith('/upload')) {
      attempts++
      if (attempts === 2) return route.fulfill({ status: 503, json: { error: 'temporarily_unavailable' } })
    }
    return route.continue({ headers: { ...req.headers(), [ACCESS_ASSERTION_HEADER]: credentials.valid } })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(origin + '/galeria?tab=albuns')
  const event = page.getByLabel('Evento da galeria')
  await event.selectOption(scheduled)
  await expect(event.locator('option:checked')).toContainText('06/12/2031, 13:30 America/Sao_Paulo')
  await event.selectOption(eventId)
  await expect(event.locator('option:checked')).toContainText('Data do casamento a definir')
  await page.getByRole('button', { name: '+ Novo álbum', exact: true }).click()
  const editor = page.getByRole('region', { name: 'Novo álbum' })
  await editor.getByLabel('Título do álbum').fill('Acervo de teste')
  await editor.getByRole('radio', { name: 'Antes de' }).check()
  await editor.getByRole('button', { name: 'Salvar álbum' }).click()
  await expect(page.getByRole('heading', { name: 'Fotos do álbum: Acervo de teste' })).toBeVisible()
  await page.getByRole('button', { name: 'Adicionar fotos' }).click()
  const upload = page.getByRole('region', { name: 'Adicionar fotos ao álbum' })
  await upload.getByLabel('Escolher arquivos').setInputFiles([
    { name: 'Jardim.png', mimeType: 'image/png', buffer: testPng() },
    { name: 'Montanha.png', mimeType: 'image/png', buffer: testPng() },
  ])
  await upload.getByRole('button', { name: 'Enviar fotos', exact: true }).click()
  await expect(upload.getByText('1 de 2 fotos adicionadas')).toBeVisible()
  await upload.getByRole('button', { name: 'Enviar arquivos pendentes' }).click()
  await expect(upload.getByText('2 de 2 fotos adicionadas')).toBeVisible()
  expect(attempts).toBe(3)
  expect(successfulUploads).toBe(2)
  await upload.getByRole('button', { name: 'Fechar envio' }).click()
  const photos = page.getByRole('region', { name: 'Fotos do álbum' })
  const garden = photos.getByRole('row').filter({ hasText: 'Jardim' })
  await expect(garden).toContainText('Não publicada')
  await expect(garden).toContainText('Privado')
  await garden.scrollIntoViewIfNeeded()
  await expect.poll(() => garden.locator('.gallery-tile img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(2)
  await photos.getByRole('searchbox').fill('Montanha')
  await expect(garden).toHaveCount(0)
  await photos.getByRole('searchbox').clear()
  await garden.getByRole('button', { name: 'Editar foto' }).click()
  const photo = page.getByRole('region', { name: 'Editar foto' })
  await expect(photo.getByLabel('Rótulo da foto')).toHaveValue('Jardim')
  await expect(photo.getByLabel('Texto alternativo (opcional)')).toHaveValue('')
  await photo.getByLabel('Título da foto').fill('Jardim atualizado')
  await photo.getByRole('radio', { name: 'Depois de' }).check()
  await photo.getByRole('button', { name: 'Salvar alterações' }).click()
  const updated = photos.getByRole('row').filter({ hasText: 'Jardim atualizado' })
  await expect(updated).toBeVisible()
  await expect(photos.getByRole('row').nth(1)).toContainText('Montanha')
  if (info.project.name === 'admin-chromium') {
    await page.setViewportSize({ width: 1440, height: 900 })
    const mountain = photos.getByRole('row').filter({ hasText: 'Montanha' })
    await updated.locator('.gallery-drag-handle').dragTo(mountain.locator('[data-label="Ordem"]'))
    await expect(photos.getByRole('row').nth(1)).toContainText('Jardim atualizado')
  } else {
    await updated.getByRole('button', { name: 'Subir Jardim atualizado' }).click()
    await expect(photos.getByRole('row').nth(1)).toContainText('Jardim atualizado')
  }
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  await updated.getByRole('button', { name: 'Publicar', exact: true }).click()
  await page.getByRole('dialog', { name: 'Publicar?' }).getByRole('button', { name: 'Confirmar' }).click()
  await expect(updated.getByRole('button', { name: 'Despublicar' })).toBeVisible()
  await updated.getByRole('button', { name: 'Mover', exact: true }).click()
  const moving = page.getByRole('dialog', { name: 'Mover foto para outro álbum' })
  const destination = moving.getByLabel('Álbum de destino')
  await destination.selectOption({ index: 1 })
  await moving.getByRole('button', { name: 'Mover foto' }).click()
  await expect(photos.getByRole('row').filter({ hasText: 'Jardim atualizado' })).toContainText('Privado')
  await expect(photos.getByRole('row').filter({ hasText: 'Jardim atualizado' }).getByRole('button', { name: 'Despublicar' })).toBeVisible()
})

test('confirms an audience expansion before moving a published photo as unpublished', async ({ page }, info) => {
  const { origin, credentials } = runtime()
  await page.route(url => url.origin === origin, route => route.continue({
    headers: { ...route.request().headers(), [ACCESS_ASSERTION_HEADER]: credentials.valid },
  }))
  await page.goto(origin + '/galeria?tab=fotos')
  await page.getByLabel('Evento da galeria').selectOption(fixture(info.project.name).eventId)
  const photos = page.getByRole('region', { name: 'Fotos do álbum' })
  const albums = photos.getByRole('navigation', { name: 'Álbuns' })
  await albums.getByRole('button', { name: /^Álbum fictício privado/ }).click()
  const row = photos.getByRole('row').filter({ hasText: 'Foto sintética 0-1' })
  await expect(row.getByRole('button', { name: 'Despublicar' })).toBeVisible()
  await row.getByRole('button', { name: 'Mover', exact: true }).click()
  const moving = page.getByRole('dialog', { name: 'Mover foto para outro álbum' })
  await moving.getByLabel('Álbum de destino').selectOption({ label: 'Álbum fictício de convidados' })
  await moving.getByRole('button', { name: 'Mover foto' }).click()
  const confirmation = page.getByRole('dialog', { name: 'Mover foto como não publicada?' })
  await expect(confirmation).toContainText('precisará de nova publicação')
  await confirmation.getByRole('button', { name: 'Cancelar' }).click()
  await expect(moving).toBeVisible()
  await expect(row.getByRole('button', { name: 'Despublicar' })).toBeVisible()
  await moving.getByRole('button', { name: 'Mover foto' }).click()
  await confirmation.getByRole('button', { name: 'Confirmar' }).click()
  await expect(photos.getByRole('heading', { name: 'Fotos do álbum: Álbum fictício de convidados' })).toBeVisible()
  await expect(row).toContainText('Não publicada')
  await expect(row.getByRole('button', { name: 'Publicar', exact: true })).toBeVisible()
})
