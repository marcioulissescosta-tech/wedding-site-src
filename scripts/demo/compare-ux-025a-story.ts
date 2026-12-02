import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { INVITED_CONTENT_API, type SiteContent } from '../../shared/siteContent.ts'
import { RSVP_CONTEXT_HEADER } from '../../shared/rsvp.ts'
import { MAIN_EVENT } from './constants.ts'
import { shortcuts } from './fixtures.ts'
import { abstractImage } from './image.ts'
import { bindLocal, closeServer, demoContext, launchDemoBrowser, prepareDemo, runDemoWorkers } from './runtime.ts'
import { visualAudit } from './visual-audit.ts'

const audit = visualAudit()
const [directory, stage] = process.argv.slice(2)
if (!directory || (stage !== 'antes' && stage !== 'depois')) throw new Error('Informe o diretório do protótipo e antes ou depois.')
const source = await readFile(join(directory, 'Prototipo-Publico-UX-002D-v02.html'))
const digest = createHash('sha256').update(source).digest('hex')
if (digest !== '7a95bb3ef2a3f6d8989fece5127b52fb4ca4b0095577611bce2100f670bba05b') throw new Error('Hash do protótipo inválido.')
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const root = resolve('.wrangler', 'handoff-025a-story-visual')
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
const origin = `http://127.0.0.1:${await bindLocal(server)}`
let workers: Awaited<ReturnType<typeof runDemoWorkers>> | undefined
let browser: Awaited<ReturnType<typeof launchDemoBrowser>> | undefined

async function compose(page: Page, [left, right]: Buffer[]) {
  const images = [left, right].map(image => image.toString('base64'))
  const png = await page.evaluate(async images => {
    const [reference, react] = await Promise.all(images.map(async data => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + data
      await image.decode()
      return image
    }))
    const canvas = document.createElement('canvas')
    canvas.width = reference.width + react.width + 4
    canvas.height = Math.max(reference.height, react.height)
    const context = canvas.getContext('2d')!
    context.fillStyle = '#e5e4dc'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(reference, 0, 0)
    context.drawImage(react, reference.width + 4, 0)
    return canvas.toDataURL('image/png').split(',')[1]
  }, images)
  return Buffer.from(png, 'base64')
}

try {
  workers = await runDemoWorkers(state, join(scratch, 'build'))
  browser = await launchDemoBrowser(true)
  const homeEditor = await (await demoContext(browser, workers, undefined, 0)).newPage()
  await homeEditor.goto(workers.admin.origin + '/conteudo')
  await homeEditor.getByLabel('Evento do conteúdo').selectOption(MAIN_EVENT)
  const alt = 'Ilustração geométrica fictícia'
  await homeEditor.getByLabel('Foto principal da Home').setInputFiles({
    name: 'foto-sintetica.png', mimeType: 'image/png', buffer: Buffer.from(abstractImage(3)),
  })
  await homeEditor.getByLabel('Texto alternativo da foto principal').fill(alt)
  await homeEditor.getByLabel(/Confirmo que tenho autorização/).check()
  await homeEditor.getByRole('button', { name: 'Salvar rascunho' }).click()
  await expect(homeEditor.getByText('Rascunho disponível · revisão 3')).toBeVisible()
  await homeEditor.getByRole('button', { name: 'Pré-visualizar rascunho' }).click()
  const preview = homeEditor.getByRole('region', { name: 'Prévia do rascunho' }).getByRole('img', { name: alt })
  await expect.poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  await homeEditor.getByRole('button', { name: 'Aprovar e publicar' }).click()
  await homeEditor.getByRole('dialog').getByRole('button', { name: 'Confirmar' }).click()
  await expect(homeEditor.getByText(/Versão aprovada e publicada/)).toBeVisible()

  const app = await (await demoContext(browser, workers)).newPage()
  await app.goto(workers.site)
  const cover = app.getByRole('img', { name: alt })
  await expect.poll(() => cover.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  const sourceUrl = new URL((await cover.getAttribute('src'))!, workers.site)
  const photo = await app.request.get(sourceUrl.href)
  expect(photo.ok()).toBeTruthy()
  const bytes = await photo.body()
  await app.goto(shortcuts(state, workers.site)[0].url)
  await expect(app.getByRole('button', { name: 'Sair do convite' })).toBeVisible()
  await app.goto(workers.site + '/historia')
  const { story } = await app.evaluate(async ({ path, header }) => {
    const response = await fetch(path, { headers: { [header]: sessionStorage.getItem('rsvp-session-context') ?? '' } })
    if (!response.ok) throw new Error('A fixture de Nossa história precisa de um convite válido.')
    return response.json() as Promise<SiteContent>
  }, { path: INVITED_CONTENT_API, header: RSVP_CONTEXT_HEADER })
  if (story?.blocks.length !== 1) throw new Error('A referência tem um capítulo. Use a fixture publicada equivalente.')
  const [chapter] = story.blocks
  await expect(app.getByRole('heading', { name: chapter.title })).toBeVisible()
  if (stage === 'depois') {
    const image = app.getByRole('img', { name: alt })
    await expect(image).toHaveAttribute('src', sourceUrl.pathname)
    await expect.poll(() => image.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  }

  const reference = await browser.newPage({ serviceWorkers: 'block' })
  await reference.route('**/*', route => {
    const requested = new URL(route.request().url())
    if (requested.origin !== origin) return route.abort()
    return requested.pathname === '/assets/hero.jpg'
      ? route.fulfill({ contentType: 'image/png', body: bytes })
      : route.continue()
  })
  await reference.goto(origin + '/#historia')
  await reference.evaluate(chapter => {
    document.querySelector('.heading .eyebrow')!.textContent = 'Luzia & Marcio'
    const title = document.querySelector('.decorative-title')!
    title.textContent = chapter.title
    title.nextElementSibling!.textContent = chapter.body
    title.parentElement!.querySelector('.muted')!.remove()
    document.querySelector('.timeline p')!.textContent = 'Vamos celebrar juntos'
    const footer = document.querySelector('.footer')!
    footer.firstChild!.textContent = 'Luzia & Marcio · '
    const note = footer.querySelector('br')!
    note.nextSibling!.textContent = 'Demonstração local com dados e imagens fictícios.'
  }, chapter)

  const montage = await browser.newPage()
  const measures: string[] = []
  for (const [width, height] of [[320, 780], [390, 844], [768, 1024], [1440, 900]]) {
    const label = `${width}x${height}`
    const prefix = join(output, `historia-${label}`)
    const images = []
    const boxes = []
    for (const [variant, page] of [['prototipo', reference], ['react', app]] as const) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => window.scrollTo(0, 0))
      const layout = await page.evaluate(() => {
        function measure(selector: string) {
          const node = document.querySelector(selector)
          if (!node) return null
          const style = getComputedStyle(node)
          const { x, y, width, height } = node.getBoundingClientRect()
          return { x, y, width, height, font: style.font, padding: style.padding, gap: style.gap,
            align: style.textAlign, color: style.color, background: style.backgroundColor }
        }
        return {
          container: measure('.page, .story-page, .inner-page'),
          heading: measure('main h1'),
          grid: measure('.grid.two, .story-chapter'),
          photo: measure('.photo-block, .story-photo img'),
          chapter: measure('main h2'),
          ending: measure('.timeline, .story-ending'),
          overflow: document.documentElement.scrollWidth > innerWidth,
        }
      })
      boxes.push(layout)
      measures.push(`## ${variant} · ${label}\n\n\`\`\`json\n${JSON.stringify(layout, null, 2)}\n\`\`\`\n`)
      images.push(await page.screenshot({ path: `${prefix}-${variant}.png`, fullPage: true, animations: 'disabled' }))
    }
    if (stage === 'depois') {
      const [ref, react] = boxes
      audit.check(label, () => { expect(react.overflow, label).toBeFalsy() })
      for (const key of ['container', 'heading', 'grid', 'photo', 'chapter', 'ending'] as const) {
        expect(react[key], `${label}: ${key}`).not.toBeNull()
        audit.check(label, () => { expect(react[key]!.width, `${label}: largura de ${key}`).toBeCloseTo(ref[key]!.width, 0) })
        audit.check(label, () => { expect(react[key]!.x, `${label}: posição de ${key}`).toBeCloseTo(ref[key]!.x, 0) })
        audit.check(label, () => { expect(Math.abs(react[key]!.y - ref[key]!.y), `${label}: posição vertical de ${key}`).toBeLessThanOrEqual(2) })
      }
      audit.check(label, () => { expect(react.heading!.font).toBe(ref.heading!.font) })
      audit.check(label, () => { expect(react.chapter!.font).toBe(ref.chapter!.font) })
      audit.check(label, () => { expect(react.photo!.height).toBe(ref.photo!.height) })
      audit.check(label, () => { expect(react.container!.padding).toBe(ref.container!.padding) })
      audit.check(label, () => { expect(react.grid!.gap).toBe(ref.grid!.gap) })
      audit.check(label, () => { expect(react.ending!.padding).toBe(ref.ending!.padding) })
      audit.check(label, () => { expect(react.ending!.background).toBe(ref.ending!.background) })
      audit.check(label, () => { expect(react.ending!.height).toBe(ref.ending!.height) })
    }
    await writeFile(`${prefix}-comparacao.png`, await compose(montage, images))
  }

  if (stage === 'depois') {
    const guest = await (await demoContext(browser, workers)).newPage()
    await guest.setViewportSize({ width: 390, height: 844 })
    await guest.goto(workers.site + '/historia')
    await expect(guest).toHaveURL(/\/convite\?destino=%2Fhistoria$/)
    await guest.screenshot({ path: join(output, 'historia-acesso-negado-390x844-react.png'), fullPage: true, animations: 'disabled' })
  }
  await writeFile(join(output, 'medicoes.md'), '# Estilos computados e posições em pixels CSS\n\n' + measures.join('\n'))
  await writeFile(join(output, 'manifesto.md'), `# HANDOFF-025A.2 · Nossa história (${stage})\n\n- SRC \`${commit}\`\n- HTML \`#historia\` SHA-256 \`${digest}\`\n- Captura ${new Date().toISOString()} · Chromium\n- Convite válido, capítulo publicado em D1 emulado e imagem geométrica publicada em R2 emulado.\n- 320×780, 390×844, 768×1024 e 1440×900. Protótipo à esquerda e React à direita.\n- Substituições de fixture no HTML limitadas a capítulo, imagem e dados ilustrativos da maquete.\n`)
  await audit.save(output)
  console.log(`Capturas geradas em ${output}`)
} finally {
  await browser?.close()
  await workers?.stop()
  await closeServer(server)
}
