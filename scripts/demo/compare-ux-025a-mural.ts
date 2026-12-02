import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { MURAL_API, type MuralLayout } from '../../shared/messages.ts'
import { seedGift, seedGiftMessage } from '../gifts-fixtures.ts'
import { createFixtureRuntime, seedGroup } from '../rsvp-fixtures.ts'
import { bindLocal, closeServer, demoContext, launchDemoBrowser, prepareDemo, runDemoWorkers } from './runtime.ts'
import { visualAudit } from './visual-audit.ts'

const audit = visualAudit()
const [directory, stage] = process.argv.slice(2)
if (!directory || (stage !== 'antes' && stage !== 'depois')) throw new Error('Informe o diretório do protótipo e a etapa antes ou depois.')
const source = await readFile(join(directory, 'Prototipo-Publico-UX-002D-v02.html'))
const digest = createHash('sha256').update(source).digest('hex')
if (digest !== '7a95bb3ef2a3f6d8989fece5127b52fb4ca4b0095577611bce2100f670bba05b') throw new Error('Hash do protótipo inválido.')
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const root = resolve('.wrangler', 'handoff-025a-mural-visual')
await mkdir(root, { recursive: true })
const scratch = await mkdtemp(join(root, 'cenario-'))
const output = join(scratch, stage)
const state = join(scratch, 'state')
await mkdir(output)
await mkdir(state)
await prepareDemo(state)

const samples = [
  'Que esta nova etapa tenha muitos sorrisos e momentos especiais.',
  'Que a vida de vocês seja cheia de companheirismo, alegria e descobertas.',
  'Todo o amor do mundo para essa nova caminhada!',
]
const runtime = createFixtureRuntime(state)
const tokens = new Map<string, string>()
try {
  const db = await runtime.getD1Database('DB')
  const now = Date.now() - 60_000
  const actor = 'a'.repeat(64)
  const fixtures: { label: string; layout: MuralLayout; bodies: string[] }[] = [
    { label: 'cards', layout: 'CARDS', bodies: samples },
    { label: 'baloes', layout: 'COMIC_BUBBLES', bodies: samples },
    { label: 'quotes', layout: 'QUOTES', bodies: samples },
    { label: 'vazio', layout: 'CARDS', bodies: [] },
    { label: 'paginacao', layout: 'CARDS', bodies: [...samples, ...Array.from({ length: 23 }, (_, index) => 'Recado fictício ' + (index + 4))] },
  ]
  for (const { label, layout, bodies } of stage === 'antes' ? fixtures.slice(0, 1) : fixtures) {
    const group = await seedGroup(db, 'Auditoria Mural ' + label)
    const gift = await seedGift(db, group.eventId, 'Presente do cenário visual')
    const statements = []
    if (layout !== 'CARDS') statements.push(db.prepare(`INSERT INTO mural_presentation(event_id, draft_layout, published_layout, version,
      updated_by, updated_at, published_at) VALUES (?1,?2,?2,1,?3,?4,?4)`).bind(group.eventId, layout, actor, now))
    for (const [index, body] of bodies.entries()) {
      const time = now - index
      const id = await seedGiftMessage(db, gift.id, body, true, time)
      statements.push(
        db.prepare(`UPDATE gift_contributions SET sender_name = ?1 WHERE id =
          (SELECT gift_contribution_id FROM gift_messages WHERE id = ?2)`).bind('ABC'[index % 3] + ' fictício', id),
        db.prepare(`UPDATE gift_messages SET moderation_status='APPROVED', moderated_at=?1, published_at=?1,
          moderated_by=?2 WHERE id=?3`).bind(time, actor, id),
      )
    }
    if (statements.length) await db.batch(statements)
    tokens.set(label, group.token)
  }
} finally { await runtime.dispose() }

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
  const origin = workers.site
  browser = await launchDemoBrowser(true)
  const reference = await browser.newPage()
  const montage = await browser.newPage()
  await reference.route('**/*', route => new URL(route.request().url()).origin === prototype ? route.continue() : route.abort())
  const pages = new Map<string, Page>()
  for (const [label, token] of tokens) {
    const page = await (await demoContext(browser, workers)).newPage()
    await page.goto(origin + '/convite?destino=%2Fmural#' + token)
    await expect(page).toHaveURL(origin + '/mural')
    pages.set(label, page)
  }
  const cards = pages.get('cards')!
  const measures = []
  for (const [width, height] of [[320, 780], [390, 844], [768, 1024], [1440, 900]]) {
    const size = `${width}x${height}`
    for (const page of [reference, ...pages.values()]) await page.setViewportSize({ width, height })
    const save = (page: Page, label: string, fullPage = true) =>
      page.screenshot({ path: join(output, `mural-${size}-${label}.png`), fullPage, animations: 'disabled' })
    await cards.goto(origin + '/mural')
    const list = cards.getByRole('list', { name: 'Recados publicados' })
    await expect(list.getByRole('listitem')).toHaveCount(3)
    await reference.goto(prototype + '/#mural')
    await reference.reload()
    await reference.evaluate(() => {
      document.querySelector('.heading .eyebrow')!.textContent = 'Luzia & Marcio'
      document.querySelector('.footer')!.firstChild!.textContent = 'Luzia & Marcio · '
      document.querySelector('.mural-card p')!.textContent = '— A.'
    })
    const positions = (page: Page, selector: string) => page.locator(selector).first().evaluate(card => {
      const { x, y, width, height } = card.getBoundingClientRect()
      const quote = card.querySelector('blockquote')!
      return { x, y, width, height, typography: getComputedStyle(quote).font,
        overflow: document.documentElement.scrollWidth > innerWidth,
        columns: getComputedStyle(card.parentElement!).gridTemplateColumns }
    })
    const ref = await positions(reference, '.mural-card')
    const react = await positions(cards, '.mural-entry')
    measures.push({ size, ref, react })
    if (stage === 'depois') {
      audit.check(size, () => { expect(react.overflow, size).toBeFalsy() })
      audit.check(size, () => { expect(react.columns, size).toBe(ref.columns) })
      audit.check(size, () => { expect(react.typography, size).toBe(ref.typography) })
      audit.check(size, () => { expect(Math.abs(ref.y - react.y), size).toBeLessThanOrEqual(2) })
    }
    const images = [await save(reference, 'cards-prototipo'), await save(cards, 'cards-react')]
    await writeFile(join(output, `mural-${size}-cards-comparacao.png`), Buffer.from(await compare(montage, images), 'base64'))
    if (stage === 'antes') continue

    await list.getByRole('button', { name: 'Curtir recado' }).first().click()
    const undo = list.getByRole('button', { name: 'Desfazer curtida' })
    await expect(undo).toHaveAttribute('aria-pressed', 'true')
    await save(cards, 'curtida-react')
    await undo.click()
    await expect(undo).toHaveCount(0)

    for (const [label, layout] of [['baloes', 'COMIC_BUBBLES'], ['quotes', 'QUOTES']]) {
      const page = pages.get(label)!
      await expect(page.getByRole('list', { name: 'Recados publicados' })).toHaveAttribute('data-layout', layout)
      await save(page, label + '-react')
    }
    const empty = pages.get('vazio')!
    await expect(empty.getByText('Ainda não há recados publicados.')).toBeVisible()
    await save(empty, 'vazio-react')
    const paging = pages.get('paginacao')!
    await paging.goto(origin + '/mural')
    await paging.getByRole('link', { name: 'Próxima no mural' }).click()
    await expect(paging.getByRole('listitem').filter({ hasText: 'Recado fictício 25' })).toBeVisible()
    await save(paging, 'paginacao-react')

    const api = '**' + MURAL_API
    const failure = (route: import('@playwright/test').Route) => route.fulfill({ status: 503, json: {} })
    await cards.route(api, failure)
    await cards.reload()
    await expect(cards.getByRole('alert')).toContainText('mural está indisponível')
    await save(cards, 'erro-react')
    await cards.unroute(api, failure)
    let resume!: () => void
    const hold = new Promise<void>(resolve => { resume = resolve })
    const delay = async (route: import('@playwright/test').Route) => { await hold; await route.continue() }
    await cards.route(api, delay)
    try {
      await cards.getByRole('button', { name: 'Tentar novamente' }).click()
      await expect(cards.getByText('Carregando mural…')).toBeVisible()
      await save(cards, 'carregamento-react')
    } finally { resume() }
    await expect(list).toBeVisible()
    await cards.unroute(api, delay)
  }
  await writeFile(join(output, 'medicoes.md'), '# Medidas em pixels CSS\n\n```json\n' + JSON.stringify(measures, null, 2) + '\n```\n')
  await writeFile(join(output, 'manifesto.md'), `# HANDOFF-025A.4B · Mural público (${stage})

- SRC \`${commit}\`. HTML \`#mural\` SHA-256 \`${digest}\`. ${new Date().toISOString()}.
- Chromium, 320×780, 390×844, 768×1024 e 1440×900. HTML à esquerda. Mesmos três recados e iniciais A., B. e C. fictícios. Estado inicial sem curtidas.
- Comparação normativa da abertura e Cards, incluindo a posição do coração. O estado pressionado tem evidência funcional apenas. Balões, Quotes, carregamento, vazio, erro e segunda página são BLOCKED — REFERÊNCIA AUSENTE.
- Autorização e ambiente D1/R2 local isolados. Erro e carregamento capturados com falha e latência injetadas no navegador.
`)
  await audit.save(output)
  console.log(`Capturas geradas em ${output}`)
} finally {
  await browser?.close()
  await workers?.stop()
  await closeServer(server)
}
