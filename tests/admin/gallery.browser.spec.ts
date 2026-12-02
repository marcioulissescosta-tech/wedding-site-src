import { expect, test, type Locator } from '@playwright/test'
import { ACCESS_ASSERTION_HEADER } from '../../shared/admin'
import { testPng } from '../../scripts/png-fixture'
import { fixture, runtime } from './helpers'

test('manages albums and private photos in drawers and previews the event preset', async ({ page, hasTouch }, info) => {
  const { origin, credentials } = runtime()
  const eventId = fixture(info.project.name).eventId
  const saves: string[] = []
  page.on('request', request => {
    if (request.method() === 'PATCH' && new URL(request.url()).pathname === '/api/admin/gallery/settings/' + eventId) saves.push(request.url())
  })
  const activate = (target: Locator) => hasTouch ? target.tap() : target.click()
  await page.route(url => url.origin === origin, route => route.continue({
    headers: { ...route.request().headers(), [ACCESS_ASSERTION_HEADER]: credentials.valid },
  }))
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto(origin + '/galeria')
  const event = page.getByLabel('Evento da galeria')
  await event.selectOption(eventId)
  const queue = page.getByRole('region', { name: 'Envios aguardando e já revisados' })
  await expect(queue.getByRole('button', { name: 'Todos', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await queue.getByRole('searchbox', { name: 'Buscar foto' }).fill('Arquivo sem correspondência')
  await expect(queue.getByText('Nenhum registro encontrado.')).toBeVisible()
  await activate(page.getByRole('button', { name: 'Ver álbuns' }))
  const albums = page.getByRole('region', { name: 'Álbuns da galeria' })
  await expect(page).toHaveURL(/tab=albuns/)
  const albumTitle = 'Álbum fictício ' + info.project.name
  await activate(page.getByRole('button', { name: '+ Novo álbum', exact: true }))
  const newAlbum = page.getByRole('dialog', { name: 'Novo álbum', exact: true })
  await newAlbum.getByLabel('Título do álbum').fill(albumTitle)
  await activate(newAlbum.getByRole('button', { name: 'Criar álbum' }))
  const editor = page.getByRole('dialog', { name: albumTitle, exact: true })
  await expect(editor.getByLabel('Visibilidade', { exact: true })).toHaveValue('PRIVATE')
  const photos = editor.getByRole('region', { name: 'Fotos do álbum' })
  await activate(photos.getByRole('button', { name: 'Nova foto' }))
  const create = page.getByRole('dialog', { name: 'Nova foto', exact: true })
  await create.getByLabel('Título da foto').fill('Imagem de teste')
  await create.getByLabel('Texto alternativo da foto').fill('Descrição dos pixels')
  await activate(create.getByRole('button', { name: 'Criar foto' }))
  const detail = page.getByRole('dialog', { name: 'Imagem de teste', exact: true })
  await expect(detail.getByLabel('Visibilidade', { exact: true })).toHaveValue('PRIVATE')
  await expect(detail.getByRole('button', { name: 'Publicar', exact: true })).toBeDisabled()
  await detail.getByLabel('Arquivo de imagem', { exact: false }).setInputFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: testPng() })
  await activate(detail.getByRole('button', { name: 'Enviar imagem' }))
  const preview = detail.getByRole('img', { name: 'Descrição dos pixels' })
  await expect.poll(() => preview.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(2)
  await detail.getByLabel('Visibilidade', { exact: true }).selectOption('PUBLIC')
  await expect(detail.getByText('Permissão combinada com o álbum Privado.')).toBeVisible()
  await activate(detail.getByRole('button', { name: 'Salvar visibilidade' }))
  await activate(page.getByRole('dialog', { name: 'Alterar visibilidade?' }).getByRole('button', { name: 'Confirmar' }))
  await expect(detail.getByLabel('Visibilidade', { exact: true })).toHaveValue('PUBLIC')
  await activate(detail.getByRole('button', { name: 'Publicar', exact: true }))
  await activate(page.getByRole('dialog', { name: 'Publicar na galeria?' }).getByRole('button', { name: 'Confirmar' }))
  await expect(detail.getByRole('button', { name: 'Ocultar', exact: true })).toBeVisible()
  await activate(detail.getByRole('button', { name: 'Fechar painel' }))
  await expect(photos.getByRole('row').filter({ hasText: 'Imagem de teste' })).toBeVisible()
  for (const width of [320, 390, 768, 860, 1440]) {
    await page.setViewportSize({ width, height: 780 })
    for (const container of [editor, photos.locator('.gallery-table')]) {
      const [scroll, client] = await container.evaluate(node => [node.scrollWidth, node.clientWidth])
      expect(scroll, String(width)).toBeLessThanOrEqual(client)
    }
  }
  await page.setViewportSize({ width: 320, height: 780 })
  await activate(editor.getByRole('button', { name: 'Fechar painel' }))
  await albums.getByRole('searchbox', { name: 'Buscar álbum' }).fill(albumTitle)
  await activate(albums.getByRole('button', { name: 'Rascunho', exact: true }))
  await expect(albums.getByRole('row').filter({ hasText: albumTitle })).toHaveCount(1)
  const reopen = albums.getByRole('button', { name: 'Abrir álbum', exact: true })
  if (hasTouch) await reopen.tap()
  else { await reopen.focus(); await page.keyboard.press('Enter') }
  await expect(editor.getByRole('region', { name: 'Fotos do álbum' })).toBeVisible()
  await activate(editor.getByRole('button', { name: 'Fechar painel' }))
  await expect(reopen).toBeFocused()

  await activate(page.getByRole('link', { name: 'Apresentação', exact: true }))
  const settings = page.getByRole('region', { name: 'Apresentação da galeria' })
  await settings.getByLabel('Preset provisório').selectOption('CAROUSEL')
  const presentation = page.getByRole('dialog', { name: 'Prévia da galeria' })
  const previewButton = settings.getByRole('button', { name: 'Pré-visualizar' })
  await activate(previewButton)
  await expect(presentation.getByText('1 de 2')).toBeVisible()
  await expect(presentation.getByRole('img', { name: 'Pixels sintéticos 2-1' })).toBeVisible()
  const next = presentation.getByRole('button', { name: 'Próxima foto' })
  if (hasTouch) await next.tap()
  else { await next.focus(); await page.keyboard.press('Enter') }
  await expect(presentation.getByText('2 de 2')).toBeVisible()
  await expect(presentation.getByRole('img', { name: 'Pixels sintéticos 2-2' })).toBeVisible()
  expect(saves).toEqual([])
  if (hasTouch) await activate(presentation.getByRole('button', { name: 'Fechar painel' }))
  else await page.keyboard.press('Escape')
  await expect(previewButton).toBeFocused()
  await activate(settings.getByRole('button', { name: 'Salvar layout' }))
  await expect(settings.getByText('Carrossel', { exact: true }).last()).toBeVisible()
  expect(saves).toHaveLength(1)
  await page.goBack()
  await expect(albums).toBeVisible()
  await page.goForward()
  await expect(settings).toBeVisible()
  for (const width of [320, 375, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: width === 768 ? 390 : 780 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
})
