import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { ADMIN_API, type AdminSummary } from '../../shared/admin.ts'
import { ADMIN_PAGES } from '../../shared/admin-pages.ts'
import { bindLocal, closeServer, demoContext, launchDemoBrowser, prepareDemo, runDemoWorkers } from './runtime.ts'

const [original, stage, root = '.wrangler/handoff-024a-visual'] = process.argv.slice(2)
if (!original || !['antes', 'depois'].includes(stage)) throw new Error('Informe o HTML original e a etapa antes ou depois.')
const source = await readFile(original)
const digest = createHash('sha256').update(source).digest('hex')
if (digest !== 'd189ac024bca43c0a46c0316bf7403ec276b1b619fe8363100ee74f57faf6115') {
  throw new Error('O arquivo não corresponde ao protótipo administrativo original de Convidados e Galeria v0.3.')
}

const viewports = [
  { width: 320, height: 780 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
]
const output = resolve(root, stage)
await mkdir(output, { recursive: true })
const scratch = await mkdtemp(join(output, 'cenario-'))
const state = join(scratch, 'state')
await mkdir(state)
await prepareDemo(state)
const server = createServer((_request, response) => {
  response.setHeader('Content-Type', 'text/html; charset=utf-8')
  response.end(source)
})
const port = await bindLocal(server)
let workers: Awaited<ReturnType<typeof runDemoWorkers>> | undefined
let browser: Awaited<ReturnType<typeof launchDemoBrowser>> | undefined

const rows: string[] = []
const record = (size: string, route: string, state: string, classification: string) => {
  rows.push(['', route, size, state, classification, ''].join(' | '))
}
const reset = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll(nodes => nodes.forEach(node => { node.scrollLeft = 0 }))
const conceal = (targets: Locator) =>
  targets.evaluateAll(nodes => nodes.forEach(node => { (node as HTMLElement).style.visibility = 'hidden' }))

try {
  workers = await runDemoWorkers(state, join(scratch, 'build'))
  const host = workers.admin.origin
  browser = await launchDemoBrowser(true)
  const origin = new URL('http://127.0.0.1')
  origin.port = String(port)
  const reference = await (await demoContext(browser, workers, origin.origin)).newPage()
  const context = await demoContext(browser, workers, undefined, 0)
  const app = await context.newPage()
  const montage = await browser.newPage()
  const capture = (page: Page, file: string, fullPage = false) =>
    page.screenshot({ path: join(output, file + '.png'), animations: 'disabled', fullPage })
  async function pair(prefix: string) {
    const prototype = await capture(reference, prefix + '-prototipo')
    const react = await capture(app, prefix + '-react')
    const combined = await montage.evaluate(async images => {
      const [left, right] = await Promise.all(images.map(async data => {
        const img = new Image()
        img.src = 'data:image/png;base64,' + data
        await img.decode()
        return img
      }))
      const canvas = document.createElement('canvas')
      canvas.width = left.width + right.width + 4
      canvas.height = left.height
      const context = canvas.getContext('2d')!
      context.fillStyle = '#dce4e9'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(left, 0, 0)
      context.drawImage(right, left.width + 4, 0)
      return canvas.toDataURL('image/png').split(',')[1]
    }, [prototype.toString('base64'), react.toString('base64')])
    await writeFile(join(output, prefix + '-comparacao.png'), Buffer.from(combined, 'base64'))
  }

  for (const viewport of viewports) {
    const size = [viewport.width, viewport.height].join('x')
    await reference.setViewportSize(viewport)
    await app.setViewportSize(viewport)
    for (const item of ADMIN_PAGES) {
      const route = item.path.slice(1)
      const prefix = route + '-' + size
      const hasTitle = route === 'convidados' || route === 'galeria'
      await reference.goto(origin.origin)
      // Normalize only the label of synthetic data. B has actual modules only for guests and gallery.
      await reference.locator('.fake').evaluate(node => { node.textContent = 'DEMONSTRAÇÃO LOCAL — DADOS FICTÍCIOS' })
      const refActive = reference.locator('[data-nav="' + route + '"]')
      await refActive.click()
      await expect(refActive).toHaveAttribute('aria-current', 'page')
      await app.goto(host + item.path)
      const nav = app.getByRole('navigation', { name: 'Administração' })
      const active = nav.getByRole('link', { name: item.label, exact: true })
      const heading = app.getByRole('heading', { level: 1 })
      await expect(heading).toHaveText(item.label)
      await expect(active).toHaveAttribute('aria-current', 'page')
      await expect(app.locator('.admin-context')).toContainText('Administração / ' + item.label)
      await app.waitForLoadState('networkidle')
      expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width)
      await capture(app, 'funcional-' + prefix + '-modulo')
      record(size, item.path, 'módulo integrado', 'Regressão transversal, corpo fora do escopo visual')

      // Keep the shell, trail, real session copy, title, and navigation visible in both captures.
      await conceal(reference.locator('.content > :not(.titlebar), .titlebar #pageSubtitle, .titlebar .actions'))
      await conceal(app.locator('#painel > :not(h1):not(.admin-session)'))
      await reset(reference, '.sidebar, .side-links')
      await reset(app, '.admin-sidebar, .admin-nav')
      if (hasTitle) {
        const refTitle = await reference.locator('#pageTitle').boundingBox()
        const appTitle = await heading.boundingBox()
        expect(appTitle?.x).toBeCloseTo(refTitle!.x, 0)
        expect(appTitle?.y).toBeCloseTo(refTitle!.y, 0)
      }
      await pair(prefix + '-moldura')
      record(size, item.path, 'moldura e faixa inicial', hasTitle ? 'PENDING-REVIEW' : 'PENDING-REVIEW para a moldura, título da maquete conceitual')
      if (route !== 'galeria') continue

      await reference.locator('[data-nav=mural]').focus()
      await reference.keyboard.press('Tab')
      await expect(refActive).toBeFocused()
      await nav.getByRole('link', { name: 'Mural' }).focus()
      await app.keyboard.press('Tab')
      await expect(active).toBeFocused()
      await pair(prefix + '-foco-galeria')
      record(size, item.path, 'foco de teclado em Galeria', 'PENDING-REVIEW')

      const logout = nav.getByRole('link', { name: 'Sair' })
      await app.keyboard.press('Tab')
      await expect(logout).toBeFocused()
      await expect(logout).toHaveAttribute('href', '/cdn-cgi/access/logout')
      await capture(app, 'funcional-' + prefix + '-foco-sair')
      record(size, item.path, 'foco de teclado em Sair e final da faixa', 'BLOCKED — REFERÊNCIA AUSENTE para Sair')
    }

    const summary = app.getByRole('region', { name: 'Resumo RSVP' })
    await app.goto(host + '/resumo')
    await expect(summary.locator('.guest-metric-value')).toHaveCount(5)
    await capture(app, 'funcional-resumo-' + size + '-preenchido', true)
    const empty: AdminSummary = { invitations: 0, confirmed: 0, declined: 0, pending: 0, nominal: 0, additionalSlots: 0,
      availableAdditionalSlots: 0, pendingNominal: 0, confirmedNominal: 0, confirmedAdditional: 0 }
    let release!: () => void
    const pause = new Promise<void>(resolve => { release = resolve })
    const endpoint = host + ADMIN_API + '/summary'
    await app.route(endpoint, async route => {
      await pause
      await route.fulfill({ json: empty })
    }, { times: 1 })
    try {
      await app.reload()
      await expect(summary.getByRole('status')).toHaveText('Carregando…')
      await capture(app, 'funcional-resumo-' + size + '-carregando')
    } finally { release() }
    await expect(summary.locator('.guest-metric-value')).toHaveCount(5)
    await expect(summary.locator('.guest-metric-value').first()).toHaveText('0')
    await capture(app, 'funcional-resumo-' + size + '-vazio', true)
    await app.route(endpoint, route => route.fulfill({ status: 503, json: {} }), { times: 1 })
    await app.reload()
    await expect(summary.getByRole('alert')).toBeVisible()
    await expect(summary.locator('dd')).toHaveCount(0)
    await capture(app, 'funcional-resumo-' + size + '-erro')
    record(size, '/resumo', 'preenchido, carregando, vazio e erro', 'BLOCKED — REFERÊNCIA AUSENTE para o conteúdo')
  }
  await writeFile(join(output, 'manifesto.md'), [
    '# HANDOFF-025B.6 — Navegação e Resumo',
    '',
    '- HEAD: ' + execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    '- Etapa: ' + stage + '. Data UTC: ' + new Date().toISOString() + '. Chromium ' + browser.version() + '.',
    '- Referência B: 02-Convidados-e-Galeria-v03.html. SHA-256: ' + digest + '.',
    '- Fixture: evento de demonstração, identidade A e D1/R2 isolados. A faixa fictícia usa o mesmo texto nos dois lados. Núcleo dos módulos aparece em capturas funcionais separadas, com dados do seed. Vazio, espera e erro do Resumo usam respostas controladas no navegador.',
    '- Diferenças residuais: Sair real inexiste no HTML. A sessão, a trilha, os títulos das quatro áreas conceituais e a indicação de continuidade móvel são próprios do React. Convidados e Galeria têm trilha e título completos em B. Nos pares de foco, a ação real Sair estende a faixa além da última página da maquete. Os estados comparáveis aguardam revisão.',
    '',
    '| Rota | Viewport | Estado | Classificação |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n'))
  console.log('Capturas geradas em ' + output)
} finally {
  await browser?.close()
  await workers?.stop()
  await closeServer(server)
}
