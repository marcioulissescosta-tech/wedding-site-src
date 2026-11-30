import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { expect, type Locator } from '@playwright/test'
import type { Page } from '../../shared/admin.ts'
import type { AdminMessage } from '../../shared/messages.ts'
import { REVOKE_API } from '../../shared/messages.ts'
import { createFixtureRuntime } from '../rsvp-fixtures.ts'
import { bindLocal, closeServer, demoContext, launchDemoBrowser, prepareDemo, runDemoWorkers } from './runtime.ts'
import { MAIN_EVENT } from './constants.ts'

const [file, stage] = process.argv.slice(2)
if (!file || !['antes', 'depois'].includes(stage)) throw new Error('Informe o HTML original e a etapa antes ou depois.')
const after = stage === 'depois'
const html = await readFile(file)
if (createHash('sha256').update(html).digest('hex') !== '846cf46708ecc7ca25bfb2432000fb526fcb0ccbb8708cbe8d49bba9f3c30510') {
  throw new Error('O arquivo não é o protótipo original v0.3.')
}
const output = resolve('.wrangler/handoff-024e-visual', stage)
await mkdir(output, { recursive: true })
const scratch = await mkdtemp(join(output, 'cenario-'))
const state = join(scratch, 'state')
await mkdir(state)
await prepareDemo(state)
const server = createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html) })
const origin = 'http://127.0.0.1:' + await bindLocal(server)
let workers: Awaited<ReturnType<typeof runDemoWorkers>> | undefined
let browser: Awaited<ReturnType<typeof launchDemoBrowser>> | undefined
try {
  workers = await runDemoWorkers(state, join(scratch, 'build'))
  browser = await launchDemoBrowser(true)
  const ref = await (await demoContext(browser, workers, origin)).newPage()
  const app = await (await demoContext(browser, workers, undefined, 0)).newPage()
  const montage = await browser.newPage()
  await Promise.all([ref.goto(origin), app.goto(workers.admin.origin + '/mural')])
  const result = await app.evaluate(async () => {
    const result = await fetch('/api/admin/gifts/messages?limit=50')
    if (!result.ok) throw new Error('Falha ao carregar a fixture protegida.')
    return result.json() as Promise<Page<AdminMessage>>
  })
  await ref.evaluate(items => {
    const messages = window.eval('messages')
    messages.splice(0, messages.length, ...items.map((item, index) => ({
      id: index + 1, gift: item.title, sender: item.sender, text: item.body, status: item.status,
      consent: item.consent, revoked: item.revokedAt !== null,
    })))
    window.eval("changeModule('mural')")
  }, result.items)

  async function capture(name: string, left: Locator, right: Locator) {
    for (const [width, height] of [[320, 780], [390, 844], [768, 1024], [1440, 900]]) {
      const prefix = join(output, name + '-' + width + 'x' + height)
      await Promise.all([ref.setViewportSize({ width, height }), app.setViewportSize({ width, height })])
      for (const page of [ref, app]) {
        await page.evaluate(() => window.scrollTo(0, 0))
        await page.locator('body').evaluate(() => document.fonts.ready.then(() => undefined))
      }
      if (after) expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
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

  const refContent = ref.locator('.content')
  const appContent = app.locator('#painel')
  const refFilter = (label: string) => ref.locator('#statusFilters').getByRole('button', { name: new RegExp('^' + label + ' \\d+$') })
  const appFilter = (label: string) => app.getByRole('button', { name: label, exact: true })
  if (!after) await app.getByLabel('Filtrar mensagens').selectOption('')
  await expect(app.getByText(result.items[0].sender, { exact: after }).first()).toBeVisible()
  await capture('moderacao', refContent, appContent)

  await refFilter('Fila de moderação').click()
  if (after) await appFilter('Fila de moderação').click()
  else await app.getByLabel('Filtrar mensagens').selectOption('queue')
  if (after) await expect(app.getByRole('button', { name: 'Revisar', exact: true })).toHaveCount(1)
  else await expect(app.getByRole('button', { name: 'Aprovar publicação', exact: true })).toBeVisible()
  await capture('fila', refContent, appContent)

  if (after) {
    await ref.getByRole('button', { name: 'Revisar' }).click()
    await app.getByRole('button', { name: 'Revisar' }).click()
    await capture('revisar-pendente', ref.getByRole('dialog'), app.getByRole('dialog'))
    await ref.getByRole('button', { name: 'Aprovar', exact: true }).click()
    await app.getByRole('button', { name: 'Aprovar', exact: true }).click()
    await capture('confirmar-moderacao', ref.getByRole('alertdialog'), app.getByRole('dialog', { name: 'Aprovar publicação no mural?' }))
    await ref.getByRole('button', { name: 'Cancelar' }).click()
    await app.getByRole('button', { name: 'Cancelar' }).click()
    await ref.getByRole('button', { name: 'Fechar painel' }).click()
    await app.getByRole('button', { name: 'Fechar painel' }).click()
    await refFilter('Aprovada').click()
    await appFilter('Aprovada').click()
    await ref.getByRole('button', { name: 'Revisar' }).click()
    await app.getByRole('button', { name: 'Revisar' }).click()
    await capture('revisar-aprovada', ref.getByRole('dialog'), app.getByRole('dialog'))
    await ref.getByRole('button', { name: 'Fechar painel' }).click()
    await app.getByRole('button', { name: 'Fechar painel' }).click()
  }

  await refFilter('Privada').click()
  if (after) await appFilter('Privada').click()
  else await app.getByLabel('Filtrar mensagens').selectOption('PRIVATE')
  if (after) {
    await ref.getByRole('button', { name: 'Revisar' }).click()
    await app.getByRole('button', { name: 'Revisar' }).click()
    await expect(app.getByRole('dialog').getByRole('button', { name: 'Aprovar', exact: true })).toHaveCount(0)
    await capture('revisar-privada', ref.getByRole('dialog'), app.getByRole('dialog'))
    await ref.getByRole('button', { name: 'Fechar painel' }).click()
    await app.getByRole('button', { name: 'Fechar painel' }).click()
    await refFilter('Todos').click()
    await appFilter('Todos').click()
    await ref.locator('#search').fill('sem resultados nesta busca')
    await app.getByRole('searchbox').fill('sem resultados nesta busca')
    await expect(app.getByRole('button', { name: 'Revisar' })).toHaveCount(0)
    await expect(app.getByText('Nenhum registro neste filtro.')).toBeVisible()
    await capture('busca-vazia', refContent, appContent)
  }

  await ref.getByRole('tab', { name: 'Apresentação do mural' }).click()
  if (after) await app.getByRole('link', { name: 'Apresentação do mural' }).click()
  const event = app.getByLabel('Evento do mural')
  await event.selectOption(MAIN_EVENT)
  const layout = app.getByLabel(after ? 'Estilo de apresentação' : 'Layout do mural')
  await expect(layout).toHaveValue('CARDS')
  await capture('apresentacao', refContent, appContent)
  const layouts = after ? [['Cards', 'CARDS'], ['Balões', 'COMIC_BUBBLES'], ['Quotes', 'QUOTES']] : [['Cards', 'CARDS']]
  for (const [label, key] of layouts) {
    if (key !== 'CARDS') {
      await ref.getByLabel('Estilo de apresentação').selectOption(label)
      await ref.getByRole('button', { name: 'Salvar rascunho', exact: true }).click()
      await layout.selectOption(key)
      await app.getByRole('button', { name: 'Salvar rascunho', exact: true }).click()
      await expect(app.getByText('Rascunho: ' + label, { exact: true })).toBeVisible()
    }
    await ref.locator('#headerActions').getByRole('button', { name: 'Pré-visualizar' }).click()
    await (after ? app.getByRole('button', { name: 'Pré-visualizar', exact: true }).first()
      : app.getByRole('button', { name: 'Pré-visualizar rascunho' })).click()
    await expect(app.getByRole('list', { name: 'Recados publicados' })).toHaveAttribute('data-layout', key)
    await capture('previa-' + key.toLowerCase(), ref.getByRole('dialog'), after ? app.getByRole('dialog') : app.locator('#mural-admin-preview'))
    await ref.getByRole('button', { name: 'Fechar painel' }).click()
    if (after) await app.getByRole('button', { name: 'Fechar painel' }).click()
  }
  if (after) {
    await ref.getByRole('button', { name: 'Publicar layout', exact: true }).click()
    await app.getByRole('button', { name: 'Publicar layout', exact: true }).click()
    await capture('confirmar-layout', ref.getByRole('alertdialog'), app.getByRole('dialog', { name: 'Publicar layout do mural?' }))
    await app.getByRole('button', { name: 'Cancelar' }).click()

    const approved = result.items.find(item => item.status === 'APPROVED')
    if (!approved) throw new Error('Fixture aprovada ausente.')
    const receipt = randomBytes(32).toString('hex')
    const runtime = createFixtureRuntime(state)
    try {
      const db = await runtime.getD1Database('DB')
      await db.prepare('UPDATE gift_contributions SET receipt_hash=? WHERE id=(SELECT gift_contribution_id FROM gift_messages WHERE id=?)')
        .bind(createHash('sha256').update(receipt).digest('hex'), approved.id).run()
    } finally { await runtime.dispose() }
    const withdrawal = await fetch(workers.site + REVOKE_API, { method: 'POST',
      headers: { Origin: workers.site, 'Content-Type': 'application/json' }, body: JSON.stringify({ receipt, challenge: null }) })
    if (!withdrawal.ok) throw new Error('Falha ao acionar a revogação pela API local.')
    await app.getByRole('link', { name: 'Moderação', exact: true }).click()
    await app.getByRole('searchbox').fill(approved.body)
    await app.getByRole('button', { name: 'Revisar' }).click()
    const revoked = app.getByRole('dialog', { name: /^Mensagem ·/ })
    await expect(revoked.getByText('Autorização retirada pelo remetente.', { exact: true })).toBeVisible()
    for (const [width, height] of [[320, 780], [390, 844], [768, 1024], [1440, 900]]) {
      await app.setViewportSize({ width, height })
      await revoked.screenshot({ path: join(output, 'consentimento-revogado-' + width + 'x' + height + '-react.png') })
    }
  }
  console.log('Capturas geradas em ' + output)
} finally {
  await browser?.close()
  await workers?.stop()
  await closeServer(server)
}
