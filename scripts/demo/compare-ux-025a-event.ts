import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { INVITED_CONTENT_API, type SiteContent } from '../../shared/siteContent.ts'
import { createFixtureRuntime } from '../rsvp-fixtures.ts'
import { MAIN_EVENT } from './constants.ts'
import { shortcuts } from './fixtures.ts'
import { bindLocal, closeServer, demoContext, launchDemoBrowser, prepareDemo, runDemoWorkers } from './runtime.ts'
import { visualAudit } from './visual-audit.ts'

const audit = visualAudit()
const [directory, stage] = process.argv.slice(2)
if (!directory || (stage !== 'antes' && stage !== 'depois')) throw new Error('Informe o diretório do protótipo e a etapa antes ou depois.')
const source = await readFile(join(directory, 'Prototipo-Publico-UX-002D-v02.html'))
const digest = createHash('sha256').update(source).digest('hex')
if (digest !== '7a95bb3ef2a3f6d8989fece5127b52fb4ca4b0095577611bce2100f670bba05b') throw new Error('Hash do protótipo inválido.')
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const root = resolve('.wrangler', 'handoff-025a-event-visual')
await mkdir(root, { recursive: true })
const scratch = await mkdtemp(join(root, 'cenario-'))
const output = join(scratch, stage)
const state = join(scratch, 'state')
await mkdir(output)
await mkdir(state)
await prepareDemo(state)
const fixture = createFixtureRuntime(state)
try {
  const db = await fixture.getD1Database('DB')
  await db.prepare(`UPDATE site_content SET public_json = draft_json, public_revision = version,
    approved_by = (SELECT approved_by FROM site_content WHERE event_id = ?1 AND section = 'home'), approved_at = ?2
    WHERE event_id = ?1 AND section IN ('playlist', 'dress-code')`).bind(MAIN_EVENT, Date.now()).run()
} finally { await fixture.dispose() }

const server = createServer((_request, response) => {
  response.setHeader('Content-Type', 'text/html; charset=utf-8')
  response.end(source)
})
const prototype = `http://127.0.0.1:${await bindLocal(server)}`
let workers: Awaited<ReturnType<typeof runDemoWorkers>> | undefined
let browser: Awaited<ReturnType<typeof launchDemoBrowser>> | undefined

function compare(page: Page, [left, right]: Buffer[]) {
  return page.evaluate(async pngs => {
    const [a, b] = await Promise.all(pngs.map(async data => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + data
      await img.decode()
      return img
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
  }, [left, right].map(image => image.toString('base64')))
}

try {
  workers = await runDemoWorkers(state, join(scratch, 'build'))
  browser = await launchDemoBrowser(true)
  const app = await (await demoContext(browser, workers)).newPage()
  const reference = await browser.newPage()
  const montage = await browser.newPage()
  await reference.route('**/*', route => new URL(route.request().url()).origin === prototype ? route.continue() : route.abort())
  await app.goto(shortcuts(state, workers.site)[0].url)
  await expect(app.getByRole('button', { name: 'Sair do convite' })).toBeVisible()
  let approvedFacts = false
  let content: SiteContent = {}
  await app.route('**' + INVITED_CONTENT_API, async route => {
    const response = await route.fetch()
    if (!response.ok()) { await route.fulfill({ response }); return }
    content = await response.json() as SiteContent
    await route.fulfill({ response, json: approvedFacts ? content : {
      ...content, event: content.event ? { ...content.event, details: null, instructions: '' } : undefined,
    } })
  })
  const measures = []
  for (const [width, height] of [[320, 780], [390, 844], [768, 1024], [1440, 900]]) {
    const size = `${width}x${height}`
    for (const page of [app, reference]) await page.setViewportSize({ width, height })
    const save = (page: Page, label: string, fullPage = true) =>
      page.screenshot({ path: join(output, `evento-${size}-${label}.png`), fullPage, animations: 'disabled' })
    const pair = async (label: string, fullPage = true) => {
      const images = [await save(reference, label + '-prototipo', fullPage), await save(app, label + '-react', fullPage)]
      await writeFile(join(output, `evento-${size}-${label}-comparacao.png`), Buffer.from(await compare(montage, images), 'base64'))
    }
    await app.goto(workers.site + '/evento')
    await expect(app.getByRole('heading', { name: 'Perguntas frequentes' })).toBeVisible()
    await reference.goto(prototype + '/#evento')
    await reference.evaluate(notice => {
      document.querySelector('.heading .eyebrow')!.textContent = 'Luzia & Marcio'
      if (notice) document.querySelector('.event-lead')!.textContent = notice
      document.querySelector('.footer')!.firstChild!.textContent = 'Luzia & Marcio · '
    }, content.event?.notice)
    for (const page of [reference, app]) await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    const box = (page: Page) => page.evaluate(() => {
      const rect = (selector: string) => {
        const item = document.querySelector(selector)
        if (!item) return null
        const { x, y, width, height } = item.getBoundingClientRect()
        return { x, y, width, height }
      }
      return { heading: rect('main h1'), card: rect('.event-card'), grid: rect('.event-grid, .grid.three'),
        overflow: document.documentElement.scrollWidth > innerWidth }
    })
    const ref = await box(reference)
    const react = await box(app)
    measures.push({ size, ref, react })
    if (stage === 'depois') {
      audit.check(size, () => { expect(react.overflow, size).toBeFalsy() })
      audit.check(size, () => { expect(react.card?.x).toBe(ref.card?.x) })
      audit.check(size, () => { expect(react.card?.width).toBe(ref.card?.width) })
      audit.check(size, () => { expect(react.card?.height).toBe(ref.card?.height) })
      audit.check(size, () => { expect(react.heading?.width).toBe(ref.heading?.width) })
      audit.check(size, () => { expect(react.grid?.width).toBe(ref.grid?.width) })
      audit.check(size, () => { expect(Math.abs(react.card!.y - ref.card!.y), size).toBeLessThanOrEqual(2) })
    }
    await pair('abertura')
    if (stage === 'antes') continue

    await reference.locator('[data-action=lodging]').click()
    await reference.getByRole('dialog').evaluate((dialog, items) => {
      const first = dialog.querySelector('.dialog-head')!
      const insert = document.createElement('div')
      for (const [kind, label] of [['LODGING', 'Opções de hospedagem'], ['TRANSPORT', 'Orientações de transporte']]) {
        const title = document.createElement('h3')
        title.textContent = label
        insert.append(title)
        for (const item of items.filter(item => item.kind === kind)) {
          const heading = document.createElement('h4')
          heading.textContent = item.title
          const text = document.createElement('p')
          text.textContent = item.body
          insert.append(heading, text)
        }
      }
      dialog.querySelectorAll(':scope > p').forEach(node => node.remove())
      first.after(insert)
    }, content.lodging?.items ?? [])
    await app.locator('#hospedagem button').first().click()
    const lodging = app.getByRole('dialog', { name: 'Hospedagem · O evento' })
    await expect(lodging.getByText('Hospedagem fictícia', { exact: true })).toBeVisible()
    const bounds = (await lodging.boundingBox())!
    expect(bounds.x, size).toBeGreaterThanOrEqual(16)
    expect(bounds.x + bounds.width, size).toBeLessThanOrEqual(width - 16)
    await pair('hospedagem', false)
    await reference.getByRole('dialog').locator('[data-action=close]').first().click()
    await app.keyboard.press('Escape')
    await expect(lodging).not.toBeVisible()

    const playlist = app.getByRole('dialog', { name: 'Playlist da festa · O evento' })
    const dress = app.getByRole('dialog', { name: 'Dress-code · O evento' })
    const faq = app.locator('.faq details').first()
    await expect(playlist).toHaveCount(0)
    await expect(dress).toHaveCount(0)
    await expect(faq).not.toHaveAttribute('open', '')
    await faq.locator('summary').click()
    await expect(faq.locator('p')).toBeVisible()
    await app.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await save(app, 'faq-aberto-react')
    await faq.locator('summary').click()
    await app.getByRole('button', { name: 'Ver músicas · Playlist da festa' }).click()
    await expect(playlist.getByText('Primeira faixa fictícia', { exact: true })).toBeVisible()
    await app.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await save(app, 'playlist-aberta-react')
    await playlist.getByRole('button', { name: 'Fechar', exact: true }).click()
    await app.getByRole('button', { name: 'Ver orientações · Dress-code' }).click()
    await expect(dress.getByText('Azul fictício', { exact: true })).toBeVisible()
    await app.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await save(app, 'dress-code-aberto-react')

    approvedFacts = true
    await app.reload()
    await expect(app.locator('.event-facts dd').last()).toContainText('Salão cenográfico fictício')
    await expect(app.getByRole('link', { name: /Abrir endereço no mapa/ })).toHaveAttribute('href', '/api/demo/mapa')
    await save(app, 'dados-publicados-react')
    approvedFacts = false
  }
  await writeFile(join(output, 'medicoes.md'), '# Retângulos comparados em pixels CSS\n\n```json\n' + JSON.stringify(measures, null, 2) + '\n```\n')
  await writeFile(join(output, 'manifesto.md'), `# HANDOFF-025A.3 · O evento (${stage})\n\n- SRC \`${commit}\`, HTML \`#evento\` SHA-256 \`${digest}\`.\n- ${new Date().toISOString()}, Chromium, 320×780, 390×844, 768×1024 e 1440×900. HTML à esquerda.\n- Sessão válida, dados sintéticos em D1/R2 local. A abertura em ambos os lados usa o mesmo aviso e dados operacionais pendentes. A janela recebe a mesma fixture de hospedagem e transporte.\n- Abertura do React inclui FAQ e catálogos recolhidos. Estados reais de dados publicados, FAQ e catálogos abertos são capturas apenas do React, BLOCKED — REFERÊNCIA AUSENTE.\n`)
  await audit.save(output)
  console.log(`Capturas geradas em ${output}`)
} finally {
  await browser?.close()
  await workers?.stop()
  await closeServer(server)
}
