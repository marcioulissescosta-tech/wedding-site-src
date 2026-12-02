import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { expect } from '@playwright/test'
import type { GalleryAlbum, GalleryView } from '../../shared/gallery.ts'
import { shortcuts } from './fixtures.ts'
import { abstractImage } from './image.ts'
import { demoContext, launchDemoBrowser, prepareDemo, runDemoWorkers } from './runtime.ts'

const [directory, stage, captureRoot = '.wrangler/handoff-023-visual'] = process.argv.slice(2)
if (!directory || !['antes', 'depois'].includes(stage)) throw new Error('Informe o diretório do HTML original e a etapa antes ou depois.')
const source = await readFile(join(directory, 'Prototipo-Publico-UX-002D-v02.html'))
const output = resolve(captureRoot, stage)
await mkdir(output, { recursive: true })
const scratch = await mkdtemp(join(output, 'cenario-'))
const state = join(scratch, 'state')
await mkdir(state)
await prepareDemo(state)
const server = createServer((_request, response) => { response.setHeader('Content-Type', 'text/html; charset=utf-8'); response.end(source) })
await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
const address = server.address()
if (!address || typeof address === 'string') throw new Error('Protótipo indisponível em loopback.')
let workers: Awaited<ReturnType<typeof runDemoWorkers>> | undefined
let browser: Awaited<ReturnType<typeof launchDemoBrowser>> | undefined
try {
  workers = await runDemoWorkers(state, join(scratch, 'build'))
  browser = await launchDemoBrowser(true)
  const app = await (await demoContext(browser, workers)).newPage()
  const reference = await browser.newPage()
  const montage = await browser.newPage()
  const origin = `http://127.0.0.1:${address.port}`
  await app.goto(shortcuts(state, workers.site)[0].url)
  await expect(app.getByRole('button', { name: 'Sair do convite' })).toBeVisible()
  const fixture = await app.evaluate(async () => {
    const headers = { 'X-RSVP-Context': sessionStorage.getItem('rsvp-session-context') ?? '' }
    const base = '/api/invitations/gallery'
    const { items } = await fetch(base + '/albums', { headers }).then(r => r.json()) as { items: GalleryAlbum[] }
    return Promise.all(items.map(async album => {
      const view = await fetch(base + '/albums/' + album.id, { headers }).then(r => r.json()) as GalleryView
      const photos = await Promise.all(view.items.map(async photo => {
        const file = await fetch(base + '/media/' + photo.mediaId, { headers }).then(r => r.blob())
        return new Promise<string>((resolve, reject) => {
          const reader = new FileReader(); reader.onerror = reject; reader.onload = () => resolve(String(reader.result)); reader.readAsDataURL(file)
        })
      }))
      return { title: album.title, photos }
    }))
  })
  if (!fixture.length || !fixture[0].photos.length) throw new Error('Fixture fotográfica vazia.')
  // The original image slots receive the exact synthetic bytes the authorized Worker supplied to React.
  await reference.route('**/assets/*.jpg', route => {
    const key = /\/assets\/(\d+)-(\d+)\.jpg$/.exec(route.request().url())
    const data = key && fixture[Number(key[1])]?.photos[Number(key[2])]
    return data ? route.fulfill({ contentType: 'image/png', body: Buffer.from(data.split(',')[1], 'base64') }) : route.abort()
  })
  await reference.goto(origin + '/#galeria')
  await reference.evaluate(fixture => {
    const albums = window.eval('groups')
    albums.splice(0, albums.length, ...fixture.map((album, i) => ({ name: album.title, photos: album.photos.map((_, j) => `${i}-${j}`) })))
    window.eval('state').albumLimit = Math.min(6, fixture[0].photos.length)
    window.eval('render()')
    document.querySelector('.heading .eyebrow')!.textContent = 'Luzia & Marcio'
    document.querySelector('.footer')!.firstChild!.textContent = 'Luzia & Marcio · '
  }, fixture)
  await app.goto(workers.site + '/galeria')
  if (stage === 'antes') await app.getByRole('button', { name: `Abrir álbum ${fixture[0].title}` }).click()

  async function capture(name: string, appOnly = false) {
    for (const [width, height] of [[320, 780], [390, 844], [768, 1024], [1440, 900]]) {
      for (const page of [reference, app]) {
        await page.setViewportSize({ width, height })
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
      }
      if (stage === 'depois' && await app.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error(`Overflow ${name} em ${width}px.`)
      if (name === 'enviar-resultado') await expect(app.getByLabel('Comprovante da foto 1')).toHaveValue('DEMO-FOTO-001-SEM-VALIDADE')
      const prefix = join(output, `${name}-${width}x${height}`)
      if (appOnly) { await app.screenshot({ path: `${prefix}-react.png`, fullPage: true, animations: 'disabled' }); continue }
      const images = []
      for (const [label, page] of [['prototipo', reference], ['react', app]] as const) {
        images.push((await page.screenshot({ path: `${prefix}-${label}.png`, fullPage: true, animations: 'disabled' })).toString('base64'))
      }
      const result = await montage.evaluate(async images => {
        const [a, b] = await Promise.all(images.map(async data => { const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode(); return img }))
        const canvas = document.createElement('canvas'); canvas.width = a.width + b.width + 4; canvas.height = Math.max(a.height, b.height)
        const context = canvas.getContext('2d')!; context.fillStyle = '#e5e4dc'; context.fillRect(0, 0, canvas.width, canvas.height)
        context.drawImage(a, 0, 0); context.drawImage(b, a.width + 4, 0)
        return canvas.toDataURL('image/png').split(',')[1]
      }, images)
      await writeFile(`${prefix}-comparacao.png`, Buffer.from(result, 'base64'))
    }
  }

  await expect(app.getByRole('heading', { name: fixture[0].title })).toBeVisible()
  await expect(reference.locator('.mosaic img').first()).toBeVisible()
  await expect(app.locator('.gallery-photo img').first()).toBeVisible()
  await capture('galeria')
  await reference.locator('.mosaic button').first().click()
  // v0.2 emits data-photo buttons, but its click handler does not handle data-photo.
  await expect(reference.getByRole('dialog')).toHaveCount(0)
  await app.locator('.gallery-photo-button').first().click()
  await expect(app.getByRole('dialog').getByRole('img')).toBeVisible()
  await capture('foto-ampliada', true)
  await app.keyboard.press('Escape')
  await reference.goto(origin + '/#enviar-fotos')
  await expect(reference.locator('#photoFiles')).toBeVisible()
  await reference.locator('.heading .eyebrow').evaluate(node => { node.textContent = 'Luzia & Marcio' })
  await reference.locator('.footer').evaluate(node => { node.firstChild!.textContent = 'Luzia & Marcio · ' })
  if (stage === 'depois') await app.goto(workers.site + '/enviar-fotos')
  const file = { name: 'forma-ficticia.png', mimeType: 'image/png', buffer: Buffer.from(abstractImage(2)) }
  await expect(app.locator('input[type=file]')).toBeVisible()
  await capture('enviar-vazio')
  for (const page of [reference, app]) await page.locator('input[type=file]').setInputFiles(file)
  await expect(reference.locator('#photoSelection .tag')).toBeVisible()
  await expect(app.locator('.guest-photo-preview')).toBeVisible()
  await capture('enviar-selecao')
  if (stage === 'depois') {
    for (const page of [reference, app]) await page.getByRole('checkbox').check()
    await reference.getByRole('button', { name: 'Simular envio de fotos' }).click()
    await app.getByRole('button', { name: 'Enviar fotos', exact: true }).click()
    const receipt = app.getByLabel('Comprovante da foto 1')
    await expect(receipt).toHaveValue(/^[a-f0-9]{64}$/)
    // Keep only the deliberately invalid fixture text in the reviewer artifacts.
    await receipt.evaluate((input: HTMLInputElement) => { input.value = 'DEMO-FOTO-001-SEM-VALIDADE' })
    await capture('enviar-resultado')
  }
  console.log(`Capturas geradas em ${output}`)
} finally {
  await browser?.close()
  await workers?.stop()
  server.close()
}
