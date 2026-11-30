import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { expect, type Locator } from '@playwright/test'
import type { Page } from '../../shared/admin.ts'
import type { AdminGift, PixAdmin } from '../../shared/gifts.ts'
import type { AdminMessage } from '../../shared/messages.ts'
import { bindLocal, closeServer, demoContext, launchDemoBrowser, prepareDemo, runDemoWorkers } from './runtime.ts'

const [file, stage] = process.argv.slice(2)
if (!file || !['antes', 'depois'].includes(stage)) throw new Error('Informe o HTML original e a etapa antes ou depois.')
const html = await readFile(file)
if (createHash('sha256').update(html).digest('hex') !== '846cf46708ecc7ca25bfb2432000fb526fcb0ccbb8708cbe8d49bba9f3c30510') {
  throw new Error('O arquivo não é o protótipo original v0.3.')
}
const output = resolve('.wrangler/handoff-024d-visual', stage)
await mkdir(output, { recursive: true })
const scratch = await mkdtemp(join(output, 'cenario-'))
const state = join(scratch, 'state')
await mkdir(state)
await prepareDemo(state)
const server = createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html) })
const origin = `http://127.0.0.1:${await bindLocal(server)}`
let workers: Awaited<ReturnType<typeof runDemoWorkers>> | undefined
let browser: Awaited<ReturnType<typeof launchDemoBrowser>> | undefined
try {
  workers = await runDemoWorkers(state, join(scratch, 'build'))
  browser = await launchDemoBrowser(true)
  const ref = await (await demoContext(browser, workers, origin)).newPage()
  const app = await (await demoContext(browser, workers, undefined, 0)).newPage()
  const montage = await browser.newPage()
  await Promise.all([ref.goto(origin), app.goto(workers.admin.origin + '/presentes')])
  const seed = await app.evaluate(async () => {
    async function get<T>(path: string): Promise<T> {
      const response = await fetch('/api/admin/gifts' + path)
      if (!response.ok) throw new Error('Falha ao carregar a fixture protegida.')
      return response.json()
    }
    const catalog = (await get<Page<AdminGift>>('?limit=50')).items.filter(gift => gift.deletedAt === null)
    const reports = (await get<Page<AdminMessage>>('/messages?limit=50')).items
    const gifts = await Promise.all(catalog.map(async (gift, index) => {
      const pix = await get<PixAdmin>(`/${gift.id}/pix`)
      return { id: index + 1, name: gift.title, desc: gift.description, published: Boolean(gift.published), archived: false,
        value: gift.suggestedCents / 100, donations: reports.filter(item => item.title === gift.title).length,
        imageName: gift.mediaId ? 'Imagem fictícia' : '',
        alt: gift.alt, pix: pix.proposal ? 'Pendente' : pix.current ? 'Configurado' : 'Não configurado',
        pixStatus: pix.proposal ? 'PROPOSED' : pix.current ? 'PUBLISHED' : 'NONE' }
    }))
    return { gifts, reports: reports.map((item, index) => ({
      id: index + 1, gift: item.title, sender: item.sender, text: item.body, status: item.status,
      consent: item.consent, revoked: item.revokedAt !== null, date: new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' }).format(item.createdAt),
    })) }
  })
  await ref.evaluate(seed => {
    const gifts = window.eval('gifts')
    gifts.splice(0, gifts.length, ...seed.gifts)
    const messages = window.eval('messages')
    messages.splice(0, messages.length, ...seed.reports)
    window.eval('render()')
  }, seed)

  async function capture(name: string, left: Locator, right: Locator) {
    for (const [width, height] of [[320, 780], [390, 844], [768, 1024], [1440, 900]]) {
      const prefix = join(output, `${name}-${width}x${height}`)
      await Promise.all([ref.setViewportSize({ width, height }), app.setViewportSize({ width, height })])
      for (const page of [ref, app]) await page.evaluate(() => window.scrollTo(0, 0))
      if (stage === 'depois') expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      const images = await Promise.all([left.screenshot({ path: prefix + '-prototipo.png', animations: 'disabled' }),
        right.screenshot({ path: prefix + '-react.png', animations: 'disabled' })])
      const joined = await montage.evaluate(async images => {
        const [a, b] = await Promise.all(images.map(async bytes => {
          const img = new Image(); img.src = 'data:image/png;base64,' + bytes; await img.decode(); return img
        }))
        const canvas = document.createElement('canvas')
        canvas.width = a.width + b.width + 4; canvas.height = Math.max(a.height, b.height)
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = '#dce4e9'; ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(a, 0, 0); ctx.drawImage(b, a.width + 4, 0)
        return canvas.toDataURL().split(',')[1]
      }, images.map(image => image.toString('base64')))
      await writeFile(prefix + '-comparacao.png', Buffer.from(joined, 'base64'))
    }
  }

  const gift = seed.gifts[0]
  const open = app.getByRole('button', { name: stage === 'antes' ? `Abrir presente ${gift.name}` : `Editar ${gift.name}`, exact: true })
  await expect(open).toBeVisible()
  await capture('catalogo', ref.locator('.content'), app.locator('#painel'))
  if (stage === 'depois') {
    await ref.locator('#search').fill(gift.name)
    await app.getByRole('searchbox', { name: 'Buscar presente' }).fill(gift.name)
    await expect(open).toBeVisible()
    await capture('catalogo-filtro', ref.locator('.content'), app.locator('#painel'))
  }
  await ref.locator('#table tbody').getByRole('button', { name: 'Editar' }).first().click()
  await open.click()
  if (stage === 'antes') await app.getByRole('button', { name: 'Editar presente', exact: true }).click()
  const drawer = app.getByRole('dialog', { name: /^Editar presente/ })
  await expect(drawer).toBeVisible()
  if (stage === 'depois') await expect(drawer.getByLabel('Nome do presente')).toHaveValue(gift.name)
  await capture('editor', ref.getByRole('dialog'), drawer)
  if (stage === 'antes') await drawer.getByText('Configuração Pix do presente', { exact: true }).click()
  const pix = drawer.getByRole('region', { name: 'Configuração Pix' })
  await expect(pix.getByLabel('Código de simulação')).toBeVisible()
  await capture('pix', ref.locator('.form-section').nth(2), pix)
  await app.keyboard.press('Escape')
  await ref.getByRole('button', { name: 'Fechar painel' }).click()
  if (stage === 'depois') {
    const searchbox = app.getByRole('searchbox', { name: 'Buscar presente' })
    await ref.locator('#search').fill('')
    await searchbox.fill('')
    await ref.getByRole('button', { name: /^Não publicados/ }).click()
    await app.getByRole('button', { name: 'Não publicados', exact: true }).click()
    await expect(app.getByRole('button', { name: 'Editar Presente fictício em rascunho' })).toBeVisible()
    await capture('catalogo-rascunhos', ref.locator('.content'), app.locator('#painel'))
    await ref.getByRole('button', { name: /Novo presente/ }).click()
    await app.getByRole('button', { name: 'Novo presente', exact: true }).click()
    await capture('novo-presente', ref.getByRole('dialog'), app.getByRole('dialog', { name: 'Novo presente' }))
    await app.keyboard.press('Escape')
    await ref.getByRole('button', { name: 'Fechar painel' }).click()
    await ref.getByRole('button', { name: /^Todos/ }).click()
    await app.getByRole('button', { name: 'Todos', exact: true }).click()
    const proposal = seed.gifts.find(item => item.pixStatus === 'PROPOSED')!
    await ref.locator('#search').fill(proposal.name)
    await searchbox.fill(proposal.name)
    await ref.locator('#table tbody').getByRole('button', { name: 'Editar' }).click()
    await app.getByRole('button', { name: 'Editar ' + proposal.name, exact: true }).click()
    const pending = app.getByRole('region', { name: 'Configuração Pix' })
    await expect(pending.getByRole('heading', { name: 'Proposta pendente' })).toBeVisible()
    await capture('pix-pendente', ref.locator('.form-section').nth(2), pending)
    await app.keyboard.press('Escape')
    await ref.getByRole('button', { name: 'Fechar painel' }).click()
  }
  await ref.getByRole('tab', { name: 'Recados aos noivos' }).click()
  if (stage === 'depois') await app.getByRole('link', { name: 'Recados aos noivos', exact: true }).click()
  await expect(app.getByRole('heading', { name: stage === 'antes' ? 'Recado para os Noivos' : 'Recados aos noivos', exact: true })).toBeVisible()
  if (stage === 'depois' && seed.reports.length) await expect(app.getByRole('button', { name: 'Revisar', exact: true }).first()).toBeVisible()
  await capture('recados', ref.locator('.content'), app.locator('#painel'))
  if (stage === 'depois' && seed.reports.length) {
    await ref.getByRole('button', { name: 'Revisar', exact: true }).first().click()
    await app.getByRole('button', { name: 'Revisar', exact: true }).first().click()
    await capture('revisao-recado', ref.getByRole('dialog'), app.getByRole('dialog'))
    await app.keyboard.press('Escape')
    await ref.getByRole('button', { name: 'Fechar painel' }).click()
    await ref.getByRole('button', { name: /^Fila de moderação/ }).click()
    await app.getByRole('button', { name: 'Fila de moderação', exact: true }).click()
    await expect(app.getByRole('button', { name: 'Revisar', exact: true })).toHaveCount(1)
    await capture('recados-fila', ref.locator('.content'), app.locator('#painel'))
  }
  console.log(`Capturas geradas em ${output}`)
} finally {
  await browser?.close()
  await workers?.stop()
  await closeServer(server)
}
