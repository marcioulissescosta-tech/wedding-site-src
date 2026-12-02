import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { GIFTS_API, type Gift } from '../../shared/gifts.ts'
import { RSVP_CONTEXT_HEADER } from '../../shared/rsvp.ts'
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
const root = resolve('.wrangler', 'handoff-025a-gifts-visual')
await mkdir(root, { recursive: true })
const scratch = await mkdtemp(join(root, 'cenario-'))
const output = join(scratch, stage)
const state = join(scratch, 'state')
await mkdir(output)
await mkdir(state)
await prepareDemo(state)
const server = createServer((request, response) => {
  if (request.url !== '/') { response.writeHead(404).end(); return }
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
  await app.goto(shortcuts(state, workers.site)[0].url)
  await expect(app.getByRole('button', { name: 'Sair do convite' })).toBeVisible()
  await app.goto(workers.site + '/presentes')
  const fixtures = await app.evaluate(async ({ api, contextHeader }) => {
    const headers = { [contextHeader]: sessionStorage.getItem('rsvp-session-context') ?? '' }
    const result = await fetch(api + '/catalog?offset=0', { headers })
    if (!result.ok) throw new Error('Catálogo indisponível.')
    const { items } = await result.json() as { items: Gift[] }
    return Promise.all(items.map(async item => {
      const price = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(item.suggestedCents / 100)
      const media = item.mediaId ? await fetch(api + '/media/' + item.mediaId, { headers }) : null
      const bytes = media?.ok ? await media.blob() : null
      const image = bytes ? await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = reject
        reader.readAsDataURL(bytes)
      }) : null
      return { title: item.title, price, image, alt: item.alt }
    }))
  }, { api: GIFTS_API, contextHeader: RSVP_CONTEXT_HEADER })
  expect(fixtures.length).toBeGreaterThan(0)
  const measures = []
  for (const [width, height] of [[320, 780], [390, 844], [768, 1024], [1440, 900]]) {
    const size = `${width}x${height}`
    for (const page of [app, reference]) await page.setViewportSize({ width, height })
    const save = (page: Page, label: string, fullPage = true, mask: Parameters<Page['screenshot']>[0] = {}) =>
      page.screenshot({ path: join(output, `presentes-${size}-${label}.png`), fullPage, animations: 'disabled', ...mask })
    const pair = async (label: string, fullPage = true) => {
      const images = [await save(reference, label + '-prototipo', fullPage), await save(app, label + '-react', fullPage)]
      await writeFile(join(output, `presentes-${size}-${label}-comparacao.png`), Buffer.from(await compare(montage, images), 'base64'))
    }
    await app.goto(workers.site + '/presentes')
    const open = app.getByRole('button', { name: 'Ver presente ' + fixtures[0].title, exact: true })
    await expect(open).toBeVisible()
    await reference.goto(prototype + '/#presentes')
    await reference.reload()
    await reference.evaluate(items => {
      document.querySelector('.heading .eyebrow')!.textContent = 'Luzia & Marcio'
      document.querySelector('.footer')!.firstChild!.textContent = 'Luzia & Marcio · '
      const grid = document.querySelector('.gift-grid')!
      const template = grid.firstElementChild!
      grid.replaceChildren(...items.map((item, index) => {
        const card = template.cloneNode(true) as HTMLElement
        card.querySelector('h3')!.textContent = item.title
        card.querySelector('p')!.textContent = 'Valor simbólico: ' + item.price
        card.querySelector('button')!.setAttribute('data-action', 'gift-' + index)
        const slot = card.querySelector('.gift-image')!
        if (item.image) {
          const image = document.createElement('img')
          image.alt = item.alt ?? ''
          image.src = item.image
          image.style.cssText = 'width:100%;height:100%;object-fit:cover;min-height:0'
          slot.removeAttribute('aria-hidden')
          slot.replaceChildren(image)
        } else slot.textContent = '🎁'
        return card
      }))
    }, fixtures)
    if (fixtures[0].image) await expect(app.getByAltText(fixtures[0].alt ?? '', { exact: true }).first()).toBeVisible()
    await pair('catalogo')
    const rects = (page: Page) => page.evaluate(() => {
      const card = document.querySelector('.gift-grid')?.firstElementChild?.getBoundingClientRect()
      return { overflow: document.documentElement.scrollWidth > innerWidth,
        card: card?.toJSON(), columns: getComputedStyle(document.querySelector('.gift-grid')!).gridTemplateColumns }
    })
    const ref = await rects(reference)
    const react = await rects(app)
    measures.push({ size, ref, react })
    if (stage === 'depois') {
      audit.check(size, () => { expect(react.overflow, size).toBeFalsy() })
      audit.check(size, () => { expect(react.columns, size).toBe(ref.columns) })
      audit.check(size, () => { expect(Math.abs(react.card.y - ref.card.y), size).toBeLessThanOrEqual(2) })
    }
    await reference.locator('[data-action="gift-0"]').click()
    await reference.getByRole('dialog').evaluate((dialog, item) => {
      dialog.querySelector('h2')!.textContent = item.title
      const price = dialog.querySelector('p')!
      price.lastChild!.textContent = ' ' + item.price
      if (item.image) {
        const slot = dialog.querySelector('.dialog-head')!.nextElementSibling!
        const image = document.createElement('img')
        image.alt = item.alt ?? ''
        image.src = item.image
        image.style.cssText = 'display:block;width:100%;height:190px;object-fit:cover'
        slot.replaceChildren(image)
      }
    }, fixtures[0])
    await open.click()
    await expect(app.getByRole('heading', { name: fixtures[0].title }).last()).toBeVisible()
    const simulation = app.getByText('SIMULAÇÃO — NÃO REALIZAR PAGAMENTO', { exact: true })
    await expect(simulation).toBeVisible()
    await pair('detalhe', false)
    if (stage === 'antes') continue

    const dialog = app.getByRole('dialog', { name: fixtures[0].title, exact: true })
    await expect(dialog.getByRole('button', { name: 'Fechar', exact: true })).toBeFocused()
    const name = 'Remetente fictício'
    const message = 'Recado fictício para a auditoria visual.'
    await app.getByLabel('Informar meu nome').check()
    await app.getByLabel('Seu nome', { exact: true }).fill(name)
    await app.getByLabel('Mensagem de votos (opcional)').fill(message)
    const consent = app.getByLabel('Autorizo a publicação', { exact: false })
    await expect(consent).not.toBeChecked()
    await consent.check()
    await reference.locator('#sender').fill(name)
    await reference.getByRole('dialog').locator('textarea').fill(message)
    await reference.getByRole('dialog').getByRole('checkbox').check()
    for (const page of [reference, app]) {
      await page.getByRole('dialog').evaluate(element => { element.scrollTop = element.scrollHeight })
    }
    await pair('formulario', false)
    await dialog.getByRole('button', { name: 'Registrar declaração' }).click()
    await expect(dialog.getByText('Declaração e mensagem registradas.', { exact: true })).toBeVisible()
    const receipt = dialog.getByLabel('comprovante privado', { exact: true })
    await receipt.scrollIntoViewIfNeeded()
    await save(app, 'comprovante-react', false, { mask: [receipt] })
    await app.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(open).toBeFocused()
  }
  await writeFile(join(output, 'medicoes.md'), '# Medidas em pixels CSS\n\n```json\n' + JSON.stringify(measures, null, 2) + '\n```\n')
  await writeFile(join(output, 'manifesto.md'), `# HANDOFF-025A.4A · Presentes e Pix (${stage})

- SRC \`${commit}\`. HTML \`#presentes\` SHA-256 \`${digest}\`.
- Chromium, 320×780, 390×844, 768×1024 e 1440×900. HTML à esquerda.
- Mesmos títulos, valores e imagens sintéticos nos dois lados. O HTML usa imagens da fixture nos espaços das ilustrações demonstrativas.
- Pix não pagável. No formulário, ambos os lados usam o mesmo nome e recado sintéticos e consentimento marcado. O comprovante da confirmação React foi mascarado.
- Não há equivalência normativa para QR, cópia, identificação de grupo, IA e comprovante. Consulte o contrato da página.
`)
  await audit.save(output)
  console.log(`Capturas geradas em ${output}`)
} finally {
  await browser?.close()
  await workers?.stop()
  await closeServer(server)
}
