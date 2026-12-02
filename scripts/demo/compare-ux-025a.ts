import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { expect, type Page } from '@playwright/test'
import type { SiteContent } from '../../shared/siteContent.ts'
import { MAIN_EVENT } from './constants.ts'
import { abstractImage } from './image.ts'
import { demoContext, launchDemoBrowser, prepareDemo, runDemoWorkers } from './runtime.ts'
import { visualAudit } from './visual-audit.ts'

const audit = visualAudit()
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

async function measureContrast(page: Page, pngReader: Page) {
  const hero = page.locator('.home-hero')
  const targets = await hero.evaluate(node => {
    const origin = node.getBoundingClientRect()
    return ['.home-eyebrow', 'h1', '.hero-note', ...Array.from({ length: 2 }, (_, index) => `.home-hero-actions a:nth-child(${index + 1})`)]
      .map(selector => {
        const target = node.querySelector(selector)!
        const rect = target.getBoundingClientRect()
        return { selector, x: rect.left - origin.left, y: rect.top - origin.top, width: rect.width, height: rect.height,
          color: getComputedStyle(target).color.match(/\d+/g)!.slice(0, 3).map(Number) }
      })
  })
  const background = await hero.screenshot({ animations: 'disabled', style: '.hero-copy > * { visibility: hidden !important; }' })
  return pngReader.evaluate(async ({ png, targets }) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + png
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const linear = Array.from({ length: 256 }, (_, index) => {
      const value = index / 255
      return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4
    })
    const luminance = (r: number, g: number, b: number) => .2126 * linear[r] + .7152 * linear[g] + .0722 * linear[b]
    return Object.fromEntries(targets.map(({ selector, x, y, width, height, color: [r, g, b] }) => {
      const pixels = context.getImageData(Math.ceil(x), Math.ceil(y), Math.floor(width) - 1, Math.floor(height) - 1).data
      const foreground = luminance(r, g, b)
      let lowest = Infinity
      for (let pixel = 0; pixel < pixels.length; pixel += 4) {
        const backdrop = luminance(pixels[pixel], pixels[pixel + 1], pixels[pixel + 2])
        lowest = Math.min(lowest, (Math.max(foreground, backdrop) + .05) / (Math.min(foreground, backdrop) + .05))
      }
      return [selector, lowest]
    }))
  }, { png: background.toString('base64'), targets })
}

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
  const lightPhoto = await montage.evaluate(async png => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + png
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    context.fillStyle = '#fffffff2'
    context.fillRect(0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  }, bytes.toString('base64'))
  const photoUrl = (await photo.getAttribute('src'))!
  const measurements: string[] = []
  for (const [width, height] of [[320, 780], [390, 844], [768, 1024], [1440, 900]]) {
    const viewport = width + 'x' + height
    const prefix = join(output, `home-${viewport}`)
    const images = []
    const layouts = []
    for (const [label, page] of [['prototipo', reference], ['react', app]] as const) {
      await page.setViewportSize({ width, height })
      const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
      if (stage === 'depois') expect(fits, `${label} em ${width} px`).toBeTruthy()
      const layout = await page.evaluate(() => {
        function measure(selector: string, pseudo?: string) {
          const node = document.querySelector(selector)!
          const style = getComputedStyle(node, pseudo)
          const { x, y, width, height } = node.getBoundingClientRect()
          return { x, y, width, height, maxWidth: style.maxWidth, padding: style.padding, text: node.textContent,
            font: style.font, lineHeight: style.lineHeight, letterSpacing: style.letterSpacing,
            whiteSpace: style.whiteSpace, overflowWrap: style.overflowWrap, color: style.color,
            background: style.backgroundImage, backgroundColor: style.backgroundColor,
            borderColor: style.borderTopColor, transform: style.textTransform, align: style.textAlign }
        }
        const title = document.querySelector('.home-welcome h2')!
        const content = title.firstChild!
        const range = document.createRange()
        const lines = new Map<number, string>()
        let offset = 0
        for (const char of content.textContent ?? '') {
          range.setStart(content, offset)
          offset += char.length
          range.setEnd(content, offset)
          const { top } = range.getBoundingClientRect()
          lines.set(top, (lines.get(top) ?? '') + char)
        }
        return {
          welcome: measure('.home-welcome'), title: measure('.home-welcome h2'),
          lines: [...lines.values()].map(line => line.trim()).filter(Boolean),
          card: measure('.feature, .overview-link'), number: measure('.feature .n, .overview-link span'),
          cover: document.querySelector('.intro-hero') ? measure('.intro-hero') : measure('.hero-art', '::after'),
          footer: measure('footer, .footer'), notice: measure('.prototype, .demo-notice'),
        }
      })
      layouts.push(layout)
      measurements.push(`### ${label} · ${width}×${height}\n\n\`\`\`json\n${JSON.stringify(layout, null, 2)}\n\`\`\`\n`)
      images.push((await page.screenshot({ path: `${prefix}-${label}.png`, fullPage: true, animations: 'disabled' })).toString('base64'))
    }
    if (stage === 'depois') {
      const [ref, react] = layouts
      audit.check(viewport, () => { expect(react.lines, `Linhas em ${width} px`).toEqual(ref.lines) })
      audit.check(viewport, () => { expect(react.title.width).toBe(ref.title.width) })
      audit.check(viewport, () => { expect(react.title.font).toBe(ref.title.font) })
      audit.check(viewport, () => { expect(react.title.lineHeight).toBe(ref.title.lineHeight) })
      audit.check(viewport, () => { expect(react.welcome.padding).toBe(ref.welcome.padding) })
      audit.check(viewport, () => { expect(react.number.text?.toUpperCase()).toBe(ref.number.text) })
      audit.check(viewport, () => { expect(react.number.color).toBe(ref.number.color) })
      audit.check(viewport, () => { expect(react.number.font).toBe(ref.number.font) })
      audit.check(viewport, () => { expect(react.number.letterSpacing).toBe(ref.number.letterSpacing) })
      audit.check(viewport, () => { expect(react.number.x - react.card.x).toBe(ref.number.x - ref.card.x) })
      audit.check(viewport, () => { expect(react.number.y - react.card.y).toBeCloseTo(ref.number.y - ref.card.y) })
      audit.check(viewport, () => { expect(react.card.y - react.welcome.y).toBeCloseTo(ref.card.y - ref.welcome.y) })
      for (const key of ['padding', 'font', 'align', 'backgroundColor', 'borderColor'] as const) {
        audit.check(viewport, () => { expect(react.footer[key]).toBe(ref.footer[key]) })
      }
      audit.check(viewport, () => { expect(react.cover.background).toBe(ref.cover.background.split(', url(')[0]) })
      const geometric = await measureContrast(app, montage)
      await photo.evaluate(async (img: HTMLImageElement, src) => { img.src = src; await img.decode() }, lightPhoto)
      const light = await measureContrast(app, montage)
      await app.locator('.home-hero').screenshot({ path: `${prefix}-capa-clara.png`, animations: 'disabled' })
      await photo.evaluate(async (img: HTMLImageElement, src) => { img.src = src; await img.decode() }, photoUrl)
      for (const [fixture, ratios] of Object.entries({ geométrica: geometric, clara: light })) {
        for (const [selector, ratio] of Object.entries(ratios)) {
          audit.check(viewport, () => { expect(ratio, `Contraste da fixture ${fixture} em ${width} px, ${selector}`).toBeGreaterThanOrEqual(4.5) })
        }
        measurements.push(`### Contraste · ${fixture} · ${width}×${height}\n\n${Object.entries(ratios).map(([selector, ratio]) => `- \`${selector}\` ${ratio.toFixed(2)}:1`).join('\n')}\n`)
      }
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
  await writeFile(join(output, 'medicoes.md'), '# Estilos computados e retângulos em pixels CSS\n\n' + measurements.join('\n'))
  await writeFile(join(output, 'manifesto.md'), `# HANDOFF-025A — Home (${stage})\n\n- SRC \`${commit}\`\n- HTML SHA-256 \`${digest}\`\n- Chromium em 320×780, 390×844, 768×1024 e 1440×900\n- Protótipo à esquerda, React à direita\n- A foto geométrica e o texto vêm da mesma fixture publicada em D1/R2 local. O HTML recebe o CMS equivalente. Notas, legenda e foto exclusivas do protótipo foram omitidas.\n`)
  await audit.save(output)
  console.log(`Capturas geradas em ${output}`)
} finally {
  await browser?.close()
  await workers?.stop()
  server.close()
}
