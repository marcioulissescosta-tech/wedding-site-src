import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { expect } from '@playwright/test'
import { bindLocal, closeServer, demoContext, launchDemoBrowser, prepareDemo, runDemoWorkers } from './runtime.ts'

const [original, stage] = process.argv.slice(2)
if (!original || !['antes', 'depois'].includes(stage)) throw new Error('Informe o HTML original e a etapa antes ou depois.')
const source = await readFile(original)
const digest = createHash('sha256').update(source).digest('hex')
if (digest !== 'd189ac024bca43c0a46c0316bf7403ec276b1b619fe8363100ee74f57faf6115') {
  throw new Error('O arquivo não corresponde ao protótipo administrativo original de Convidados e Galeria v0.3.')
}

const output = resolve('.wrangler', 'handoff-024a-visual', stage)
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
try {
  workers = await runDemoWorkers(state, join(scratch, 'build'))
  browser = await launchDemoBrowser(true)
  const origin = `http://127.0.0.1:${port}`
  const reference = await (await demoContext(browser, workers, origin)).newPage()
  const app = await (await demoContext(browser, workers, undefined, 0)).newPage()
  const montage = await browser.newPage()
  const viewports = [
    { width: 320, height: 780 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ]
  await reference.goto(origin)
  await reference.locator('.fake').evaluate(node => { node.textContent = 'DEMONSTRAÇÃO LOCAL — DADOS FICTÍCIOS' })

  for (const [route, title] of [['convidados', 'Convidados'], ['galeria', 'Galeria']]) {
    await reference.locator(`[data-nav=${route}]`).click()
    await expect(reference.locator('#pageTitle')).toHaveText(title)
    await app.goto(`${workers.admin.origin}/${route}`)
    await expect(app.getByRole('heading', { level: 1 })).toHaveText(title)
    // Use CSSOM properties so masking also works under the real Worker's CSP.
    await reference.locator('.content, #pageTitle').evaluateAll(nodes => nodes.forEach(node => {
      if (node instanceof HTMLElement) node.style.visibility = node.id === 'pageTitle' ? 'visible' : 'hidden'
    }))
    await app.locator('#painel, #painel > h1').evaluateAll(nodes => nodes.forEach(node => {
      if (node instanceof HTMLElement) node.style.visibility = node.tagName === 'H1' ? 'visible' : 'hidden'
    }))

    for (const viewport of viewports) {
      const prefix = join(output, `${route}-${viewport.width}x${viewport.height}`)
      await reference.setViewportSize(viewport)
      await app.setViewportSize(viewport)
      await reference.locator('.sidebar, .side-links').evaluateAll(nodes => nodes.forEach(node => { node.scrollLeft = 0 }))
      if (stage === 'depois') {
        await app.locator('.admin-sidebar, .admin-nav').evaluateAll(nodes => nodes.forEach(node => { node.scrollLeft = 0 }))
        expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width)
        const refTitle = await reference.locator('#pageTitle').boundingBox()
        const appTitle = await app.locator('#painel > h1').boundingBox()
        expect(appTitle?.x).toBe(refTitle?.x)
        expect(appTitle?.y).toBe(refTitle?.y)
      }
      // Section bodies belong to later PRs. Compare the common shell and shared h1 only.
      const prototype = await reference.screenshot({ path: `${prefix}-prototipo.png`, animations: 'disabled' })
      const react = await app.screenshot({ path: `${prefix}-react.png`, animations: 'disabled' })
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
      await writeFile(`${prefix}-comparacao.png`, Buffer.from(combined, 'base64'))
    }
  }

  await reference.locator('.content').evaluate(node => { (node as HTMLElement).style.visibility = '' })
  await reference.locator('[data-nav=resumo]').click()
  await expect(reference.getByText('Área ainda não prototipada', { exact: false }).first()).toBeVisible()
  await app.goto(workers.admin.origin + '/resumo')
  await expect(app.getByText('vagas de acompanhante a preencher', { exact: false })).toBeVisible()
  for (const viewport of viewports) {
    await app.setViewportSize(viewport)
    await app.screenshot({ path: join(output, `resumo-${viewport.width}x${viewport.height}-react.png`), fullPage: true, animations: 'disabled' })
  }
  console.log(`Capturas geradas em ${output}`)
} finally {
  await browser?.close()
  await workers?.stop()
  await closeServer(server)
}
