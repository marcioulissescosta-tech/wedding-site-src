import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { expect, type Locator } from '@playwright/test'
import type { Page } from '../../shared/admin.ts'
import { PIX_CONFIRMATION, type AdminCatalog, type PixAdmin } from '../../shared/gifts.ts'
import type { AdminMessage } from '../../shared/messages.ts'
import { bindLocal, closeServer, demoContext, launchDemoBrowser, prepareDemo, runDemoWorkers } from './runtime.ts'
import { testPng } from '../png-fixture.ts'

const [file, stage, auditRoot] = process.argv.slice(2)
if (!file || !['antes', 'depois'].includes(stage)) throw new Error('Informe o HTML original e a etapa antes ou depois.')
const html = await readFile(file)
if (createHash('sha256').update(html).digest('hex') !== '846cf46708ecc7ca25bfb2432000fb526fcb0ccbb8708cbe8d49bba9f3c30510') {
  throw new Error('O arquivo não é o protótipo original v0.3.')
}
const output = resolve(auditRoot ?? '.wrangler/handoff-024d-visual', stage)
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
  const sizes = [[320, 780], [390, 844], [768, 1024], [1440, 900]]
  await Promise.all([ref.goto(origin), app.goto(workers.admin.origin + '/presentes')])
  const seed = await app.evaluate(async () => {
    async function get<T>(path: string): Promise<T> {
      const response = await fetch('/api/admin/gifts' + path)
      if (!response.ok) throw new Error('Falha ao carregar a fixture protegida.')
      return response.json()
    }
    const catalog = (await get<AdminCatalog>('/catalog?limit=50')).items
    const reports = (await get<Page<AdminMessage>>('/messages?limit=50')).items
    const gifts = await Promise.all(catalog.map(async (gift, index) => {
      const pix = await get<PixAdmin>(`/${gift.id}/pix`)
      return { id: index + 1, name: gift.title, desc: gift.description, published: Boolean(gift.published), archived: false,
        value: gift.suggestedCents / 100, donations: gift.messageCount,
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
    for (const [width, height] of sizes) {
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

  async function functional(name: string, target: Locator, focus?: Locator) {
    for (const [width, height] of sizes) {
      await target.page().setViewportSize({ width, height })
      if (focus) await focus.evaluate(node => node.scrollIntoView({ block: 'start' }))
      await target.screenshot({ path: join(output, `funcional-${name}-${width}x${height}-react.png`), animations: 'disabled' })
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
  if (auditRoot) {
    const proposalForm = pix.getByRole('region', { name: 'Nova proposta Pix' })
    await capture('pix-formulario-parcial', ref.locator('.form-section').nth(2), proposalForm)
    const file = { name: 'imagem-ficticia.png', mimeType: 'image/png', buffer: testPng() }
    await ref.locator('#giftImage').setInputFiles(file)
    const image = drawer.getByRole('region', { name: 'Imagem representativa' })
    await image.getByLabel('Selecionar imagem', { exact: false }).setInputFiles(file)
    await expect(image.getByRole('img', { name: 'Prévia da imagem selecionada' })).toBeVisible()
    await capture('imagem-parcial', ref.locator('.form-section').nth(1), image)
    await drawer.getByRole('button', { name: 'Fechar painel' }).click()
    const discard = app.getByRole('dialog', { name: 'Descartar alterações?' })
    await functional('confirmacao-descarte', discard)
    await discard.getByRole('button', { name: 'Confirmar' }).click()
    ref.once('dialog', dialog => void dialog.accept())
  } else {
    await capture('pix', ref.locator('.form-section').nth(2), pix)
    await app.keyboard.press('Escape')
  }
  await ref.getByRole('button', { name: 'Fechar painel' }).click()
  if (stage === 'depois') {
    const searchbox = app.getByRole('searchbox', { name: 'Buscar presente' })
    await ref.locator('#search').fill('')
    await searchbox.fill('')
    await ref.getByRole('button', { name: /^Não publicados/ }).click()
    await app.getByRole('button', { name: 'Não publicados', exact: true }).click()
    await expect(app.getByRole('button', { name: 'Editar Presente fictício em rascunho' })).toBeVisible()
    await capture('catalogo-rascunhos', ref.locator('.content'), app.locator('#painel'))
    if (auditRoot) {
      await ref.locator('#search').fill('Busca sintética sem resultado')
      await searchbox.fill('Busca sintética sem resultado')
      await expect(app.getByText('Nenhum presente no catálogo para este filtro.')).toBeVisible()
      await capture('catalogo-vazio', ref.locator('.content'), app.locator('#painel'))
      await ref.locator('#search').fill('')
      await searchbox.fill('')
    }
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
    if (auditRoot) {
      const edited = app.getByRole('dialog', { name: /^Editar presente/ })
      await expect(pending.getByText('Pix aguardando aprovação')).toBeVisible()
      await expect(pending.getByRole('img')).toHaveCount(0)
      await functional('pix-proposta-segunda-identidade', edited, pending.getByRole('region', { name: 'Proposta pendente' }))
    } else await capture('pix-pendente', ref.locator('.form-section').nth(2), pending)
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
  if (auditRoot) {
    await app.getByRole('button', { name: 'Revisar', exact: true }).click()
    const review = app.getByRole('dialog', { name: /^Mensagem/ })
    await review.getByRole('button', { name: 'Publicar', exact: true }).click()
    const moderation = app.getByRole('dialog', { name: 'Publicar recado?' })
    await functional('confirmacao-moderacao', moderation)
    await moderation.getByRole('button', { name: 'Cancelar' }).click()
    await review.getByRole('button', { name: 'Fechar painel' }).click()
    await app.getByRole('button', { name: 'Contribuições identificadas' }).click()
    const contributions = app.getByRole('dialog', { name: 'Contribuições identificadas' })
    await expect(contributions.getByText(/recebimento do Pix não foi confirmado/)).toBeVisible()
    await expect(contributions.locator('.cards li').first()).toBeVisible()
    await functional('contribuicoes-sem-confirmacao', contributions)
    await contributions.getByRole('button', { name: 'Fechar painel' }).click()
    await app.getByRole('link', { name: 'Catálogo de presentes' }).click()
    const search = app.getByRole('searchbox', { name: 'Buscar presente' })
    const coffee = 'Café da manhã fictício'
    const garden = 'Passeio no jardim fictício'
    const editor = app.getByRole('dialog', { name: /^Editar presente/ })
    const settings = editor.getByRole('region', { name: 'Configuração Pix' })
    const current = settings.getByRole('region', { name: 'Situação atual do Pix' })
    await search.fill(coffee)
    await app.getByRole('button', { name: 'Editar ' + coffee, exact: true }).click()
    await expect(current.getByText('Pix publicado', { exact: true })).toBeVisible()
    await expect.poll(() => current.getByRole('img', { name: 'QR de simulação' })
      .evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
    await functional('pix-publicado', editor, current)
    await settings.getByLabel('Código de simulação').fill('DEMO-AUDITORIA-025B')
    await settings.getByLabel(`Digite ${PIX_CONFIRMATION} para propor`).fill(PIX_CONFIRMATION)
    await settings.getByRole('button', { name: 'Propor configuração Pix' }).click()
    const pending = settings.getByRole('region', { name: 'Proposta pendente' })
    await expect(pending.getByText('Outra identidade autorizada deve aprovar.')).toBeVisible()
    await expect(current.getByText('Pix publicado', { exact: true })).toBeVisible()
    await expect(pending.getByRole('button', { name: 'Aprovar e publicar Pix' })).toHaveCount(0)
    await functional('pix-proposta-autoria', editor, pending)
    const amount = editor.getByRole('textbox', { name: 'Valor fixo (R$)' })
    const before = Number((await amount.inputValue()).replace(',', '.'))
    await amount.fill((before + 1).toFixed(2).replace('.', ','))
    await editor.getByRole('button', { name: 'Salvar presente' }).click()
    await expect(current.getByText('Pix suspenso', { exact: true })).toBeVisible()
    await expect(current.getByRole('img')).toHaveCount(0)
    await functional('pix-suspenso', editor, current)
    await editor.getByRole('button', { name: 'Despublicar presente', exact: true }).click()
    const unpublish = app.getByRole('dialog', { name: 'Despublicar presente?' })
    await functional('confirmacao-despublicacao', unpublish)
    await unpublish.getByRole('button', { name: 'Cancelar' }).click()
    await editor.getByRole('button', { name: 'Fechar painel' }).click()
    await search.fill(garden)
    await app.getByRole('button', { name: 'Editar ' + garden, exact: true }).click()
    await settings.getByRole('button', { name: 'Revogar Pix', exact: true }).click()
    const revoke = app.getByRole('dialog', { name: 'Revogar Pix deste presente?' })
    await functional('confirmacao-revogacao', revoke)
    await revoke.getByRole('button', { name: 'Confirmar' }).click()
    await expect(current.getByText('Pix revogado', { exact: true })).toBeVisible()
    await functional('pix-revogado', editor, current)
    await editor.getByRole('button', { name: 'Fechar painel' }).click()
    await app.route('**/api/admin/gifts/catalog?*', request => request.fulfill({ status: 503, json: {} }))
    await app.goto(workers.admin.origin + '/presentes')
    await expect(app.getByRole('alert').first()).toBeVisible()
    await functional('erro-catalogo', app.locator('#painel'))
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
    await writeFile(join(output, 'manifesto.md'), `# HANDOFF-025B.3 — Presentes e Pix

- HEAD \`${head}\`, Chromium, ${new Date().toISOString()}. Protótipo C \`03-Presentes-e-Mural-v03.html\`, SHA-256 \`846cf46708ecc7ca25bfb2432000fb526fcb0ccbb8708cbe8d49bba9f3c30510\`.
- Viewports 320×780, 390×844, 768×1024 e 1440×900. Fixture isolada com ${seed.gifts.length} presentes e ${seed.reports.length} recados equivalentes. Cadastro de imagem usa PNG sintético. Pix simulado e inequivocamente não pagável.
- Pares para revisão: catálogo, filtro, vazio, rascunhos, criação, edição, Recados, fila e revisão. Imagem e formulário Pix comparam a moldura e os campos representados. Ações reais, prévias privadas e persistência por seção diferem da simulação.
- Prefixo funcional: **BLOCKED — REFERÊNCIA AUSENTE** para aparência. Inclui aprovação por outra identidade, proposta junto de Pix publicado, suspensão, revogação, erro, confirmações e contribuições avulsas. Conflitos e material incorreto também exercitados em testes. Capturas de outras versões ficam superadas.
`)
  }
  console.log(`Capturas geradas em ${output}`)
} finally {
  await browser?.close()
  await workers?.stop()
  await closeServer(server)
}
