import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { expect, type Locator } from '@playwright/test'
import type { Page } from '../../shared/admin.ts'
import type { AlbumAdmin, PhotoAdmin } from '../../shared/gallery.ts'
import type { GuestPhotoReview } from '../../shared/guestPhotos.ts'
import { MAIN_EVENT } from './constants.ts'
import { shortcuts } from './fixtures.ts'
import { abstractImage } from './image.ts'
import { bindLocal, closeServer, demoContext, launchDemoBrowser, prepareDemo, runDemoWorkers } from './runtime.ts'

const [file, stage, captureRoot = '.wrangler/handoff-024f-visual'] = process.argv.slice(2)
if (!file || !['antes', 'depois'].includes(stage)) throw new Error('Informe o HTML original e a etapa antes ou depois.')
const after = stage === 'depois'
const original = await readFile(file)
if (createHash('sha256').update(original).digest('hex') !== 'd189ac024bca43c0a46c0316bf7403ec276b1b619fe8363100ee74f57faf6115') {
  throw new Error('O arquivo não é o protótipo original v0.3.')
}
const source = original.toString('utf8').replace('render();})();', String.raw`
window.addEventListener('gallery-fixture', event => {
  photos = event.detail.photos;
  albums = event.detail.albums;
  render();
});
render();})();`)
const output = resolve(captureRoot, stage)
await mkdir(output, { recursive: true })
const scratch = await mkdtemp(join(output, 'cenario-'))
const state = join(scratch, 'state')
await mkdir(state)
await prepareDemo(state)
const server = createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(source) })
const origin = 'http://127.0.0.1:' + await bindLocal(server)
let workers: Awaited<ReturnType<typeof runDemoWorkers>> | undefined
let browser: Awaited<ReturnType<typeof launchDemoBrowser>> | undefined
try {
  workers = await runDemoWorkers(state, join(scratch, 'build'))
  browser = await launchDemoBrowser(true)
  const ref = await (await demoContext(browser, workers, origin)).newPage()
  const app = await (await demoContext(browser, workers, undefined, 0)).newPage()
  const guest = await (await demoContext(browser, workers)).newPage()
  const montage = await browser.newPage()
  const adminUrl = workers.admin.origin + '/galeria'
  await Promise.all([ref.goto(origin), app.goto(adminUrl), guest.goto(shortcuts(state, workers.site)[0].url)])
  await expect(guest.getByRole('heading', { name: shortcuts(state, workers.site)[0].name })).toBeVisible()
  await guest.goto(workers.site + '/galeria')
  await guest.getByRole('link', { name: 'Enviar minhas fotos', exact: true }).click()
  const upload = guest.getByRole('region', { name: 'Selecione suas fotos' })
  await upload.getByLabel('Fotos', { exact: true }).setInputFiles({
    name: 'figura-ficticia.png', mimeType: 'image/png', buffer: Buffer.from(abstractImage(1)),
  })
  await upload.getByRole('checkbox').check()
  await upload.getByRole('button', { name: 'Enviar fotos', exact: true }).click()
  await expect(upload.getByLabel('Comprovante da foto 1')).toBeVisible()
  const seed = await app.evaluate(async event => {
    async function get<T>(path: string) {
      const response = await fetch('/api/admin/gallery/' + path)
      if (!response.ok) throw new Error('Falha ao consultar a fixture autorizada.')
      return response.json() as Promise<T>
    }
    const photos = (await get<Page<GuestPhotoReview>>('submissions?eventId=' + event)).items
    const albums = await Promise.all((await get<Page<AlbumAdmin>>('albums?eventId=' + event)).items.map(async album => ({
      ...album, photos: (await get<Page<PhotoAdmin>>('albums/' + album.id + '/items?limit=50')).items,
    })))
    return { photos, albums }
  }, MAIN_EVENT)
  const selected = seed.albums.find(album => !album.system && album.published && album.photos.length)!
  await ref.evaluate(fixture => window.dispatchEvent(new CustomEvent('gallery-fixture', { detail: fixture })), {
    photos: seed.photos.map(photo => ({ title: photo.title, status: 'Pendente', created: new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' }).format(photo.createdAt), alt: '' })),
    albums: seed.albums.map(album => ({ id: album.id, name: album.title, count: album.photos.length,
      status: album.published ? 'Publicado' : 'Rascunho', kind: album.system ? 'system' : 'regular' })),
  })
  await ref.getByRole('button', { name: 'Galeria', exact: false }).click()
  await app.getByLabel('Evento da galeria').selectOption(MAIN_EVENT)

  async function capture(name: string, left: Locator | null, right: Locator) {
    for (const [width, height] of [[320, 780], [390, 844], [768, 1024], [1440, 900]]) {
      const prefix = join(output, name + '-' + width + 'x' + height)
      await Promise.all([ref.setViewportSize({ width, height }), app.setViewportSize({ width, height })])
      for (const page of [ref, app]) await page.evaluate(() => window.scrollTo(0, 0))
      if (after) expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      const options = { animations: 'disabled' as const }
      const actual = await right.screenshot({ ...options, path: prefix + '-react.png' })
      if (!left) continue
      const reference = await left.screenshot({ ...options, path: prefix + '-prototipo.png' })
      const joined = await montage.evaluate(async images => {
        const [a, b] = await Promise.all(images.map(async bytes => {
          const img = new Image(); img.src = 'data:image/png;base64,' + bytes; await img.decode(); return img
        }))
        const canvas = document.createElement('canvas')
        canvas.width = a.width + b.width + 4; canvas.height = Math.max(a.height, b.height)
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = '#dce4e9'; ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(a, 0, 0); ctx.drawImage(b, a.width + 4, 0)
        return canvas.toDataURL().split(',')[1]
      }, [reference, actual].map(image => image.toString('base64')))
      await writeFile(prefix + '-comparacao.png', Buffer.from(joined, 'base64'))
    }
  }
  const refContent = ref.locator('.content')
  const appContent = app.locator('#painel')
  const refDrawer = ref.getByRole('dialog')
  const appDrawer = app.getByRole('dialog')
  const closeRef = () => ref.locator('#closeDrawer').click()
  const closeApp = () => appDrawer.getByRole('button', { name: 'Fechar painel', exact: true }).click()

  const queue = after ? app.getByRole('region', { name: 'Envios aguardando e já revisados' }) : app.getByRole('region', { name: 'Fila de Fotos Enviadas' })
  await expect(queue.getByText(/Foto enviada/).first()).toBeVisible()
  await capture('envios', refContent, appContent)
  await ref.getByRole('button', { name: 'Revisar', exact: true }).click()
  if (after) await queue.getByRole('button', { name: 'Revisar', exact: true }).click()
  else await queue.getByText(/Foto enviada · Aguardando análise/).click()
  const preview = (after ? appDrawer : queue).getByRole('img', { name: 'Foto enviada por convidado' })
  await expect.poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  await capture('revisar-envio', refDrawer, after ? appDrawer : queue)
  if (after) {
    await refDrawer.getByLabel('Texto alternativo da imagem').fill('Figura geométrica fictícia')
    await appDrawer.getByLabel('Texto alternativo da imagem').fill('Figura geométrica fictícia')
    await refDrawer.getByRole('button', { name: 'Aprovar e publicar', exact: true }).click()
    await appDrawer.getByRole('button', { name: 'Aprovar e publicar', exact: true }).click()
    const confirmation = app.getByRole('dialog', { name: 'Aprovar e publicar esta foto?' })
    await capture('confirmar-publicacao-envio', ref.locator('#confirm'), confirmation)
    await ref.locator('#confirm').getByRole('button', { name: 'Confirmar' }).click()
    await confirmation.getByRole('button', { name: 'Confirmar' }).click()
    await expect(queue.getByText('Aprovada', { exact: true }).last()).toBeVisible()
    await expect(queue.getByRole('row').filter({ hasText: 'Aprovada' })).toHaveCount(1)
    await capture('envio-aprovado', refContent, appContent)
  } else await closeRef()
  await ref.getByRole('button', { name: 'Álbuns e fotos', exact: true }).click()
  if (after) await app.getByRole('link', { name: 'Álbuns e fotos', exact: true }).click()
  const albumRow = after ? app.getByRole('row').filter({ hasText: selected.title }) : appContent
  const open = albumRow.getByRole('button', { name: after ? 'Abrir álbum' : 'Editar álbum ' + selected.title, exact: true })
  await expect(open).toBeVisible()
  await capture('albuns', refContent, appContent)
  if (after) {
    await ref.locator('#search').fill(selected.title)
    await app.getByRole('searchbox', { name: 'Buscar álbum' }).fill(selected.title)
    await expect(app.getByRole('button', { name: 'Abrir álbum', exact: true })).toHaveCount(1)
    await capture('albuns-busca', refContent, appContent)
  }
  await ref.locator('tr').filter({ hasText: selected.title }).getByRole('button', { name: 'Abrir álbum' }).click()
  await open.click()
  const albumEditor = after ? appDrawer : app.getByRole('region', { name: 'Editar álbum' })
  await expect(albumEditor.getByRole('heading', { name: selected.title, exact: true })).toBeVisible()
  await capture('detalhe-album', refDrawer, albumEditor)
  if (after) {
    await albumEditor.getByRole('row').filter({ hasText: selected.photos[0].title }).getByRole('button', { name: 'Editar foto' }).click()
    const photo = app.getByRole('dialog', { name: selected.photos[0].title, exact: true })
    await expect(photo.getByLabel('Visibilidade', { exact: true })).toBeVisible()
    await capture('edicao-foto', null, photo)
    await capture('visibilidade-publicacao-foto', null, photo.locator('.gallery-admin-controls'))
    await photo.getByRole('button', { name: 'Fechar painel' }).click()
    await closeApp()
  }
  await closeRef()
  if (after) {
    await ref.getByRole('button', { name: '+ Novo álbum', exact: true }).click()
    await app.getByRole('button', { name: '+ Novo álbum', exact: true }).click()
    await capture('novo-album', refDrawer, appDrawer)
    await closeRef()
    await closeApp()
  }
  await ref.getByRole('button', { name: 'Apresentação', exact: true }).click()
  if (after) await app.getByRole('link', { name: 'Apresentação', exact: true }).click()
  await expect(app.getByLabel('Preset provisório')).toBeVisible()
  await capture('apresentacao', refContent, appContent)
  if (after) {
    for (const layout of ['MOSAIC', 'GRID', 'CAROUSEL']) {
      await app.getByLabel('Preset provisório').selectOption(layout)
      await app.getByRole('button', { name: 'Pré-visualizar', exact: true }).click()
      await expect(appDrawer.getByRole('img').first()).toBeVisible()
      await capture('previa-' + layout.toLowerCase(), null, appDrawer)
      await closeApp()
    }
  }
  console.log('Capturas geradas em ' + output)
} finally {
  await browser?.close()
  await workers?.stop()
  await closeServer(server)
}
