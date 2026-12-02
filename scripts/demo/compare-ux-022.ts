import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { expect } from '@playwright/test'
import type { InvitationView } from '../../shared/rsvp.ts'
import type { SiteContent } from '../../shared/siteContent.ts'
import { shortcuts } from './fixtures.ts'
import { demoContext, launchDemoBrowser, prepareDemo, runDemoWorkers } from './runtime.ts'

const [directory, stage, captureRoot = '.wrangler/handoff-022-fidelidade'] = process.argv.slice(2)
if (!directory || !['antes', 'depois'].includes(stage)) throw new Error('Informe o diretório do HTML original e a etapa antes ou depois.')
const reference = resolve(directory)
const source = await readFile(join(reference, 'Prototipo-Publico-UX-002D-v02.html'))
const output = resolve(captureRoot, stage)
await mkdir(output, { recursive: true })
const root = await mkdtemp(join(output, 'scenario-'))
const state = join(root, 'state')
await mkdir(state)
await prepareDemo(state)

const server = createServer(async ({ url }, response) => {
  if (url === '/') { response.setHeader('Content-Type', 'text/html; charset=utf-8'); response.end(source); return }
  if (url && /^\/assets\/[a-z0-9-]+\.jpg$/.test(url)) {
    try { const asset = await readFile(join(reference, url.slice(1))); response.setHeader('Content-Type', 'image/jpeg'); response.end(asset); return }
    catch { /* A missing reference asset is reported below. */ }
  }
  response.writeHead(404).end()
})
await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
const address = server.address()
if (!address || typeof address === 'string') throw new Error('Endereço local do protótipo indisponível.')

let workers: Awaited<ReturnType<typeof runDemoWorkers>> | undefined
let browser: Awaited<ReturnType<typeof launchDemoBrowser>> | undefined
try {
  workers = await runDemoWorkers(state, join(root, 'build'))
  browser = await launchDemoBrowser(true)
  const app = await (await demoContext(browser, workers)).newPage()
  const prototype = await browser.newPage()
  const comparison = await browser.newPage()
  const group = shortcuts(state, workers.site).find(item => item.code === 'rsvp-duas')!
  await app.goto(group.url)
  await app.getByRole('link', { name: 'Confirme sua presença' }).click()
  await expect(app.getByRole('heading', { name: group.name })).toBeVisible()
  const showSlots = app.getByRole('button', { name: /Adicionar acompanhante/ })
  if (await showSlots.count()) await showSlots.click()
  await app.getByLabel('Nome completo do acompanhante 1').fill('Pessoa fictícia acompanhante')
  await app.getByRole('button', { name: 'Confirmar acompanhante 1' }).click()
  await expect(app.getByText('Pessoa fictícia acompanhante', { exact: true })).toBeVisible()
  await app.reload()
  await expect(app.getByText('Pessoa fictícia acompanhante', { exact: true })).toBeVisible()

  const { view, details } = await app.evaluate(async () => {
    const headers = { 'X-RSVP-Context': sessionStorage.getItem('rsvp-session-context') ?? '' }
    const [view, content] = await Promise.all([
      fetch('/api/invitations/current', { headers }).then(response => response.json() as Promise<InvitationView>),
      fetch('/api/content/invited', { headers }).then(response => response.json() as Promise<SiteContent>),
    ])
    return { view, details: content.event?.details }
  })
  if (!details || view.readOnly || view.guests.length !== 4) throw new Error('Fixture visual diferente do cenário esperado.')
  const month = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: details.timeZone }).format(details.eventAt)
  const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: details.timeZone }).format(details.eventAt)
  const hour = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short', timeZone: details.timeZone }).format(details.eventAt)
  const labels = { PENDING: 'Pendente', CONFIRMED: 'Confirmado', DECLINED: 'Não irá' }
  const guests = view.guests.map((guest, i) => ({ id: i + 1, name: guest.name, type: guest.type === 'REGISTERED' ? 'Nominal' : 'Acompanhante', status: labels[guest.status] }))
  await prototype.goto(`http://127.0.0.1:${address.port}/#convite`)
  await prototype.getByRole('button', { name: 'Simular acesso ao convite' }).click()
  const rsvp = /\/rsvp$/
  for (const route of ['rsvp', 'convite']) {
    await prototype.evaluate(route => { window.location.hash = route }, route)
    await expect(prototype.getByRole('heading', { name: route === 'rsvp' ? 'Confirmar presença' : 'Meu Convite', level: 1 })).toBeVisible()
    await prototype.evaluate(({ guests, month, date, hour, details, view }) => {
      // Only the synthetic values change. The original templates, layout, controls and CSS are rendered by the reference.
      const model = window.eval('state')
      model.guests = guests
      model.authorized = true
      model.closed = view.readOnly
      model.finalized = false
      window.eval('render()')
      document.querySelectorAll('.group-name, .rsvp-header h2').forEach(node => { node.textContent = view.groupName })
      const summary = document.querySelector('.rsvp-header .muted')
      if (summary) summary.textContent = `${guests.filter(guest => guest.type === 'Nominal').length} convidados nominais · até ${view.maxAdditionalGuests} vagas de acompanhantes`
      const eyebrow = document.querySelector('.heading .eyebrow')
      if (eyebrow) eyebrow.textContent = 'Luzia & Marcio · ' + month
      const footer = document.querySelector('.footer')?.firstChild
      if (footer) footer.textContent = 'Luzia & Marcio · ' + month + ' · '
      const dateNode = document.querySelector('.paper-invite .date')
      if (dateNode) dateNode.textContent = date
      const location = document.querySelector('.paper-invite .location')
      if (location) location.replaceChildren(`às ${hour}`, document.createElement('br'), details.venue, document.createElement('br'), details.address)
    }, { guests, month, date, hour, details, view })
    if (route === 'rsvp') await expect(app).toHaveURL(rsvp)
    else { await app.goto(workers.site + '/convite'); await expect(app.locator('.invitation-card time')).toBeVisible() }
    if (stage === 'depois') await expect(app.locator('.invitation-identity')).toContainText(month)
    for (const [width, height] of [[320, 780], [390, 844], [768, 1024], [1440, 900]]) {
      const size = { width, height }
      for (const page of [prototype, app]) { await page.setViewportSize(size); await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' })) }
      if (await app.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error(`Overflow ${route} ${width}`)
      const prefix = join(output, `${route}-${width}x${height}`)
      const sample = await prototype.screenshot({ path: `${prefix}-prototipo.png`, fullPage: true, animations: 'disabled' })
      const actual = await app.screenshot({ path: `${prefix}-react.png`, fullPage: true, animations: 'disabled' })
      const png = await comparison.evaluate(async ([left, right]) => {
        const images = await Promise.all([left, right].map(async png => { const img = new Image(); img.src = `data:image/png;base64,${png}`; await img.decode(); return img }))
        const canvas = document.createElement('canvas')
        canvas.width = images[0].width + images[1].width + 4
        canvas.height = Math.max(images[0].height, images[1].height)
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = '#e5e4dc'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(images[0], 0, 0)
        ctx.drawImage(images[1], images[0].width + 4, 0)
        return canvas.toDataURL('image/png').split(',')[1]
      }, [sample.toString('base64'), actual.toString('base64')])
      await writeFile(`${prefix}-comparacao.png`, Buffer.from(png, 'base64'))
    }
  }
  console.log(`Comparações disponíveis em ${output}`)
} finally {
  await browser?.close()
  await workers?.stop()
  server.close()
}
