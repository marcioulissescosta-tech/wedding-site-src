import { createHash, randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { expect, type Locator } from '@playwright/test'
import type { Page } from '../../shared/admin.ts'
import type { AdminMessage } from '../../shared/messages.ts'
import { REVOKE_API } from '../../shared/messages.ts'
import { createFixtureRuntime } from '../rsvp-fixtures.ts'
import { seedGiftMessage } from '../gifts-fixtures.ts'
import { shortcuts } from './fixtures.ts'
import { bindLocal, closeServer, demoContext, launchDemoBrowser, prepareDemo, runDemoWorkers } from './runtime.ts'
import { MAIN_EVENT } from './constants.ts'

const [file, stage, auditRoot] = process.argv.slice(2)
if (!file || !['antes', 'depois'].includes(stage)) throw new Error('Informe o HTML original e a etapa antes ou depois.')
const after = stage === 'depois'
const html = await readFile(file)
if (createHash('sha256').update(html).digest('hex') !== '846cf46708ecc7ca25bfb2432000fb526fcb0ccbb8708cbe8d49bba9f3c30510') {
  throw new Error('O arquivo não é o protótipo original v0.3.')
}
const output = resolve(auditRoot ?? '.wrangler/handoff-024e-visual', stage)
await mkdir(output, { recursive: true })
const scratch = await mkdtemp(join(output, 'cenario-'))
const state = join(scratch, 'state')
await mkdir(state)
await prepareDemo(state)
if (auditRoot && after) {
  const runtime = createFixtureRuntime(state)
  try {
    const db = await runtime.getD1Database('DB')
    const gift = await db.prepare('SELECT id FROM gifts WHERE event_id=? AND published=1 ORDER BY sort_order LIMIT 1')
      .bind(MAIN_EVENT).first<{ id: string }>()
    if (!gift) throw new Error('Presente fictício ausente.')
    for (const [status, label] of [['REJECTED', 'rejeitado'], ['UNPUBLISHED', 'despublicado']]) {
      const id = await seedGiftMessage(db, gift.id, 'Recado fictício ' + label + '.', true)
      await db.prepare('UPDATE gift_messages SET moderation_status=? WHERE id=?').bind(status, id).run()
    }
  } finally { await runtime.dispose() }
}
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

  const sizes = [[320, 780], [390, 844], [768, 1024], [1440, 900]]
  async function compose(prefix: string, images: Buffer[]) {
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

  async function capture(name: string, left: Locator, right: Locator) {
    for (const [width, height] of sizes) {
      const prefix = join(output, name + '-' + width + 'x' + height)
      await Promise.all([ref.setViewportSize({ width, height }), app.setViewportSize({ width, height })])
      for (const page of [ref, app]) {
        await page.evaluate(() => window.scrollTo(0, 0))
        await page.locator('body').evaluate(() => document.fonts.ready.then(() => undefined))
      }
      if (after) expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      const images = await Promise.all([left.screenshot({ path: prefix + '-prototipo.png', animations: 'disabled' }),
        right.screenshot({ path: prefix + '-react.png', animations: 'disabled' })])
      await compose(prefix, images)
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
    if (auditRoot) {
      for (const filter of ['Rejeitada', 'Despublicada']) {
        await refFilter(filter).click()
        await appFilter(filter).click()
        await ref.getByRole('button', { name: 'Revisar' }).click()
        await app.getByRole('button', { name: 'Revisar' }).click()
        await capture('revisar-' + filter.toLowerCase(), ref.getByRole('dialog'), app.getByRole('dialog'))
        await ref.getByRole('button', { name: 'Fechar painel' }).click()
        await app.getByRole('button', { name: 'Fechar painel' }).click()
      }
    }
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
    if (auditRoot && key !== 'CARDS') {
      for (const [width, height] of sizes) {
        await app.setViewportSize({ width, height })
        await app.getByRole('dialog').screenshot({ path: join(output, `previa-${key.toLowerCase()}-${width}x${height}-react.png`) })
      }
    } else await capture('previa-' + key.toLowerCase(), ref.getByRole('dialog'), after ? app.getByRole('dialog') : app.locator('#mural-admin-preview'))
    await ref.getByRole('button', { name: 'Fechar painel' }).click()
    if (after) await app.getByRole('button', { name: 'Fechar painel' }).click()
  }
  if (after) {
    await ref.getByRole('button', { name: 'Publicar layout', exact: true }).click()
    await app.getByRole('button', { name: 'Publicar layout', exact: true }).click()
    await capture('confirmar-layout', ref.getByRole('alertdialog'), app.getByRole('dialog', { name: 'Publicar layout do mural?' }))
    await app.getByRole('button', { name: 'Cancelar' }).click()

    if (auditRoot) {
      const publish = async () => {
        await app.getByRole('button', { name: 'Publicar layout', exact: true }).click()
        await app.getByRole('dialog').getByRole('button', { name: 'Confirmar', exact: true }).click()
      }
      await publish()
      await expect(app.getByText('Publicado: Quotes', { exact: true })).toBeVisible()
      await layout.selectOption('CARDS')
      await app.getByRole('button', { name: 'Salvar rascunho', exact: true }).click()
      await expect(app.getByText('Rascunho: Cards', { exact: true })).toBeVisible()
      const guest = await (await demoContext(browser, workers)).newPage()
      await guest.goto(shortcuts(state, workers.site)[0].url)
      await expect(guest.getByRole('button', { name: 'Sair do convite' })).toBeVisible()
      await guest.goto(workers.site + '/mural')
      const wall = guest.getByRole('list', { name: 'Recados publicados' })
      await expect(wall).toHaveAttribute('data-layout', 'QUOTES')
      for (const [width, height] of sizes) {
        await app.setViewportSize({ width, height })
        await appContent.screenshot({ path: join(output, `rascunho-cards-${width}x${height}-react.png`) })
      }
      await publish()
      await expect(app.getByText('Publicado: Cards', { exact: true })).toBeVisible()
      await guest.reload()
      await expect(wall).toHaveAttribute('data-editorial-cards', 'true')
      const measures = []
      for (const [width, height] of sizes) {
        const size = `${width}x${height}`
        await app.setViewportSize({ width, height })
        await appContent.screenshot({ path: join(output, `publicado-cards-${size}-react.png`) })
        await app.getByRole('button', { name: 'Pré-visualizar', exact: true }).first().click()
        const preview = app.getByRole('dialog').getByRole('list', { name: 'Recados publicados' })
        await expect(preview).toHaveAttribute('data-editorial-cards', 'true')
        const useful = (await preview.boundingBox())!.width
        await guest.setViewportSize({ width: Math.ceil(useful), height })
        await guest.locator('.mural-page').evaluate((el, pixels) => { el.style.maxWidth = pixels + 'px' }, useful)
        await expect(preview.locator('blockquote')).toHaveText(await wall.locator('blockquote').allTextContents())
        await expect(preview.locator('figcaption')).toHaveText(await wall.locator('figcaption').allTextContents())
        await expect(preview.getByRole('button')).toHaveCount(0)
        const computed = (list: Locator) => list.evaluate(root => {
          const card = root.querySelector('.mural-entry')!
          const quote = card.querySelector('blockquote')!
          const style = getComputedStyle(card)
          return { width: card.getBoundingClientRect().width, background: style.backgroundColor, padding: style.padding,
            border: style.border, quote: getComputedStyle(quote).font, columns: getComputedStyle(root).gridTemplateColumns }
        })
        const adminCard = await computed(preview)
        const publicCard = await computed(wall)
        expect(adminCard, size).toEqual(publicCard)
        measures.push({ size, ...adminCard })
        const prefix = join(output, `cards-mesma-largura-${size}`)
        await compose(prefix, [await preview.screenshot({ path: prefix + '-admin.png' }), await wall.screenshot({ path: prefix + '-publico.png' })])
        await app.getByRole('button', { name: 'Fechar prévia' }).click()
      }
      await guest.close()
      const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
      await writeFile(join(output, 'manifesto.md'), `# HANDOFF-025B.1 — Mural administrativo

- HEAD \`${head}\`, Chromium, captura em ${new Date().toISOString()}. HTML C SHA-256 \`846cf46708ecc7ca25bfb2432000fb526fcb0ccbb8708cbe8d49bba9f3c30510\`.
- \`fixture-demo-main\`, D1/R2 descartáveis, Operador A e sessão de convidado independente. C recebe os mesmos registros fictícios da fila. Rejeitado e despublicado são registros sintéticos adicionais.
- Pares com C mostram fila, ações, confirmações e moldura da prévia. Pares Cards à mesma largura mostram administração à esquerda e mural público à direita. O recorte exclui a moldura. O botão de curtida só existe no público.
- Balões, Quotes e consentimento revogado têm capturas funcionais do React. A maquete não oferece forma normativa completa desses estados.
- O fluxo salvou Cards com Quotes publicado, verificou Quotes como convidado e confirmou a publicação de Cards pela interface. Os pares confrontam os mesmos recados, iniciais e propriedades CSS após a publicação.

\`\`\`json
${JSON.stringify(measures, null, 2)}
\`\`\`
`)
    }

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
