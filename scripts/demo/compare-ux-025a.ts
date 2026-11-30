import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { expect } from '@playwright/test'
import type { SiteContent } from '../../shared/siteContent.ts'
import { MAIN_EVENT } from './constants.ts'
import { abstractImage } from './image.ts'
import { demoContext, launchDemoBrowser, prepareDemo, runDemoWorkers } from './runtime.ts'

const [directory, stage] = process.argv.slice(2)
if (!directory || !['antes', 'depois'].includes(stage)) throw new Error('Informe o diretório do protótipo original e antes ou depois.')
const source = await readFile(join(directory, 'Prototipo-Publico-UX-002D-v02.html'))
const digest = createHash('sha256').update(source).digest('hex')
if (digest !== '7a95bb3ef2a3f6d8989fece5127b52fb4ca4b0095577611bce2100f670bba05b') throw new Error('Hash do protótipo inválido.')
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const root = resolve('.wrangler', 'handoff-025a-visual')
await mkdir(root, { recursive: true })
const scratch = await mkdtemp(join(root, 'cenario-'))
const output = join(scratch, stage)
const state = join(scratch, 'state')
await mkdir(output)
await mkdir(state)
await prepareDemo(state)

const server = createServer((_request, response) => {
  response.setHeader('Content-Type', 'text/html; charset=utf-8')
  response.end(source)
})
await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
const address = server.address()
if (!address || typeof address === 'string') throw new Error('Protótipo indisponível em loopback.')
const origin = `http://127.0.0.1:${address.port}`
let workers: Awaited<ReturnType<typeof runDemoWorkers>> | undefined
let browser: Awaited<ReturnType<typeof launchDemoBrowser>> | undefined
try {
  workers = await runDemoWorkers(state, join(scratch, 'build'))
  browser = await launchDemoBrowser(true)
  const admin = await (await demoContext(browser, workers, undefined, 0)).newPage()
  await admin.goto(workers.admin.origin + '/conteudo')
  await admin.getByLabel('Evento do conteúdo').selectOption(MAIN_EVENT)
  const alt = 'Ilustração geométrica fictícia da Home'
  await admin.getByLabel('Foto principal da Home').setInputFiles({
    name: 'foto-sintetica.png', mimeType: 'image/png', buffer: Buffer.from(abstractImage(3)),
  })
  await admin.getByLabel('Texto alternativo da foto principal').fill(alt)
  await admin.getByLabel(/Confirmo que tenho autorização/).check()
  await admin.getByRole('button', { name: 'Salvar rascunho' }).click()
  await expect(admin.getByText(/Rascunho disponível · revisão 3/)).toBeVisible()
  await admin.getByRole('button', { name: 'Pré-visualizar rascunho' }).click()
  const preview = admin.getByRole('region', { name: 'Prévia do rascunho' }).getByRole('img', { name: alt })
  await expect.poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
  await admin.getByRole('button', { name: 'Aprovar e publicar' }).click()
  await admin.getByRole('dialog').getByRole('button', { name: 'Confirmar' }).click()
  await expect(admin.getByText(/Versão aprovada e publicada/)).toBeVisible()

  const app = await (await demoContext(browser, workers)).newPage()
  await app.goto(workers.site)
  const photo = app.getByRole('img', { name: alt })
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
  const media = await app.request.get(new URL((await photo.getAttribute('src'))!, workers.site).href)
  expect(media.ok()).toBeTruthy()
  const bytes = await media.body()
  const { home } = await (await app.request.get(workers.site + '/api/content/site')).json() as SiteContent
  if (!home) throw new Error('Fixture Home indisponível.')

  const reference = await browser.newPage({ serviceWorkers: 'block' })
  await reference.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    if (url.pathname === '/assets/hero.jpg') return route.fulfill({ contentType: 'image/png', body: bytes })
    return route.continue()
  })
  await reference.goto(origin + '/#inicio')
  await reference.evaluate(home => {
    document.querySelector('.intro-hero .eyebrow')!.textContent = home.headline
    document.querySelector('.intro-hero p')!.textContent = home.introduction
    document.querySelector('.home-welcome h2')!.textContent = home.welcome
    document.querySelector('.home-welcome p')!.remove()
    document.querySelector('.editor-note')!.remove()
    document.querySelector('.hero-caption')!.remove()
  }, home)
  const montage = await browser.newPage()
  for (const [width, height] of [[320, 780], [390, 844], [768, 1024], [1440, 900]]) {
    const prefix = join(output, `home-${width}x${height}`)
    const images = []
    for (const [label, page] of [['prototipo', reference], ['react', app]] as const) {
      await page.setViewportSize({ width, height })
      const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
      if (stage === 'depois') expect(fits, `${label} em ${width} px`).toBeTruthy()
      images.push((await page.screenshot({ path: `${prefix}-${label}.png`, fullPage: true, animations: 'disabled' })).toString('base64'))
    }
    const result = await montage.evaluate(async images => {
      const [a, b] = await Promise.all(images.map(async data => {
        const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode(); return img
      }))
      const canvas = document.createElement('canvas')
      canvas.width = a.width + b.width + 4
      canvas.height = Math.max(a.height, b.height)
      const context = canvas.getContext('2d')!
      context.fillStyle = '#e5e4dc'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(a, 0, 0)
      context.drawImage(b, a.width + 4, 0)
      return canvas.toDataURL('image/png').split(',')[1]
    }, images)
    await writeFile(`${prefix}-comparacao.png`, Buffer.from(result, 'base64'))
  }
  await writeFile(join(output, 'manifesto.md'), `# HANDOFF-025A — Home (${stage})\n\n- SRC \`${commit}\`\n- HTML SHA-256 \`${digest}\`\n- Chromium em 320×780, 390×844, 768×1024 e 1440×900\n- Protótipo à esquerda, React à direita\n- A foto geométrica e o texto vêm da mesma fixture publicada em D1/R2 local. O HTML recebe o CMS equivalente. Notas, legenda e foto exclusivas do protótipo foram omitidas.\n`)
  console.log(`Capturas geradas em ${output}`)
} finally {
  await browser?.close()
  await workers?.stop()
  server.close()
}
