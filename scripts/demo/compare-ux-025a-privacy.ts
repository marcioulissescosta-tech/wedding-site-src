import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { GUEST_WITHDRAW } from '../../shared/guestPhotos.ts'
import { REVOKE_API, REVOKE_PROTECTION_API } from '../../shared/messages.ts'
import { bindLocal, closeServer, demoContext, launchDemoBrowser, prepareDemo, runDemoWorkers } from './runtime.ts'
import { visualAudit } from './visual-audit.ts'

const audit = visualAudit()
const [directory, stage] = process.argv.slice(2)
if (!directory || (stage !== 'antes' && stage !== 'depois')) throw new Error('Informe o diretório do protótipo e a etapa antes ou depois.')
const source = await readFile(join(directory, 'Prototipo-Publico-UX-002D-v02.html'))
const digest = createHash('sha256').update(source).digest('hex')
if (digest !== '7a95bb3ef2a3f6d8989fece5127b52fb4ca4b0095577611bce2100f670bba05b') throw new Error('Hash do protótipo inválido.')
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const root = resolve('.wrangler', 'handoff-025a-privacy-visual')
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
const prototype = `http://127.0.0.1:${await bindLocal(server)}`
let workers: Awaited<ReturnType<typeof runDemoWorkers>> | undefined
let browser: Awaited<ReturnType<typeof launchDemoBrowser>> | undefined

function compare(page: Page, images: Buffer[]) {
  return page.evaluate(async pngs => {
    const [left, right] = await Promise.all(pngs.map(async data => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + data
      await img.decode()
      return img
    }))
    const canvas = document.createElement('canvas')
    canvas.width = left.width + right.width + 4
    canvas.height = Math.max(left.height, right.height)
    const context = canvas.getContext('2d')!
    context.fillStyle = '#e5e4dc'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(left, 0, 0)
    context.drawImage(right, left.width + 4, 0)
    return canvas.toDataURL('image/png').split(',')[1]
  }, images.map(image => image.toString('base64')))
}

try {
  workers = await runDemoWorkers(state, join(scratch, 'build'))
  browser = await launchDemoBrowser(true)
  const app = await (await demoContext(browser, workers)).newPage()
  const reference = await browser.newPage()
  const montage = await browser.newPage()
  await reference.route('**/*', route => new URL(route.request().url()).origin === prototype ? route.continue() : route.abort())
  const origin = workers.site
  const photo = app.getByLabel('Comprovante privado da foto', { exact: true })
  const message = app.getByLabel('Comprovante privado', { exact: true })
  const withdrawPhoto = app.getByRole('button', { name: 'Solicitar retirada da foto' })
  const withdrawMessage = app.getByRole('button', { name: 'Retirar autorização', exact: true })
  const unknown = 'f'.repeat(64)
  const measures = []
  for (const [width, height] of [[320, 780], [390, 844], [768, 1024], [1440, 900]]) {
    const size = `${width}x${height}`
    for (const page of [reference, app]) await page.setViewportSize({ width, height })
    const save = async (page: Page, label: string, mask: Parameters<Page['screenshot']>[0] = {}) => {
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
      return page.screenshot({ path: join(output, `privacidade-${size}-${label}.png`), fullPage: true, animations: 'disabled', ...mask })
    }
    const pair = async (label: string) => {
      const images = [await save(reference, label + '-prototipo'), await save(app, label + '-react')]
      await writeFile(join(output, `privacidade-${size}-${label}-comparacao.png`), Buffer.from(await compare(montage, images), 'base64'))
    }
    await app.goto(origin + '/privacidade')
    await expect(app.getByRole('heading', { name: 'Privacidade', level: 1 })).toBeVisible()
    await reference.goto(prototype + '/#privacidade')
    await reference.reload()
    await reference.evaluate(() => { document.querySelector('.heading .eyebrow')!.textContent = 'Luzia & Marcio' })
    await pair('abertura')
    if (stage === 'antes') {
      for (const heading of ['Retirar autorização de uma foto', 'Retirar autorização de publicação'])
        await app.getByText(heading, { exact: true }).click()
      await save(app, 'formularios-expandidos-react')
      continue
    }
    const bounds = (page: Page, selector: string) => page.locator(selector).first().evaluate(first => {
      const field = first.querySelector('input')!.getBoundingClientRect()
      const rect = first.getBoundingClientRect()
      return { x: rect.x, y: rect.y + scrollY, width: rect.width, height: rect.height, fieldHeight: field.height,
        columns: getComputedStyle(first.parentElement!).gridTemplateColumns,
        overflow: document.documentElement.scrollWidth > innerWidth }
    })
    const ref = await bounds(reference, '.privacy-panels .card')
    const react = await bounds(app, '.privacy-panels .photo-journey-card')
    measures.push({ size, ref, react })
    audit.check(size, () => { expect(react.overflow, size).toBeFalsy() })
    audit.check(size, () => { expect(react.columns, size).toBe(ref.columns) })
    audit.check(size, () => { expect(Math.abs(ref.y - react.y), size).toBeLessThanOrEqual(2) })
    for (const [id, action] of [['receipt', 'withdraw-photo'], ['messageReceipt', 'withdraw-message']]) {
      const input = reference.locator('#' + id)
      const submit = reference.locator(`[data-action="${action}"]`)
      await submit.click()
      await expect(reference.getByText('Informe um comprovante para continuar.').first()).toBeVisible()
      if (id === 'messageReceipt') await save(reference, 'validacao-simulada-prototipo')
      await input.fill(unknown)
      await submit.click()
    }
    await save(reference, 'resposta-simulada-prototipo', { mask: [reference.locator('#receipt,#messageReceipt')] })
    await message.fill('abc')
    await withdrawMessage.click()
    await expect(app.getByText('Confira o comprovante de 64 caracteres.')).toBeVisible()
    await save(app, 'validacao-react')

    let resume!: () => void
    const hold = new Promise<void>(resolve => { resume = resolve })
    const pause = async (route: import('@playwright/test').Route) => { await hold; await route.continue() }
    await app.route('**' + REVOKE_API, pause)
    try {
      await message.fill(unknown)
      await withdrawMessage.click()
      await expect(app.getByText('Processando a retirada…')).toBeVisible()
      await save(app, 'carregamento-react', { mask: [message] })
    } finally { resume() }
    await expect(app.getByText(/^Pedido processado\./)).toHaveCount(1)
    await app.unroute('**' + REVOKE_API, pause)
    await photo.fill(unknown)
    await withdrawPhoto.click()
    await expect(app.getByText(/^Pedido processado\./)).toHaveCount(2)
    await expect(photo).toHaveValue('')
    await expect(message).toHaveValue('')
    await save(app, 'resultado-generico-react')

    await app.route('**' + GUEST_WITHDRAW, route => route.fulfill({ status: 503, json: {} }))
    await photo.fill(unknown)
    await withdrawPhoto.click()
    await expect(app.getByText('A retirada está indisponível.', { exact: false })).toBeVisible()
    await save(app, 'erro-react', { mask: [photo] })
    await app.unroute('**' + GUEST_WITHDRAW)
    await app.route('**' + REVOKE_PROTECTION_API, route => route.fulfill({ json: { mode: 'disabled' } }))
    await message.fill(unknown)
    await withdrawMessage.click()
    await expect(app.getByText('A retirada está indisponível no momento.', { exact: false })).toBeVisible()
    await save(app, 'protecao-inativa-react', { mask: [photo, message] })
    await app.unroute('**' + REVOKE_PROTECTION_API)
  }
  if (measures.length) await writeFile(join(output, 'medicoes.md'), '# Medidas em pixels CSS\n\n```json\n' + JSON.stringify(measures, null, 2) + '\n```\n')
  await writeFile(join(output, 'manifesto.md'), `# HANDOFF-025A.4C · Privacidade (${stage})

- SRC \`${commit}\`. HTML \`#privacidade\` SHA-256 \`${digest}\`. ${new Date().toISOString()}.
- Chromium, 320×780, 390×844, 768×1024 e 1440×900. HTML à esquerda. Mesma fixture anônima, campos vazios na abertura e valor fictício sem registro nos envios.
- Abertura e formulários têm comparação normativa. A confirmação/validação do HTML são simulações. Sucesso genérico, erro, validação, espera e proteção desabilitada têm só evidência funcional no React, BLOCKED — REFERÊNCIA AUSENTE.
- O valor fictício completo foi mascarado. D1/R2 isolados. Erro, espera e proteção foram injetados no navegador. A resposta genérica é real no Worker local.
`)
  await audit.save(output)
  console.log(`Capturas geradas em ${output}`)
} finally {
  await browser?.close()
  await workers?.stop()
  await closeServer(server)
}
