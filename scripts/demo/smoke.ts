import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import jsQR from 'jsqr'
import type { AdminInvitation, Page as PageResult } from '../../shared/admin.ts'
import { PIX_CONFIRMATION, type PixAdmin } from '../../shared/gifts.ts'
import type { ContentState } from '../../shared/siteContent.ts'
import type { AdminMessage } from '../../shared/messages.ts'
import { createFixtureRuntime } from '../rsvp-fixtures.ts'
import { MAIN_EVENT, DEMO_WARNING, adminDemoGroups } from './constants.ts'
import { resetDemo, samplePix, shortcuts } from './fixtures.ts'
import { abstractImage } from './image.ts'
import { checkBrowser, demoContext, diagnostics, launchDemoBrowser, prepareDemo, runDemoWorkers, type DemoWorkers } from './runtime.ts'

async function api<T>(page: Page, path: string, method = 'GET', payload?: object, wanted = 200) {
  const result = await page.evaluate(async ({ path, method, payload }) => {
    const response = await fetch(path, { method, ...(payload && { body: JSON.stringify(payload), headers: { 'Content-Type': 'application/json' } }) })
    return { status: response.status, value: response.status === 204 ? null : await response.json() }
  }, { path, method, payload })
  assert.equal(result.status, wanted)
  return result.value as T
}

export async function smoke(root: string, headed: boolean) {
  checkBrowser()
  const state = join(root, 'state')
  const builds = join(root, 'build')
  mkdirSync(state)
  let workers: DemoWorkers | undefined
  let browser: Awaited<ReturnType<typeof launchDemoBrowser>> | undefined
  let checkpoint = ''
  let passed = 0
  async function step(label: string, check: () => Promise<void>) {
    checkpoint = label
    await check()
    console.log(`OK · ${label}`)
    passed++
  }
  async function adminPage(operator: 0 | 1, examine?: (page: Page) => void) {
    const page = await (await demoContext(browser!, workers!, undefined, operator)).newPage()
    examine?.(page)
    await page.goto(workers!.admin.origin)
    await expect(page.getByText('Sessão administrativa autenticada')).toBeVisible()
    return page
  }
  const basePix = `/api/admin/gifts/pix/${MAIN_EVENT}`
  const home = `/api/admin/content/${MAIN_EVENT}/home`
  const intro = 'Texto fictício persistido pelo smoke da demonstração.'
  const message = 'Votos sintéticos editados após testar a IA.'
  const companion = 'Pessoa fictícia acompanhante do smoke'
  let receipt = ''
  let media = ''
  let proposal = ''
  let editedInvitation = ''
  const adminReads: string[] = []
  const editedGroup = 'Grupo fictício para expiração Nova York revisado'
  try {
    await step('migrations, fixtures, dois Workers, Access sintético e ambos os buckets', async () => {
      assert.equal(await prepareDemo(state), true)
      workers = await runDemoWorkers(state, builds)
      assert(Object.values(await diagnostics(workers)).every(Boolean))
      browser = await launchDemoBrowser(!headed)
    })
    const page = await (await demoContext(browser!, workers!)).newPage()
    const first = await adminPage(0, page => page.on('request', request => {
      const url = new URL(request.url())
      if (request.method() === 'GET' && (url.pathname === '/api/admin/audit' || /\/invitations\/[^/]+\/guests$/.test(url.pathname)))
        adminReads.push(url.pathname + url.search)
    }))
    const second = await adminPage(1)
    const origin = workers!.site
    const links = shortcuts(state, origin)
    await step('grupos e auditoria sob demanda, modal e expiração em fuso explícito', async () => {
      const name = adminDemoGroups[1].name
      await first.getByLabel('Buscar grupo').fill(name)
      await first.getByRole('button', { name: 'Buscar', exact: true }).click()
      const toggle = first.getByRole('button', { name: `Abrir grupo ${name}` })
      await expect(toggle).toBeVisible()
      assert.equal(adminReads.length, 0)
      const groupId = (await toggle.getAttribute('aria-controls'))!
      const row = first.locator(`#${groupId}`)
      editedInvitation = groupId.slice('group-'.length)
      await toggle.click()
      await expect(row.getByText(/Pessoa fictícia 1/)).toBeVisible()
      await expect(row.getByRole('button', { name: 'Editar Pessoa fictícia 1' })).toBeVisible()
      await expect(row.getByRole('button', { name: 'Excluir Pessoa fictícia 1' })).toBeVisible()
      await expect(row.getByLabel('Nome do novo participante')).toHaveCount(0)
      assert(adminReads.every(path => path.startsWith(`/api/admin/invitations/${editedInvitation}/guests`)))
      const edit = row.getByRole('button', { name: 'Editar grupo' })
      const dialog = first.getByRole('dialog', { name: 'Editar grupo' })
      await edit.click()
      await expect(dialog.getByLabel('Fuso da expiração')).toHaveValue('America/New_York')
      await expect(dialog.getByLabel('Nome do novo participante')).toBeVisible()
      await dialog.getByLabel('Nome do grupo').fill('Rascunho fictício cancelado')
      await dialog.getByRole('button', { name: 'Cancelar' }).click()
      await expect(edit).toBeFocused()
      await edit.click()
      await expect(dialog.getByLabel('Nome do grupo')).toHaveValue(name)
      await dialog.getByLabel('Nome do grupo').fill(editedGroup)
      await dialog.getByLabel('Limite de presenças').fill('4')
      await dialog.getByLabel('Fuso da expiração').selectOption('America/Sao_Paulo')
      await dialog.getByLabel('Data de expiração').fill('2032-02-29')
      await dialog.getByLabel('Horário de expiração').fill('23:59')
      await dialog.getByRole('button', { name: 'Salvar convite' }).click()
      await expect(first.getByRole('button', { name: `Recolher grupo ${editedGroup}` })).toBeVisible()
      const current = await api<AdminInvitation>(first, '/api/admin/invitations/' + editedInvitation)
      assert.equal(new Date(current.expiresAt).toISOString(), '2032-03-01T02:59:00.000Z')
      assert(!adminReads.some(path => path.startsWith('/api/admin/audit')))
      const audit = first.getByRole('region', { name: 'Auditoria' })
      await audit.getByRole('button', { name: 'Abrir auditoria' }).click()
      await audit.getByLabel('Apenas o grupo aberto').check()
      await audit.getByRole('button', { name: 'Próxima' }).click()
      await expect(audit.getByText('Página 2')).toBeVisible()
      assert(adminReads.some(path => path.startsWith('/api/admin/audit') && path.includes('before=')))
      await audit.getByRole('button', { name: 'Fechar auditoria' }).click()
      await expect(audit.getByLabel('Origem do registro')).toHaveCount(0)
      await audit.getByRole('button', { name: 'Abrir auditoria' }).click()
      await expect(audit.getByLabel('Origem do registro')).toBeVisible()
    })
    await step('restrições anônimas, entrada digitável, duas abas e logout', async () => {
      for (const route of ['/evento', '/hospedagem', '/presentes']) {
        await page.goto(origin + route)
        await expect(page.getByRole('heading', { name: 'Acesso restrito' })).toBeVisible()
      }
      await page.getByRole('link', { name: 'Ir para meu convite' }).click()
      await page.getByLabel('Código do convite').fill(` ${links[0].shortCode.replace('-', '').toLowerCase()} `)
      await page.getByRole('button', { name: 'Acessar convite' }).click()
      await expect(page.getByRole('heading', { name: links[0].name })).toBeVisible()
      assert.equal(new URL(page.url()).hash, '')
      const otherTab = await page.context().newPage()
      await otherTab.goto(links[1].url)
      await expect(otherTab.getByRole('heading', { name: links[1].name })).toBeVisible()
      await otherTab.goto(origin + '/hospedagem')
      await expect(otherTab.getByText('Hospedagem fictícia', { exact: true })).toBeVisible()
      await otherTab.goto(origin + '/convite')
      await expect(otherTab.getByRole('heading', { name: links[1].name })).toBeVisible()
      await otherTab.goto(links[0].url)
      await expect(otherTab.getByRole('heading', { name: links[0].name })).toBeVisible()
      await otherTab.getByRole('button', { name: 'Sair do convite' }).click()
      await expect(otherTab.getByLabel('Código do convite')).toBeVisible()
      await otherTab.goto(origin + '/hospedagem')
      await expect(otherTab.getByRole('heading', { name: 'Acesso restrito' })).toBeVisible()
      await otherTab.goto(links[5].url)
      await expect(otherTab.getByRole('heading', { name: links[5].name })).toBeVisible()
      await otherTab.goto(origin + '/evento')
      await expect(otherTab.getByRole('heading', { name: 'Acesso restrito' })).toBeVisible()
      await otherTab.close()
    })
    await step('evento autorizado, mapa local e responsividade de 320 a 1280 px', async () => {
      await page.goto(origin + '/evento')
      await expect(page.getByText('Evento totalmente fictício para testes.')).toBeVisible()
      const map = page.getByRole('link', { name: /Abrir endereço no mapa/ })
      const href = await map.getAttribute('href')
      assert.equal(href, '/api/demo/mapa')
      const popup = await page.context().newPage()
      await popup.goto(origin + href)
      await expect(popup.getByRole('heading', { name: 'Mapa simulado' })).toBeVisible()
      await popup.close()
      for (const width of [320, 375, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: width === 768 ? 390 : 800 })
        assert((await page.evaluate(() => document.documentElement.scrollWidth)) <= width)
      }
    })
    await step('convites recusados, RSVP somente leitura e acompanhante confirmado de imediato', async () => {
      for (const code of ['revogado', 'expirado', 'evento-encerrado', 'rsvp-rotacionado']) {
        await page.goto(origin)
        await page.goto(links.find(entry => entry.code === code)!.url)
        await expect(page.getByRole('alert')).toContainText('Convite indisponível')
      }
      const previousCode = links.find(entry => entry.code === 'rsvp-rotacionado')!.shortCode
      await page.getByLabel('Código do convite').fill(previousCode)
      const denied = page.waitForResponse(response => new URL(response.url()).pathname === '/api/invitations/code/session')
      await page.getByRole('button', { name: 'Acessar convite' }).click()
      assert.equal((await denied).status(), 404)
      await expect(page.getByRole('alert')).toContainText('Convite indisponível')
      await page.goto(origin)
      await page.goto(links[2].url)
      await expect(page.getByRole('heading', { name: links[2].name })).toBeVisible()
      await expect(page.getByRole('radio')).toHaveCount(0)
      await expect(page.getByLabel('Nome completo do acompanhante 2')).toBeDisabled()
      await expect(page.getByText('Acompanhante Fictício Confirmado', { exact: true })).toBeVisible()
      await page.goto(origin)
      await page.goto(links[0].url)
      await expect(page.getByRole('heading', { name: links[0].name })).toBeVisible()
      await page.getByLabel('Nome completo do acompanhante 1').fill(companion)
      await page.getByRole('button', { name: 'Confirmar acompanhante 1' }).click()
      await expect(page.getByRole('listitem').filter({ hasText: companion })).toContainText('Confirmado')
    })
    await step('triestado, vagas progressivas, capacidade, compactação e legados', async () => {
      const open = async (code: string) => {
        const entry = links.find(item => item.code === code)!
        await page.goto(origin)
        await page.goto(entry.url)
        await expect(page.getByRole('heading', { name: entry.name })).toBeVisible()
      }
      await open('rsvp-zero')
      await expect(page.getByText('Este convite não possui vagas adicionais.')).toBeVisible()
      await expect(page.getByRole('textbox')).toHaveCount(0)
      await open('rsvp-limite')
      await expect(page.getByText(/limite total de presenças confirmadas/)).toBeVisible()
      await expect(page.getByRole('button', { name: 'Confirmar acompanhante 1' })).toBeDisabled()
      await open('rsvp-legados')
      await expect(page.getByText('Registro anterior — pendente')).toBeVisible()
      await expect(page.getByText('Registro anterior — recusado')).toBeVisible()
      await expect(page.getByRole('textbox')).toHaveCount(0)
      await open('rsvp-duas')
      const person = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Pessoa fictícia 1' }) })
      const pending = person.getByRole('radio', { name: 'Pendente' })
      await expect(pending).toBeChecked()
      await pending.focus()
      await page.keyboard.press('ArrowRight')
      await expect(person.getByRole('radio', { name: 'Confirmado' })).toBeChecked()
      await person.getByRole('radiogroup').getByText('Pendente', { exact: true }).click()
      await expect(pending).toBeChecked()
      const firstInput = page.getByLabel('Nome completo do acompanhante 1')
      const secondInput = page.getByLabel('Nome completo do acompanhante 2')
      await expect(firstInput).toBeEnabled()
      await expect(secondInput).toBeDisabled()
      await firstInput.fill('Primeiro Nome Fictício')
      await page.getByRole('button', { name: 'Confirmar acompanhante 1' }).click()
      await expect(secondInput).toBeFocused()
      await secondInput.fill('Segundo Nome Fictício')
      await page.getByRole('button', { name: 'Confirmar acompanhante 2' }).click()
      const surviving = page.getByRole('listitem').filter({ hasText: 'Segundo Nome Fictício' })
      await expect(surviving).toContainText('Vaga 2')
      const firstSlot = page.getByRole('listitem').filter({ hasText: 'Primeiro Nome Fictício' })
      await firstSlot.getByRole('button', { name: 'Remover Primeiro Nome Fictício' }).click()
      await firstSlot.getByRole('button', { name: 'Confirmar remoção' }).click()
      await expect(surviving).toContainText('Vaga 1')
      await expect(secondInput).toBeEnabled()
      await page.reload()
      await expect(surviving).toContainText('Confirmado')
      await open('grupo-a')
    })
    await step('galeria INVITED e imagem R2 autorizada', async () => {
      await page.goto(origin + '/galeria')
      await page.getByRole('button', { name: /Abrir álbum Álbum fictício para convidados/ }).click()
      await expect(page.getByRole('img', { name: 'Círculo colorido sobre fundo abstrato' }).first()).toBeVisible()
    })
    await step('QR não pagável, IA fake e declaração com votos', async () => {
      await page.goto(origin + '/presentes')
      await page.getByRole('button', { name: /Ver presente Café da manhã fictício/ }).click()
      await expect(page.getByText(DEMO_WARNING, { exact: true })).toBeVisible()
      const payload = await page.getByLabel('Pix Copia e Cola', { exact: true }).inputValue()
      assert(payload.startsWith(DEMO_WARNING) && !payload.startsWith('000201'))
      const pixels = await page.getByRole('img', { name: 'QR Code Pix' }).evaluate((element: HTMLCanvasElement) => ({
        width: element.width, height: element.height,
        data: Array.from(element.getContext('2d')!.getImageData(0, 0, element.width, element.height).data),
      }))
      assert.equal(jsQR(Uint8ClampedArray.from(pixels.data), pixels.width, pixels.height)?.data, payload)
      await page.getByRole('button', { name: 'Carregar participantes do meu grupo' }).click()
      await page.getByLabel('Remetente do grupo').selectOption({ label: 'Pessoa fictícia 1' })
      await page.getByText('Sugestões para a mensagem', { exact: true }).click()
      await page.getByRole('button', { name: 'Pedir sugestão por IA' }).click()
      await page.getByRole('button', { name: 'Usar sugestão no campo' }).click()
      await page.getByLabel('Mensagem de votos (opcional)').fill(message)
      await page.getByRole('checkbox', { name: /Autorizo a publicação/ }).check()
      await page.getByRole('button', { name: 'Registrar declaração', exact: true }).click()
      await expect(page.getByText('Declaração e mensagem registradas.')).toBeVisible()
      receipt = await page.getByLabel('comprovante privado', { exact: true }).inputValue()
      assert.equal(receipt.length, 64)
    })
    await step('moderação, publicação e retirada de consentimento', async () => {
      const list = await api<{ items: AdminMessage[] }>(first, '/api/admin/gifts/messages?queue=1')
      const item = list.items.find(row => row.body === message)!
      assert(item)
      await api(first, '/api/admin/gifts/messages/' + item.id + '/moderation', 'POST', { action: 'APPROVE', version: item.version }, 204)
      await page.goto(origin + '/presentes')
      await expect(page.getByText(message)).toBeVisible()
      const anonymous = await (await demoContext(browser!, workers!)).newPage()
      await anonymous.goto(origin + '/privacidade')
      await anonymous.getByText('Retirar autorização de publicação', { exact: true }).click()
      await anonymous.getByLabel('Comprovante privado', { exact: true }).fill(receipt)
      await anonymous.getByRole('button', { name: 'Retirar autorização', exact: true }).click()
      await expect(anonymous.getByText(/Pedido processado/)).toBeVisible()
      await anonymous.close()
      await page.reload()
      await expect(page.getByText(message)).toHaveCount(0)
    })
    await step('CMS publicado, upload por administrador e dupla identidade Pix', async () => {
      const content = await api<ContentState>(first, home)
      await api(first, home, 'PATCH', { revision: content.revision, draft: { headline: '', welcome: '', introduction: intro } }, 204)
      await api(first, home + '/publish', 'POST', { revision: content.revision + 1, approve: true }, 204)
      const list = await api<{ items: { id: string }[] }>(first, '/api/admin/gallery/albums?eventId=' + MAIN_EVENT)
      const album = list.items[0].id
      const { id } = await api<{ id: string }>(first, '/api/admin/gallery/albums/' + album + '/items', 'POST',
        { title: 'Upload fictício do smoke', label: '', caption: '', alt: 'Pixels fictícios de teste', sortOrder: 10 }, 201)
      const uploaded = await first.evaluate(async ({ id, bytes }) => (await fetch('/api/admin/gallery/items/' + id + '/image', {
        method: 'PUT', headers: { 'Content-Type': 'image/png', 'If-Match': '1' }, body: Uint8Array.from(bytes),
      })).status, { id, bytes: Array.from(new Uint8Array(abstractImage(1))) })
      assert.equal(uploaded, 204)
      const photos = await api<{ items: { id: string; mediaId: string }[] }>(first, '/api/admin/gallery/albums/' + album + '/items')
      media = photos.items.find(item => item.id === id)!.mediaId
      const pix = await api<PixAdmin>(first, basePix)
      await api(first, basePix + '/proposal', 'POST', { version: pix.version, key: samplePix,
        receiver: 'PESSOA FICTICIA', city: 'CIDADE TESTE', published: true, confirmation: PIX_CONFIRMATION }, 204)
      proposal = (await api<PixAdmin>(second, basePix)).proposal!.id
      assert.equal((await api<PixAdmin>(second, basePix)).proposal?.own, false)
    })
    await step('reinício preserva D1, R2, atalhos e separação das duas contas', async () => {
      await browser!.close()
      await workers!.stop()
      assert.equal(await prepareDemo(state), false)
      workers = await runDemoWorkers(state, builds)
      browser = await launchDemoBrowser(!headed)
      const publicPage = await (await demoContext(browser, workers)).newPage()
      await publicPage.goto(workers.site)
      await expect(publicPage.getByText(intro)).toBeVisible()
      const group = shortcuts(state, workers.site)[0]
      assert.equal(group.digest, links[0].digest)
      assert.equal(group.shortCode === links[0].shortCode, true)
      await publicPage.goto(group.url)
      await expect(publicPage.getByRole('listitem').filter({ hasText: companion })).toContainText('Confirmado')
      const compacted = shortcuts(state, workers.site).find(entry => entry.code === 'rsvp-duas')!
      await publicPage.goto(compacted.url)
      const survivor = publicPage.getByRole('listitem').filter({ hasText: 'Segundo Nome Fictício' })
      await expect(survivor).toContainText('Vaga 1')
      await expect(survivor).toContainText('Confirmado')
      await expect(publicPage.getByText('Primeiro Nome Fictício', { exact: true })).toHaveCount(0)
      await expect(publicPage.getByLabel('Nome completo do acompanhante 2')).toBeEnabled()
      const a = await adminPage(0)
      const b = await adminPage(1)
      const updated = await api<AdminInvitation>(a, '/api/admin/invitations/' + editedInvitation)
      assert.equal(updated.groupName, editedGroup)
      assert.equal(updated.maxAttendees, 4)
      assert.equal(new Date(updated.expiresAt).toISOString(), '2032-03-01T02:59:00.000Z')
      const audit = await api<PageResult<unknown>>(a, `/api/admin/audit?invitationId=${editedInvitation}&limit=1`)
      assert.equal(audit.hasMore, true)
      const preview = await a.evaluate(async id => (await fetch('/api/admin/gallery/media/' + id)).status, media)
      assert.equal(preview, 200)
      const approval = { key: samplePix, proposalId: proposal, confirmation: PIX_CONFIRMATION }
      await api(a, basePix + '/approval', 'POST', approval, 409)
      await api(b, basePix + '/approval', 'POST', approval, 204)
    })
    await step('reset perde somente o cenário descartável e mantém evento de controle', async () => {
      await browser!.close()
      await workers!.stop()
      browser = undefined
      workers = undefined
      const marker = 'fixture-unrelated-smoke'
      const runtime = createFixtureRuntime(state)
      try {
        const db = await runtime.getD1Database('DB')
        await db.prepare("INSERT INTO events(id,time_zone,rsvp_deadline_at) VALUES (?,'UTC',1)").bind(marker).run()
      } finally { await runtime.dispose() }
      await resetDemo(state)
      const fresh = createFixtureRuntime(state)
      try {
        const db = await fresh.getD1Database('DB')
        assert(await db.prepare('SELECT id FROM events WHERE id = ?').bind(marker).first())
        assert.equal(await db.prepare('SELECT id FROM gallery_media WHERE id = ?').bind(media).first(), null)
        assert.notEqual(shortcuts(state, origin)[0].digest, links[0].digest)
        assert.equal(shortcuts(state, origin)[0].shortCode !== links[0].shortCode, true)
      } finally { await fresh.dispose() }
    })
    console.log(`Smoke concluído em Chromium ${headed ? 'visível' : 'headless'} · ${passed} etapas.`)
  } catch (cause) {
    const firstLine = cause instanceof Error ? cause.message.split('\n').find(line => line.trim()) ?? '' : ''
    const detail = firstLine.replace(/#[\w-]+/g, '#[oculto]').replace(/\b[\da-f]{64}\b/gi, '[oculto]')
    throw new Error(`Smoke interrompido em “${checkpoint || 'abertura do navegador'}”. ${detail}`, { cause })
  } finally {
    await browser?.close().catch(() => undefined)
    await workers?.stop()
  }
}
