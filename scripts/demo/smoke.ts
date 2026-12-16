import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, type Page } from '@playwright/test'
import jsQR from 'jsqr'
import type { AdminInvitation, Page as PageResult } from '../../shared/admin.ts'
import { PIX_CONFIRMATION, type AdminGift, type PixAdmin } from '../../shared/gifts.ts'
import { eventExtraPath, HOME_MEDIA_API, type ContentState, type SiteContent } from '../../shared/siteContent.ts'
import { EVENT_COUNTDOWN_API, type EventTiming } from '../../shared/eventCountdown.ts'
import { INVITATION_API, RSVP_CONTEXT_HEADER, type InvitationView } from '../../shared/rsvp.ts'
import { GUEST_WITHDRAW, type GuestPhotoReview } from '../../shared/guestPhotos.ts'
import { INVITED_GALLERY_API, type AlbumAdmin } from '../../shared/gallery.ts'
import { seedGiftMessage } from '../gifts-fixtures.ts'
import { createFixtureRuntime } from '../rsvp-fixtures.ts'
import { MAIN_EVENT, DEMO_WARNING, adminDemoGroups } from './constants.ts'
import { demoGift, resetDemo, samplePix, shortcuts } from './fixtures.ts'
import { abstractImage } from './image.ts'
import { checkBrowser, demoContext, diagnostics, launchDemoBrowser, prepareDemo, runDemoWorkers, type DemoWorkers } from './runtime.ts'

async function api<T>(page: Page, path: string, method = 'GET', payload?: object, wanted = 200) {
  const result = await page.evaluate(async ({ path, method, payload }) => {
    const response = await fetch(path, { method, ...(payload && { body: JSON.stringify(payload), headers: { 'Content-Type': 'application/json' } }) })
    return { status: response.status, value: response.status === 204 ? null : await response.json() }
  }, { path, method, payload })
  assert.equal(result.status, wanted, `Resposta ${result.status} em ${method} ${path}, esperada ${wanted}.`)
  return result.value as T
}

function invitedRead(page: Page, path: string) {
  return page.evaluate(async ({ path, contextHeader }) => {
    const context = sessionStorage.getItem('rsvp-session-context')
    const response = await fetch(path, { cache: 'no-store', headers: context ? { [contextHeader]: context } : {} })
    return { status: response.status, cache: response.headers.get('cache-control') }
  }, { path, contextHeader: RSVP_CONTEXT_HEADER })
}

async function verifyUpgrade(root: string) {
  const prior = join(root, 'upgrade-0007')
  const migrations = join(prior, 'migrations')
  const state = join(prior, 'state')
  const config = join(prior, 'wrangler.json')
  mkdirSync(migrations, { recursive: true })
  mkdirSync(state)
  for (const file of readdirSync('migrations').filter(file => /^000[1-7]_.*\.sql$/.test(file)))
    copyFileSync(resolve('migrations', file), join(migrations, file))
  writeFileSync(config, JSON.stringify({ name: 'wedding-demo-upgrade', send_metrics: false, d1_databases: [
    { binding: 'DB', database_name: 'wedding-rsvp-local', database_id: 'rsvp-local-only', migrations_dir: 'migrations', remote: false },
  ] }))
  execFileSync(process.execPath, [resolve('node_modules/wrangler/bin/wrangler.js'), 'd1', 'migrations', 'apply',
    'DB', '--config', config, '--local', '--persist-to', state], { stdio: 'pipe' })
  writeFileSync(join(state, 'demo.key'), 'a'.repeat(64), { flag: 'wx' })
  const original = createFixtureRuntime(state)
  const now = Date.now()
  const manual = 'Presente preservado da homologação'
  const savedEditorial = JSON.stringify({ notice: 'Aviso fictício legado', instructions: '', venue: '', address: '', map: false })
  const oldAlbum = crypto.randomUUID()
  try {
    const db = await original.getD1Database('DB')
    assert.equal((await db.prepare('SELECT count(*) AS count FROM d1_migrations').first<{ count: number }>())?.count, 7)
    await db.batch([
      db.prepare("INSERT INTO events(id,time_zone,rsvp_deadline_at) VALUES (?,'UTC',?)").bind(MAIN_EVENT, now + 86_400_000),
      db.prepare(`INSERT INTO gifts(id,event_id,title,description,suggested_cents,published,version,created_at,updated_at)
        VALUES (?,?,?,'Editado manualmente no cenário anterior.',9900,1,2,?,?)`).bind(demoGift('breakfast'), MAIN_EVENT, manual, now, now),
      db.prepare(`INSERT INTO gift_pix(event_id,key_uuid,receiver,city,published,test_only,version,updated_at)
        VALUES (?,?,'LEGADO FICTICIO','TESTE',1,1,3,?)`).bind(MAIN_EVENT, '!'.repeat(36), now),
      db.prepare(`INSERT INTO gift_pix_proposals(event_id,id,base_version,key_hash,receiver,city,published,proposer,created_at)
        VALUES (?,?,3,?,'LEGADO FICTICIO','TESTE',1,?,?)`).bind(MAIN_EVENT, crypto.randomUUID(), '0'.repeat(64), '1'.repeat(64), now),
      db.prepare(`INSERT INTO site_content(event_id,section,draft_json,public_json,approved_by,approved_at,public_revision,created_at,updated_at,version)
        VALUES (?,'event',?,?,?,?,2,?,?,4)`).bind(MAIN_EVENT, savedEditorial, savedEditorial, 'a'.repeat(64), now, now, now),
      db.prepare(`INSERT INTO site_content_audit(id,event_id,section,action,actor_ref,requested_version,occurred_at,result)
        VALUES (7,?,'event','PUBLISH',?,2,?,'SUCCESS')`).bind(MAIN_EVENT, 'a'.repeat(64), now),
      db.prepare('INSERT INTO site_content_selection(id,event_id,version,updated_at) VALUES (1,?,3,?)').bind(MAIN_EVENT, now),
      db.prepare("INSERT INTO gallery_albums(id,event_id,title,description,visibility,published,created_at,updated_at) VALUES (?,?,'Álbum legado fictício','',2,1,?,?)")
        .bind(oldAlbum, MAIN_EVENT, now, now),
    ])
  } finally { await original.dispose() }
  assert.equal(await prepareDemo(state), false)
  assert.equal(await prepareDemo(state), false)
  const upgraded = createFixtureRuntime(state)
  try {
    const db = await upgraded.getD1Database('DB')
    const expectedMigrations = readdirSync('migrations').filter(file => /^\d{4}_.*\.sql$/.test(file)).sort()
    const { results } = await db.prepare('SELECT name FROM d1_migrations ORDER BY name').all<{ name: string }>()
    assert.deepEqual(results.map((row: { name: string }) => row.name), expectedMigrations)
    assert.deepEqual(await db.prepare("SELECT draft_json AS draft,public_json AS published,public_revision AS revision,version FROM site_content WHERE event_id=? AND section='event'").bind(MAIN_EVENT).first(),
      { draft: savedEditorial, published: savedEditorial, revision: 2, version: 4 })
    assert.deepEqual(await db.prepare('SELECT section, action, actor_ref AS actor, requested_version AS revision FROM site_content_audit WHERE id=7').first(),
      { section: 'event', action: 'PUBLISH', actor: 'a'.repeat(64), revision: 2 })
    assert.deepEqual(await db.prepare('SELECT event_id AS event,version FROM site_content_selection WHERE id=1').first(), { event: MAIN_EVENT, version: 3 })
    assert.deepEqual(await db.prepare('SELECT title,visibility,published,system_kind AS kind FROM gallery_albums WHERE id=?').bind(oldAlbum).first(),
      { title: 'Álbum legado fictício', visibility: 2, published: 1, kind: null })
    assert.deepEqual(await db.prepare('SELECT title,version,suggested_cents AS cents FROM gifts WHERE id = ?').bind(demoGift('breakfast')).first(),
      { title: manual, version: 2, cents: 9900 })
    assert.equal(await db.prepare('SELECT id FROM gift_item_pix WHERE gift_id = ?').bind(demoGift('breakfast')).first(), null)
    assert.deepEqual(await db.prepare('SELECT version,published FROM gift_pix WHERE event_id = ?').bind(MAIN_EVENT).first(), { version: 3, published: 1 })
    assert.deepEqual(await db.prepare('SELECT base_version FROM gift_pix_proposals WHERE event_id = ?').bind(MAIN_EVENT).first(), { base_version: 3 })
    assert.deepEqual(await db.prepare('SELECT version,state FROM gift_item_pix WHERE gift_id = ?').bind(demoGift('suspended')).first(),
      { version: 1, state: 'SUSPENDED' })
  } finally { await upgraded.dispose() }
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
    await page.goto(workers!.admin.origin + '/resumo')
    await expect(page.getByText('Sessão administrativa autenticada')).toBeVisible()
    return page
  }
  const giftA = demoGift('breakfast')
  const basePix = `/api/admin/gifts/${giftA}/pix`
  const home = `/api/admin/content/${MAIN_EVENT}/home`
  const intro = 'Texto fictício persistido pelo smoke da demonstração.'
  const message = 'Votos sintéticos editados após testar a IA.'
  const companion = 'Pessoa fictícia acompanhante do smoke'
  let receipt = ''
  let media = ''
  let proposal: NonNullable<PixAdmin['proposal']>
  let gardenCode = ''
  let editedInvitation = ''
  const adminReads: string[] = []
  const editedGroup = adminDemoGroups[1].name + " revisado"
  try {
    await step('upgrade D1 desde 0007 preserva CMS, auditoria, seleção e histórico global', () => verifyUpgrade(root))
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
    await step('foto da Home em prévia privada e publicação explícita sem alterar evento', async () => {
      await first.goto(workers!.admin.origin + '/conteudo')
      await first.getByLabel('Evento do conteúdo').selectOption(MAIN_EVENT)
      await first.getByLabel('Foto principal da Home').setInputFiles({
        name: 'foto-sintetica.png', mimeType: 'image/png', buffer: Buffer.from(abstractImage(3)),
      })
      const alt = 'Ilustração geométrica fictícia da Home'
      await first.getByLabel('Texto alternativo da foto principal').fill(alt)
      const consent = first.getByLabel(/Confirmo que tenho autorização/)
      await expect(consent).not.toBeChecked()
      await consent.check()
      const initial = await api<ContentState>(first, home)
      await first.getByRole('button', { name: 'Salvar rascunho' }).click()
      await expect(first.getByText(`Rascunho disponível · revisão ${initial.revision + 1}`)).toBeVisible()
      await first.getByRole('button', { name: 'Pré-visualizar rascunho' }).click()
      const preview = first.getByRole('region', { name: 'Prévia do rascunho' }).getByRole('img', { name: alt })
      await expect.poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
      await page.goto(origin)
      assert.equal((await api<SiteContent>(page, '/api/content/site')).home?.hero, undefined)
      await expect(page.getByRole('img', { name: alt })).toHaveCount(0)
      await first.getByRole('button', { name: 'Aprovar e publicar' }).click()
      await first.getByRole('dialog').getByRole('button', { name: 'Confirmar' }).click()
      await expect(first.getByText(/Versão aprovada e publicada/)).toBeVisible()
      await page.reload()
      const photo = page.getByRole('img', { name: alt })
      await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
      const descriptor = (await api<SiteContent>(page, '/api/content/site')).home?.hero
      assert(descriptor)
      assert.equal(await photo.getAttribute('src'), HOME_MEDIA_API + '/' + descriptor.id)
      const event = await api<ContentState>(second, `/api/admin/content/${MAIN_EVENT}/event`)
      assert.equal(event.publishedRevision, 1)
    })
    await step('menu administrativo, links diretos e histórico do navegador', async () => {
      const menu = first.getByRole('navigation', { name: 'Administração' })
      await first.goto(workers!.admin.origin + '/resumo')
      await expect(menu.getByRole('link')).toHaveText(['Resumo', 'Conteúdo do site', 'Convidados', 'Presentes', 'Mural', 'Galeria', 'Games', 'Sair'])
      await expect(first.getByRole('heading', { name: 'Resumo RSVP' })).toBeVisible()
      await expect(first.getByRole('region', { name: 'Convites e grupos' })).toHaveCount(0)
      await menu.getByRole('link', { name: 'Conteúdo do site' }).click()
      await expect(first.getByRole('heading', { level: 1, name: 'Conteúdo do site' })).toBeFocused()
      await first.reload()
      await expect(first.getByRole('region', { name: 'Conteúdo do site' })).toBeVisible()
      await first.goBack()
      await expect(first.getByRole('heading', { name: 'Resumo RSVP' })).toBeVisible()
      await first.goForward()
      await expect(first.getByRole('heading', { level: 1, name: 'Conteúdo do site' })).toBeVisible()
      console.log('Painel exercitado em ' + workers!.admin.origin + '/resumo')
    })
    await step('grupos e auditoria sob demanda, modal e expiração em fuso explícito', async () => {
      await first.getByRole('link', { name: 'Convidados', exact: true }).click()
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
      const edit = first.getByRole('button', { name: 'Editar grupo' })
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
      await expect(dialog.getByText('Grupo salvo. Você já pode enviar o convite.')).toBeVisible()
      await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
      await expect(first.getByRole('dialog', { name: editedGroup })).toBeVisible()
      const current = await api<AdminInvitation>(first, '/api/admin/invitations/' + editedInvitation)
      assert.equal(new Date(current.expiresAt).toISOString(), '2032-03-01T02:59:00.000Z')
      assert(!adminReads.some(path => path.startsWith('/api/admin/audit')))
      await first.keyboard.press('Escape')
      const tabs = first.getByRole('navigation', { name: 'Subáreas de Convidados' })
      await tabs.getByRole('link', { name: 'RSVP e participantes' }).click()
      await expect(first.getByRole('heading', { name: 'RSVP individual — participantes' })).toBeVisible()
      const audit = first.getByRole('region', { name: 'Histórico de alterações' })
      await tabs.getByRole('link', { name: 'Auditoria' }).click()
      await audit.getByLabel('Apenas o grupo selecionado').check()
      await audit.getByRole('button', { name: 'Próxima' }).click()
      await expect(audit.getByText('Página 2')).toBeVisible()
      assert(adminReads.some(path => path.startsWith('/api/admin/audit') && path.includes('before=')))
      await first.goBack()
      await expect(audit.getByLabel('Origem do registro')).toHaveCount(0)
      await first.goForward()
      await expect(audit.getByLabel('Origem do registro')).toBeVisible()
    })
    await step('restrições anônimas, entrada digitável, duas abas e logout', async () => {
      for (const route of ['/evento', '/nossa-historia', '/hospedagem', '/presentes', '/galeria', '/rsvp', '/enviar-fotos', '/mural']) {
        await page.goto(origin + route)
        await expect(page.getByRole('heading', { name: 'Acesso por convite' })).toBeVisible()
      }
      await page.getByLabel('Código do convite').fill(` ${links[0].shortCode.replace('-', '').toLowerCase()} `)
      await page.getByRole('button', { name: 'Acessar convite' }).click()
      await expect(page).toHaveURL(origin + '/mural')
      await expect(page.getByRole('heading', { name: 'Mural de carinho', level: 1 })).toBeVisible()
      await expect(page.getByRole('contentinfo').getByRole('timer')).toBeVisible()
      assert.equal(new URL(page.url()).hash, '')
      const otherTab = await page.context().newPage()
      await otherTab.goto(links[1].url)
      await expect(otherTab.getByRole('heading', { name: links[1].name })).toBeVisible()
      await otherTab.goto(origin + '/hospedagem')
      await expect(otherTab).toHaveURL(origin + '/evento#hospedagem')
      await expect(otherTab.getByText('Hospedagem fictícia', { exact: true })).toBeVisible()
      await otherTab.goto(origin + '/convite')
      await expect(otherTab.getByRole('heading', { name: links[1].name })).toBeVisible()
      await otherTab.goto(links[0].url)
      await expect(otherTab.getByRole('heading', { name: links[0].name })).toBeVisible()
      await otherTab.getByRole('button', { name: 'Sair do convite' }).click()
      await expect(otherTab.getByLabel('Código do convite')).toBeVisible()
      await expect(otherTab.getByRole('timer')).toHaveCount(0)
      await otherTab.goto(origin + '/hospedagem')
      await expect(otherTab.getByRole('heading', { name: 'Acesso por convite' })).toBeVisible()
      await otherTab.goto(origin + '/convite')
      await otherTab.goto(links[5].url)
      await expect(otherTab.getByRole('heading', { name: links[5].name })).toBeVisible()
      await otherTab.goto(origin + '/evento')
      await expect(otherTab.getByRole('heading', { name: 'Acesso restrito' })).toBeVisible()
      await otherTab.close()
    })
    await step('papelaria autorizada e jornada Meu Convite → RSVP → Meu Convite', async () => {
      await page.goto(origin)
      await page.getByRole('navigation').getByRole('link', { name: 'Meu Convite', exact: true }).click()
      const card = page.locator('.invitation-card')
      await expect(card.getByRole('heading', { name: links[0].name })).toBeVisible()
      const group = await page.evaluate(async ({ path, contextHeader }) => {
        const context = sessionStorage.getItem('rsvp-session-context') ?? ''
        return (await fetch(path, { headers: { [contextHeader]: context } })).json() as Promise<InvitationView>
      }, { path: INVITATION_API + '/current', contextHeader: RSVP_CONTEXT_HEADER })
      const secondGroup = await (await demoContext(browser!, workers!)).newPage()
      try {
        await secondGroup.goto(links[1].url)
        await expect(secondGroup.getByRole('heading', { name: links[1].name })).toBeVisible()
        await secondGroup.goto(origin + '/rsvp')
        await expect(secondGroup.getByRole('heading', { name: links[1].name })).toBeVisible()
        const guest = group.guests.find(item => item.type === 'REGISTERED')!
        const isolated = await secondGroup.evaluate(async ({ path, contextHeader, guest }) => {
          const context = sessionStorage.getItem('rsvp-session-context') ?? ''
          const headers = { [contextHeader]: context }
          const current = await (await fetch(path + '/current', { headers })).json() as InvitationView
          const change = await fetch(path + '/guests/' + guest.id, {
            method: 'PATCH', headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'respond', status: 'CONFIRMED', version: guest.version }),
          })
          return { visible: current.guests.some(item => item.id === guest.id), status: change.status }
        }, { path: INVITATION_API, contextHeader: RSVP_CONTEXT_HEADER, guest })
        assert.deepEqual(isolated, { visible: false, status: 404 })
      } finally { await secondGroup.context().close() }
      await expect(card.locator('time')).toBeVisible()
      await expect(card).toContainText('Salão cenográfico fictício')
      await expect(card).toContainText('Referência fictícia sem endereço real')
      await expect(page.getByRole('radio')).toHaveCount(0)
      await page.getByRole('link', { name: 'Confirme sua presença' }).click()
      await expect(page).toHaveURL(origin + '/rsvp')
      const participant = group.guests.find(item => item.type === 'REGISTERED' && item.status === 'PENDING')!
      const response = page.getByRole('radiogroup', { name: 'Resposta de ' + participant.name, exact: true })
      await response.getByText('Confirmado', { exact: true }).click()
      await expect(page.getByText('Resposta salva.', { exact: true })).toBeVisible()
      await page.getByRole('link', { name: 'Voltar ao Meu Convite' }).click()
      await expect(card.getByRole('heading', { name: links[0].name })).toBeVisible()
      await page.getByRole('link', { name: /Confirme sua presença|Consultar ou alterar confirmação/ }).click()
      await expect(response.getByRole('radio', { name: 'Confirmado' })).toBeChecked()
      await response.getByText('Pendente', { exact: true }).click()
      await expect(page.getByText('Resposta salva.', { exact: true })).toBeVisible()
      await page.getByRole('link', { name: 'Voltar ao Meu Convite' }).click()
      await expect(card.getByRole('heading', { name: links[0].name })).toBeVisible()
      const deepLink = await (await demoContext(browser!, workers!)).newPage()
      try {
        await deepLink.goto(origin + '/rsvp')
        await expect(deepLink).toHaveURL(origin + '/convite?destino=%2Frsvp')
        await deepLink.getByLabel('Código do convite').fill(links[0].shortCode)
        await deepLink.getByRole('button', { name: 'Acessar convite' }).click()
        await expect(deepLink).toHaveURL(origin + '/rsvp')
        await expect(deepLink.getByRole('heading', { name: links[0].name })).toBeVisible()
      } finally { await deepLink.close() }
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
    await step('contador aprovado no footer, sigilo anônimo e retirada editorial', async () => {
      const timer = page.getByRole('contentinfo').getByRole('timer')
      for (const path of ['/', '/convite', '/privacidade']) {
        await page.goto(origin + path)
        await expect(timer).toContainText('segundos')
      }
      const readCountdown = () => page.evaluate(async ({ path, header }) => {
        const context = sessionStorage.getItem('rsvp-session-context')
        const response = await fetch(path, { headers: { [header]: context ?? '' } })
        return { status: response.status, timing: response.status === 200 ? await response.json() as EventTiming : null }
      }, { path: EVENT_COUNTDOWN_API, header: RSVP_CONTEXT_HEADER })
      const { status, timing } = await readCountdown()
      assert.equal(status, 200)
      assert(timing && Number.isSafeInteger(timing.eventAt))
      const anonymous = await (await demoContext(browser!, workers!)).newPage()
      try {
        for (const path of ['/', '/convite', '/privacidade']) {
          const navigation = await anonymous.goto(origin + path)
          assert(!(await navigation!.text()).includes(String(timing.eventAt)))
          await expect(anonymous.getByRole('timer')).toHaveCount(0)
        }
        await api(anonymous, EVENT_COUNTDOWN_API, 'GET', undefined, 404)
      } finally { await anonymous.close() }

      const event = `/api/admin/content/${MAIN_EVENT}/event`
      const published = await api<ContentState>(first, event)
      await api(first, event + '/unpublish', 'POST', { revision: published.revision }, 204)
      try {
        await page.goto(origin + '/convite')
        const card = page.locator('.invitation-card')
        await expect(card.getByRole('heading', { name: links[0].name })).toBeVisible()
        await expect(card.locator('time')).toHaveCount(0)
        await expect(card).not.toContainText('Salão cenográfico fictício')
        assert.deepEqual(await readCountdown(), { status: 204, timing: null })
        await page.evaluate(() => window.dispatchEvent(new Event('focus')))
        await expect(timer).toHaveCount(0)
      } finally {
        const draft = await api<ContentState>(first, event)
        await api(first, event + '/publish', 'POST', { revision: draft.revision, approve: true }, 204)
      }
      await page.reload()
      await expect(timer).toContainText('segundos')
      const idle = await (await demoContext(browser!, workers!)).newPage()
      try {
        await idle.clock.install()
        await idle.goto(links[0].url)
        const idleTimer = idle.getByRole('contentinfo').getByRole('timer')
        await expect(idleTimer).toBeVisible()
        const idleCard = idle.locator('.invitation-card')
        await expect(idleCard).toBeVisible()
        const context = await idle.evaluate(() => sessionStorage.getItem('rsvp-session-context'))
        assert(context)
        const runtime = createFixtureRuntime(state)
        try {
          const db = await runtime.getD1Database('DB')
          await db.prepare('UPDATE invitation_sessions SET expires_at=1 WHERE context=?').bind(context).run()
        } finally { await runtime.dispose() }
        const denied = idle.waitForResponse(response => new URL(response.url()).pathname === EVENT_COUNTDOWN_API)
        await idle.clock.fastForward(15_000)
        assert.equal((await denied).status(), 404)
        await expect(idleTimer).toHaveCount(0)
        await idle.clock.fastForward(15_000)
        await expect(idleCard).toHaveCount(0)
        await expect(idle.getByLabel('Código do convite')).toBeVisible()
      } finally { await idle.close() }
    })
    await step('Playlist e Dress-code independentes, restritos e carregados sob demanda', async () => {
      const routes = ['/playlist', '/dress-code'].map(part => `/api/admin/content/${MAIN_EVENT}${part}`)
      const current = await Promise.all(routes.map(route => api<ContentState>(first, route)))
      const network: string[] = []
      const track = eventExtraPath('playlist')
      const color = eventExtraPath('dress-code')
      page.on('request', request => {
        const path = new URL(request.url()).pathname
        if (path === track || path === color) network.push(path)
      })
      await page.goto(origin + '/evento')
      const openPlaylist = page.getByRole('button', { name: 'Ver músicas · Playlist da festa' })
      const openDress = page.getByRole('button', { name: 'Ver orientações · Dress-code' })
      const playlist = page.getByRole('dialog', { name: 'Playlist da festa' })
      const dress = page.getByRole('dialog', { name: 'Dress-code' })
      await expect(openPlaylist).toBeVisible()
      await expect(openDress).toBeVisible()
      assert.equal(network.length, 0)
      await api(first, routes[0] + '/preview?revision=' + current[0].revision)
      await api(first, routes[0] + '/publish', 'POST', { revision: current[0].revision, approve: true }, 204)
      await openPlaylist.click()
      await expect(playlist.getByText('Primeira faixa fictícia', { exact: true })).toBeVisible()
      assert(!network.includes(color))
      await playlist.getByRole('button', { name: 'Fechar Playlist da festa', exact: true }).click()
      await openDress.click()
      await expect(dress.getByText('Conteúdo ainda não publicado.')).toBeVisible()
      await api(second, routes[1] + '/publish', 'POST', { revision: current[1].revision, approve: true }, 204)
      await dress.getByRole('button', { name: 'Fechar Dress-code', exact: true }).click()
      await expect(dress).toHaveCount(0)
      await openDress.click()
      await expect(dress.getByText('Azul fictício', { exact: true })).toBeVisible()
      await expect(dress.locator('.dress-swatches > span')).toHaveCount(2)
      await dress.getByRole('button', { name: 'Fechar Dress-code', exact: true }).click()
      await api(first, routes[0] + '/unpublish', 'POST', { revision: current[0].revision + 1 }, 204)
      const rechecked = page.waitForResponse(response => new URL(response.url()).pathname === track)
      await openPlaylist.click()
      assert.equal((await rechecked).status(), 204)
      await expect(playlist.getByText('Conteúdo ainda não publicado.')).toBeVisible()
      await expect(playlist.getByText('Primeira faixa fictícia', { exact: true })).toHaveCount(0)
      await playlist.getByRole('button', { name: 'Fechar Playlist da festa', exact: true }).click()
      await openDress.click()
      await expect(dress.getByText('Azul fictício', { exact: true })).toBeVisible()
      await dress.getByRole('button', { name: 'Fechar Dress-code', exact: true }).click()
      await expect(page.getByRole('timer')).toBeVisible()
      const anonymous = await (await demoContext(browser!, workers!)).newPage()
      try {
        await anonymous.goto(origin)
        await api(anonymous, track, 'GET', undefined, 404)
        await api(anonymous, color, 'GET', undefined, 404)
      } finally { await anonymous.close() }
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
      await expect(page.getByText('Obrigado por confirmar a presença')).toBeVisible()
      await expect(page.locator('.invitation-card time')).toHaveCount(0)
      await page.getByRole('link', { name: 'Consultar confirmação', exact: true }).click()
      await expect(page.getByRole('radio')).toHaveCount(0)
      await expect(page.getByRole('button', { name: /Adicionar acompanhante/ })).toHaveCount(0)
      await expect(page.getByText('Acompanhante Fictício Confirmado', { exact: true })).toBeVisible()
      await page.goto(origin)
      await page.goto(links[0].url)
      await expect(page.getByRole('heading', { name: links[0].name })).toBeVisible()
      await page.getByRole('link', { name: 'Confirme sua presença' }).click()
      await page.getByRole('button', { name: /Adicionar acompanhante/ }).click()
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
        await page.getByRole('link', { name: /Confirme sua presença|Consultar.*confirmação/ }).click()
        await expect(page.getByRole('heading', { name: entry.name })).toBeVisible()
      }
      await open('rsvp-zero')
      await expect(page.getByText('Este convite não possui vagas adicionais.')).toBeVisible()
      await expect(page.getByRole('textbox')).toHaveCount(0)
      await open('rsvp-limite')
      await expect(page.getByText(/limite total de presenças confirmadas/)).toBeVisible()
      await expect(page.getByRole('button', { name: /Adicionar acompanhante/ })).toBeDisabled()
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
      await page.getByRole('button', { name: /Adicionar acompanhante/ }).click()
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
    await step('galeria INVITED, PUBLIC legado e imagem R2 autorizada', async () => {
      const anonymous = await (await demoContext(browser!, workers!)).newPage()
      await anonymous.goto(origin + '/privacidade')
      await expect(anonymous.getByRole('heading', { name: 'Privacidade' })).toBeVisible()
      await api(anonymous, '/api/gallery/albums', 'GET', undefined, 404)
      await api(anonymous, '/api/invitations/gallery/albums', 'GET', undefined, 404)
      const site = await api<Record<string, unknown>>(anonymous, '/api/content/site')
      assert(!Object.hasOwn(site, 'story'))
      await anonymous.close()
      await page.goto(origin + '/galeria')
      await page.getByRole('button', { name: /Abrir álbum Álbum fictício para convidados/ }).click()
      await expect(page.getByRole('img', { name: 'Círculo colorido sobre fundo abstrato' }).first()).toBeVisible()
    })
    await step('envio colaborativo, moderação privada e retirada por comprovante', async () => {
      await page.goto(origin + '/galeria')
      await expect(page.locator('input[type=file]')).toHaveCount(0)
      await page.getByRole('link', { name: 'Enviar minhas fotos' }).click()
      await expect(page).toHaveURL(origin + '/enviar-fotos')
      const uploader = page.getByRole('region', { name: 'Selecione suas fotos' })
      const consent = uploader.getByRole('checkbox')
      await uploader.getByLabel('Fotos', { exact: true }).setInputFiles({
        name: 'imagem-ficticia.png', mimeType: 'image/png', buffer: Buffer.from(abstractImage(1)),
      })
      await expect(consent).not.toBeChecked()
      await consent.check()
      await uploader.getByRole('button', { name: 'Enviar fotos', exact: true }).click()
      const proof = await uploader.getByLabel('Comprovante da foto 1').inputValue()
      assert.match(proof, /^[a-f0-9]{64}$/)
      await uploader.getByRole('link', { name: 'Voltar à galeria' }).click()
      await expect(page.getByRole('button', { name: 'Abrir álbum Fotos Enviadas' })).toHaveCount(0)
      await first.goto(workers!.admin.origin + '/galeria')
      await first.getByLabel('Evento da galeria').selectOption(MAIN_EVENT)
      const queue = first.getByRole('region', { name: 'Envios aguardando e já revisados' })
      const submissions = '/api/admin/gallery/submissions'
      const { items } = await api<{ items: GuestPhotoReview[] }>(first, submissions + '?eventId=' + MAIN_EVENT)
      assert.equal(items.length, 1)
      const pending = items[0]
      assert.equal(pending.published, false)
      assert(pending.mediaId)
      const media = INVITED_GALLERY_API + '/media/' + pending.mediaId
      assert.equal((await invitedRead(page, media)).status, 404)
      await queue.getByRole('button', { name: 'Pendente', exact: true }).click()
      await queue.getByRole('button', { name: 'Revisar', exact: true }).click()
      const review = first.getByRole('dialog', { name: /^Revisar / })
      const preview = review.getByRole('img', { name: 'Foto enviada por convidado' })
      await expect.poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
      await review.getByLabel('Título da foto enviada').fill('Figura colaborativa fictícia')
      await review.getByLabel('Texto alternativo da imagem').fill('Formas geométricas de teste')
      await review.getByRole('button', { name: 'Aprovar e publicar' }).click()
      await first.getByRole('dialog', { name: 'Aprovar e publicar esta foto?' }).getByRole('button', { name: 'Confirmar' }).click()
      await expect(queue.getByText('Nenhum registro encontrado.')).toBeVisible()
      const albums = await api<{ items: AlbumAdmin[] }>(second, '/api/admin/gallery/albums?eventId=' + MAIN_EVENT)
      const album = albums.items.find(row => row.system === 'guest_uploads')!
      await api(second, `/api/admin/gallery/albums/${album.id}/visibility`, 'POST', { version: album.version, visibility: 'INVITED' }, 204)
      await api(second, `/api/admin/gallery/albums/${album.id}/publication`, 'POST', { version: album.version + 1, published: true }, 204)
      await page.reload()
      await page.getByRole('button', { name: 'Abrir álbum Fotos Enviadas' }).click()
      await expect(page.getByRole('img', { name: 'Formas geométricas de teste' })).toBeVisible()
      const delivery = await invitedRead(page, media)
      assert.equal(delivery.status, 200)
      assert.match(delivery.cache ?? '', /no-store/)
      const otherEvent = await (await demoContext(browser!, workers!)).newPage()
      try {
        await otherEvent.goto(links[2].url)
        await expect(otherEvent.getByRole('heading', { name: links[2].name })).toBeVisible()
        assert.equal((await invitedRead(otherEvent, media)).status, 404)
      } finally { await otherEvent.context().close() }
      const anonymous = await (await demoContext(browser!, workers!)).newPage()
      try {
        await anonymous.goto(origin + '/privacidade')
        await anonymous.getByLabel('Comprovante privado da foto').fill(proof)
        await anonymous.getByRole('button', { name: 'Solicitar retirada da foto' }).click()
        await expect(anonymous.getByText(/Pedido processado.*foto/)).toBeVisible()
        await api(anonymous, GUEST_WITHDRAW, 'POST', { receipt: proof, challenge: null })
      } finally { await anonymous.close() }
      assert.equal((await invitedRead(page, media)).status, 404)
      await page.reload()
      await expect(page.getByRole('img', { name: 'Formas geométricas de teste' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Abrir álbum Fotos Enviadas' })).toHaveCount(0)
      await queue.getByRole('button', { name: 'Autorização retirada', exact: true }).click()
      await queue.getByRole('button', { name: 'Revisar', exact: true }).click()
      await expect(review.getByText('Autorização retirada', { exact: true })).toBeVisible()
      await expect(review.getByRole('img')).toHaveCount(0)
      await expect(review.getByRole('button', { name: 'Aprovar e publicar' })).toHaveCount(0)
      await review.getByRole('button', { name: 'Fechar painel' }).click()
      await api(second, '/api/admin/gallery/media/cleanup', 'POST', {})
      await api(second, '/api/admin/gallery/media/' + pending.mediaId, 'GET', undefined, 404)
    })
    await step('dois QR por presente, ausência de fallback, IA fake e declaração', async () => {
      const anonymous = await (await demoContext(browser!, workers!)).newPage()
      await anonymous.goto(origin)
      await api(anonymous, `/api/gifts/${giftA}`, 'GET', undefined, 404)
      await anonymous.close()
      async function checkQr(title: string, cents: number) {
        await page.goto(origin + '/presentes')
        await page.getByRole('button', { name: `Ver presente ${title}` }).click()
        await expect(page.getByText(DEMO_WARNING, { exact: true })).toBeVisible()
        const payload = await page.getByLabel('Texto da simulação', { exact: true }).inputValue()
        assert(payload.startsWith('SIMULACAO - NAO REALIZAR PAGAMENTO') && payload.includes(`BRL ${cents} centavos`))
        const pixels = await page.getByRole('img', { name: 'QR de simulação' }).evaluate((element: HTMLCanvasElement) => ({
          width: element.width, height: element.height,
          data: Array.from(element.getContext('2d')!.getImageData(0, 0, element.width, element.height).data),
        }))
        assert.equal(jsQR(Uint8ClampedArray.from(pixels.data), pixels.width, pixels.height)?.data, payload)
        return payload
      }
      await page.goto(origin + '/presentes')
      await page.getByRole('button', { name: 'Ver presente Presente fictício sem Pix individual' }).click()
      await expect(page.getByRole('heading', { name: 'Pix indisponível para este presente' })).toBeVisible()
      gardenCode = await checkQr('Passeio no jardim fictício', 11500)
      assert.notEqual(await checkQr('Café da manhã fictício', 9000), gardenCode)
      const note = page.getByRole('region', { name: 'Recado para os Noivos', exact: true })
      await note.getByRole('button', { name: 'Carregar participantes do meu grupo' }).click()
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
    await step('moderação, layout, curtidas e retirada de consentimento no Mural', async () => {
      await first.getByRole('link', { name: 'Mural', exact: true }).click()
      await expect(first.getByRole('heading', { level: 1, name: 'Mural' })).toBeVisible()
      await first.getByRole('searchbox', { name: 'Buscar mensagem ou remetente' }).fill(message)
      await first.getByRole('button', { name: 'Fila de moderação', exact: true }).click()
      await first.getByRole('button', { name: 'Revisar', exact: true }).click()
      const review = first.getByRole('dialog', { name: /^Mensagem ·/ })
      await expect(review.getByText(message, { exact: true })).toBeVisible()
      await review.getByRole('button', { name: 'Aprovar', exact: true }).click()
      await first.getByRole('dialog', { name: 'Aprovar publicação no mural?' }).getByRole('button', { name: 'Confirmar' }).click()
      await expect(first.getByRole('button', { name: 'Revisar', exact: true })).toHaveCount(0)
      await first.getByRole('link', { name: 'Apresentação do mural' }).click()
      const settings = first.getByRole('region', { name: 'Apresentação do mural' })
      await settings.getByLabel('Evento do mural').selectOption(MAIN_EVENT)
      await settings.getByLabel('Estilo de apresentação').selectOption('QUOTES')
      await settings.getByRole('button', { name: 'Salvar rascunho' }).click()
      await expect(settings.getByText('Rascunho: Quotes', { exact: true })).toBeVisible()
      await settings.getByRole('button', { name: 'Pré-visualizar', exact: true }).click()
      const preview = first.getByRole('dialog', { name: 'Prévia visual · Mural público' })
      await expect(preview.getByRole('list', { name: 'Recados publicados' })).toHaveAttribute('data-layout', 'QUOTES')
      await expect(preview.getByText(message, { exact: true })).toBeVisible()
      await preview.getByRole('button', { name: 'Fechar prévia' }).click()
      await settings.getByRole('button', { name: 'Publicar layout', exact: true }).click()
      await first.getByRole('dialog', { name: 'Publicar layout do mural?' }).getByRole('button', { name: 'Confirmar' }).click()
      await expect(settings.getByText('Publicado: Quotes', { exact: true })).toBeVisible()
      await page.goto(origin + '/mural')
      await expect(page.locator('[data-layout=QUOTES]')).toBeVisible()
      const recado = page.getByRole('listitem').filter({ hasText: message })
      await expect(recado).toBeVisible()
      await recado.getByRole('button', { name: 'Curtir recado' }).click()
      await expect(recado.getByRole('button', { name: 'Desfazer curtida' })).toHaveAttribute('aria-pressed', 'true')
      const sameGroup = await page.context().newPage()
      await sameGroup.goto(links[0].url)
      await expect(sameGroup.getByRole('heading', { name: links[0].name })).toBeVisible()
      await sameGroup.goto(origin + '/mural')
      const shared = sameGroup.getByRole('listitem').filter({ hasText: message })
      await shared.getByRole('button', { name: 'Desfazer curtida' }).click()
      await expect(shared.getByRole('button', { name: 'Curtir recado' })).toHaveAttribute('aria-pressed', 'false')
      await page.reload()
      await expect(recado.getByRole('button', { name: 'Curtir recado' })).toBeVisible()
      await sameGroup.close()
      const anonymous = await (await demoContext(browser!, workers!)).newPage()
      await anonymous.goto(origin + '/privacidade')
      await anonymous.getByLabel('Comprovante privado', { exact: true }).fill(receipt)
      await anonymous.getByRole('button', { name: 'Retirar autorização', exact: true }).click()
      await expect(anonymous.getByText(/Pedido processado/)).toBeVisible()
      await anonymous.close()
      await page.reload()
      await expect(page.getByText(message)).toHaveCount(0)
      await first.getByRole('link', { name: 'Moderação', exact: true }).click()
      await first.getByRole('searchbox', { name: 'Buscar mensagem ou remetente' }).fill(message)
      await first.getByRole('button', { name: 'Revisar', exact: true }).click()
      await expect(review.getByText('Autorização retirada pelo remetente.', { exact: true })).toBeVisible()
      await expect(review.getByRole('button', { name: /Aprovar|Rejeitar|Despublicar/ })).toHaveCount(0)
      await review.getByRole('button', { name: 'Voltar à fila' }).click()
    })
    await step('CMS publicado, upload por administrador e dupla identidade Pix', async () => {
      await first.getByRole('link', { name: 'Conteúdo do site', exact: true }).click()
      const content = await api<ContentState>(first, home)
      await api(first, home, 'PATCH', { revision: content.revision, draft: { headline: '', welcome: '', introduction: intro } }, 204)
      await api(first, home + '/publish', 'POST', { revision: content.revision + 1, approve: true }, 204)
      await first.getByRole('link', { name: 'Galeria', exact: true }).click()
      const list = await api<{ items: AlbumAdmin[] }>(first, '/api/admin/gallery/albums?eventId=' + MAIN_EVENT)
      const album = list.items.find(item => !item.system)!.id
      const { id } = await api<{ id: string }>(first, '/api/admin/gallery/albums/' + album + '/items', 'POST',
        { title: 'Upload fictício do smoke', label: '', caption: '', alt: 'Pixels fictícios de teste', sortOrder: 10 }, 201)
      const uploaded = await first.evaluate(async ({ id, bytes }) => (await fetch('/api/admin/gallery/items/' + id + '/image', {
        method: 'PUT', headers: { 'Content-Type': 'image/png', 'If-Match': '1' }, body: Uint8Array.from(bytes),
      })).status, { id, bytes: Array.from(new Uint8Array(abstractImage(1))) })
      assert.equal(uploaded, 204)
      const photos = await api<{ items: { id: string; mediaId: string }[] }>(first, '/api/admin/gallery/albums/' + album + '/items')
      media = photos.items.find(item => item.id === id)!.mediaId
      assert.equal((await api<PixAdmin>(first, `/api/admin/gifts/${demoGift('suspended')}/pix`)).last?.state, 'SUSPENDED')
      await first.getByRole('link', { name: 'Presentes', exact: true }).click()
      await first.getByRole('link', { name: 'Recados aos noivos' }).click()
      await first.getByRole('button', { name: 'Contribuições identificadas' }).click()
      const report = first.getByRole('dialog', { name: 'Contribuições identificadas' })
      await expect(report.getByText('Pessoa fictícia 1', { exact: true })).toBeVisible()
      await report.getByRole('button', { name: 'Fechar painel' }).click()
      await first.getByRole('link', { name: 'Catálogo de presentes' }).click()
      const catalog = first.getByRole('region', { name: 'Catálogo de presentes' })
      await catalog.getByRole('button', { name: 'Editar Café da manhã fictício' }).click()
      const editor = first.getByRole('dialog', { name: 'Editar presente' })
      const preview = editor.getByRole('img', { name: 'QR de simulação' })
      await expect.poll(() => preview.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0)
      const pixels = await preview.evaluate((image: HTMLImageElement) => {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 330
        const context = canvas.getContext('2d')!
        context.drawImage(image, 0, 0, 330, 330)
        return Array.from(context.getImageData(0, 0, 330, 330).data)
      })
      const code = jsQR(Uint8ClampedArray.from(pixels), 330, 330)?.data
      assert(code?.startsWith('SIMULACAO - NAO REALIZAR PAGAMENTO') && code.endsWith('DEMO-CAFE'))
      const settings = editor.getByRole('region', { name: 'Configuração Pix' })
      await settings.getByLabel('Código de simulação').fill(samplePix)
      await settings.getByLabel(`Digite ${PIX_CONFIRMATION} para propor`).fill(PIX_CONFIRMATION)
      await settings.getByRole('button', { name: 'Propor configuração Pix' }).click()
      await expect(settings.getByText('Outra identidade autorizada deve aprovar.')).toBeVisible()
      proposal = (await api<PixAdmin>(second, basePix)).proposal!
      assert.equal(proposal.own, false)
    })
    await step('cursor do Mural sob publicação e despublicação com datas empatadas', async () => {
      const runtime = createFixtureRuntime(state)
      const tied = Date.now()
      const batch: { id: string; text: string }[] = []
      const pending = 'Recado fictício publicado entre páginas.'
      let pendingId: string
      try {
        const db = await runtime.getD1Database('DB')
        for (let index = 1; index <= 26; index++) {
          const text = 'Recado fictício da paginação ' + index
          batch.push({ id: await seedGiftMessage(db, giftA, text, true, tied), text })
        }
        pendingId = await seedGiftMessage(db, giftA, pending, true, tied)
        await db.batch(batch.map(({ id }) => db.prepare(`UPDATE gift_messages SET moderation_status='APPROVED',
          moderated_at=?1, published_at=?1, moderated_by=?2 WHERE id=?3`).bind(tied, 'a'.repeat(64), id)))
      } finally { await runtime.dispose() }
      batch.sort((a, b) => a.id.localeCompare(b.id))
      await page.reload()
      const recados = page.getByRole('list', { name: 'Recados publicados' }).locator('blockquote')
      await expect(recados).toHaveText(batch.slice(0, 24).map(({ text }) => text))
      const next = page.getByRole('link', { name: 'Próxima no mural' })
      const continuation = await next.getAttribute('href')
      assert.match(continuation ?? '', /^\/mural\?cursor=[\w-]+$/)
      for (const { id } of [batch[0], batch[23]])
        await api(first, '/api/admin/gifts/messages/' + id + '/moderation', 'POST', { action: 'UNPUBLISH', version: 1 }, 204)
      await api(first, '/api/admin/gifts/messages/' + pendingId + '/moderation', 'POST', { action: 'APPROVE', version: 1 }, 204)
      const remaining = [...batch.slice(24).map(({ text }) => text), 'Votos fictícios publicados no mural da demonstração.']
      await next.click()
      await expect(recados).toHaveText(remaining)
      await page.reload()
      await expect(recados).toHaveText(remaining)
      await page.getByRole('link', { name: 'Anterior no mural' }).click()
      await expect(recados.first()).toHaveText(pending)
    })
    await step('reinício preserva D1, R2, atalhos, proposta e separação das duas contas', async () => {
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
      await publicPage.getByRole('link', { name: /Confirme sua presença|Consultar.*confirmação/ }).click()
      await expect(publicPage.getByRole('listitem').filter({ hasText: companion })).toContainText('Confirmado')
      const compacted = shortcuts(state, workers.site).find(entry => entry.code === 'rsvp-duas')!
      await publicPage.goto(compacted.url)
      await publicPage.getByRole('link', { name: /Confirme sua presença|Consultar.*confirmação/ }).click()
      const survivor = publicPage.getByRole('listitem').filter({ hasText: 'Segundo Nome Fictício' })
      await expect(survivor).toContainText('Vaga 1')
      await expect(survivor).toContainText('Confirmado')
      await expect(publicPage.getByText('Primeiro Nome Fictício', { exact: true })).toHaveCount(0)
      await publicPage.getByRole('button', { name: /Adicionar acompanhante/ }).click()
      await expect(publicPage.getByLabel('Nome completo do acompanhante 2')).toBeEnabled()
      const a = await adminPage(0)
      const b = await adminPage(1)
      const presentation = await api<{publishedLayout: string}>(a, '/api/admin/gifts/messages/presentation/' + MAIN_EVENT)
      assert.equal(presentation.publishedLayout, 'QUOTES')
      const updated = await api<AdminInvitation>(a, '/api/admin/invitations/' + editedInvitation)
      assert.equal(updated.groupName, editedGroup)
      assert.equal(updated.maxAttendees, 4)
      assert.equal(new Date(updated.expiresAt).toISOString(), '2032-03-01T02:59:00.000Z')
      const audit = await api<PageResult<unknown>>(a, `/api/admin/audit?invitationId=${editedInvitation}&limit=1`)
      assert.equal(audit.hasMore, true)
      const preview = await a.evaluate(async id => (await fetch('/api/admin/gallery/media/' + id)).status, media)
      assert.equal(preview, 200)
      const approval = { payload: samplePix, proposalId: proposal.id, version: proposal.version, confirmation: PIX_CONFIRMATION }
      await api(a, basePix + '/approval', 'POST', approval, 409)
      await b.getByRole('link', { name: 'Presentes', exact: true }).click()
      const catalog = b.getByRole('region', { name: 'Catálogo de presentes' })
      await catalog.getByRole('button', { name: 'Editar Café da manhã fictício' }).click()
      const editor = b.getByRole('dialog', { name: 'Editar presente' })
      const settings = editor.getByRole('region', { name: 'Configuração Pix' })
      await settings.getByLabel('Redigite o material da proposta').fill(samplePix)
      await settings.getByLabel(`Digite ${PIX_CONFIRMATION} para aprovar`).fill(PIX_CONFIRMATION)
      await settings.getByRole('button', { name: 'Aprovar e publicar Pix' }).click()
      await expect(settings.getByRole('heading', { name: 'Proposta pendente' })).toHaveCount(0)
      assert.equal((await api<PixAdmin>(b, basePix)).current?.version, proposal.version)
    })
    await step('Pix substituído no navegador e suspensão isolada ao editar o valor', async () => {
      const publicPage = await (await demoContext(browser!, workers!)).newPage()
      await publicPage.goto(shortcuts(state, workers!.site)[0].url)
      await publicPage.getByRole('link', { name: /Confirme sua presença|Consultar.*confirmação/ }).click()
      await expect(publicPage.getByRole('listitem').filter({ hasText: companion })).toContainText('Confirmado')
      const a = await adminPage(0)
      await publicPage.goto(workers!.site + '/presentes')
      await publicPage.getByRole('button', { name: 'Ver presente Café da manhã fictício' }).click()
      assert((await publicPage.getByLabel('Texto da simulação').inputValue()).endsWith(samplePix))
      const { items } = await api<{ items: AdminGift[] }>(a, `/api/admin/gifts?eventId=${MAIN_EVENT}`)
      const gift = items.find(item => item.id === giftA)!
      await api(a, `/api/admin/gifts/${gift.id}`, 'PATCH', { version: gift.version, title: gift.title,
        description: gift.description, sortOrder: gift.sortOrder, suggestedCents: gift.suggestedCents + 100 }, 204)
      await publicPage.reload()
      await publicPage.getByRole('button', { name: 'Ver presente Café da manhã fictício' }).click()
      await expect(publicPage.getByRole('heading', { name: 'Pix indisponível para este presente' })).toBeVisible()
      await publicPage.reload()
      await publicPage.getByRole('button', { name: 'Ver presente Passeio no jardim fictício' }).click()
      assert.equal(await publicPage.getByLabel('Texto da simulação').inputValue(), gardenCode)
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
    const lines = cause instanceof Error ? cause.message.split('\n') : []
    const firstLine = [lines.find(line => line.trim()), lines.find(line => /^\s*(Locator:|[- ]*waiting for getByRole)/.test(line))]
      .filter(Boolean).join(' ').trim()
    const detail = firstLine.replace(/#[\w-]+/g, '#[oculto]').replace(/\b[\da-f]{64}\b/gi, '[oculto]')
    throw new Error(`Smoke interrompido em “${checkpoint || 'abertura do navegador'}”. ${detail}`, { cause })
  } finally {
    await browser?.close().catch(() => undefined)
    await workers?.stop()
  }
}
