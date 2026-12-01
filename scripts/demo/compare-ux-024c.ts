import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { expect } from '@playwright/test'
import type { AdminGuest, AdminInvitation, AdminParticipant, AdminParticipantsPage, Page } from '../../shared/admin.ts'
import { bindLocal, closeServer, demoContext, launchDemoBrowser, prepareDemo, runDemoWorkers } from './runtime.ts'

const [file, stage, auditRoot] = process.argv.slice(2)
if (!file || !['antes', 'depois', 'rsvp'].includes(stage)) throw new Error('Informe o HTML original e a etapa antes, depois ou rsvp.')
const original = await readFile(file)
if (createHash('sha256').update(original).digest('hex') !== 'd189ac024bca43c0a46c0316bf7403ec276b1b619fe8363100ee74f57faf6115') {
  throw new Error('O arquivo não é o protótipo original de Convidados v0.3.')
}
// Only inject synthetic rows into the original fixture closure.
const source = original.toString('utf8').replace('render();})();', `
window.addEventListener('guests-fixture', event => {
  guests = event.detail.groups;
  participants = event.detail.participants;
  render();
});
render();})();`)
const output = resolve(auditRoot ?? '.wrangler/handoff-024c-visual', stage)
await mkdir(output, { recursive: true })
const scratch = await mkdtemp(join(output, 'cenario-'))
const db = join(scratch, 'state')
await mkdir(db)
await prepareDemo(db)
const server = createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(source) })
const origin = `http://127.0.0.1:${await bindLocal(server)}`
let workers: Awaited<ReturnType<typeof runDemoWorkers>> | undefined
let browser: Awaited<ReturnType<typeof launchDemoBrowser>> | undefined
try {
  workers = await runDemoWorkers(db, join(scratch, 'build'))
  browser = await launchDemoBrowser(true)
  const ref = await (await demoContext(browser, workers, origin)).newPage()
  const app = await (await demoContext(browser, workers, undefined, 0)).newPage()
  const montage = await browser.newPage()
  const target = workers.admin.origin + '/convidados'
  const sizes = [[320, 780], [390, 844], [768, 1024], [1440, 900]]
  await Promise.all([ref.goto(origin), app.goto(target)])
  const seed = await app.evaluate(async globalList => {
    const path = '/api/admin/invitations'
    const groups = (await (await fetch(path + '?limit=8&offset=0')).json() as Page<AdminInvitation>).items
    const active = groups.find(group => group.confirmed + group.pending + group.declined > 0)!
    const guests = (await (await fetch(`${path}/${active.id}/guests?limit=50&offset=0`)).json() as Page<AdminGuest>).items
    const participants: AdminParticipant[] = []
    if (globalList) {
      for (let offset = 0; ; offset += 50) {
        const response = await fetch(`/api/admin/participants?limit=50&offset=${offset}`)
        if (!response.ok) throw new Error('Falha ao carregar a fixture global de RSVP.')
        const page = await response.json() as AdminParticipantsPage
        participants.push(...page.items)
        if (participants.length >= page.matching) break
      }
    } else {
      participants.push(...guests.map(guest => ({ ...guest, invitationId: active.id, groupName: active.groupName })))
    }
    return { groups, active, participants }
  }, stage !== 'antes')
  const statuses = { ACTIVE: 'Ativo', FINALIZED: 'Finalizado', EXPIRED: 'Expirado', REVOKED: 'Revogado',
    PENDING: 'Pendente', CONFIRMED: 'Confirmado', DECLINED: 'Não irá' }
  await ref.evaluate(fixture => window.dispatchEvent(new CustomEvent('guests-fixture', { detail: fixture })), {
    groups: seed.groups.map(group => ({ id: group.id, name: group.groupName, code: '', status: statuses[group.state],
      people: group.pending + group.declined + group.confirmed, confirmed: group.confirmed })),
    participants: seed.participants.map(guest => ({ name: guest.name ?? 'Acompanhante sem nome', invitationId: guest.invitationId,
      groupName: guest.groupName, type: guest.type === 'REGISTERED' ? 'Nominal' : 'Acompanhante', status: statuses[guest.status] })),
  })

  async function capture(state: string, selectors: [string, string]) {
    for (const [width, height] of sizes) {
      const prefix = join(output, `${state}-${width}x${height}`)
      const images: string[] = []
      for (const [page, selector, label] of [[ref, selectors[0], 'prototipo'], [app, selectors[1], 'react']] as const) {
        await page.setViewportSize({ width, height })
        await page.evaluate(() => window.scrollTo(0, 0))
        if (label === 'react' && stage !== 'antes') {
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
        }
        const mask = state === 'auditoria' && label === 'react' ? [app.locator('.audit-rows p').filter({ hasText: /^(Convite|Alvo|Ator) / })] : []
        const options = { path: `${prefix}-${label}.png`, animations: 'disabled' as const, mask }
        const png = selector ? await page.locator(selector).last().screenshot(options) : await page.screenshot(options)
        images.push(png.toString('base64'))
      }
      const merged = await montage.evaluate(async bytes => {
        const [a, b] = await Promise.all(bytes.map(async value => {
          const img = new Image()
          img.src = 'data:image/png;base64,' + value
          await img.decode()
          return img
        }))
        const canvas = document.createElement('canvas')
        canvas.width = a.width + b.width + 4
        canvas.height = Math.max(a.height, b.height)
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = '#dce4e9'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(a, 0, 0)
        ctx.drawImage(b, a.width + 4, 0)
        return canvas.toDataURL().split(',')[1]
      }, images)
      await writeFile(`${prefix}-comparacao.png`, Buffer.from(merged, 'base64'))
    }
  }
  if (stage === 'rsvp') {
    await app.goto(target + '?tab=respostas')
    await ref.getByRole('button', { name: 'RSVP e participantes', exact: true }).click()
    const list = app.getByRole('region', { name: 'RSVP individual — participantes' })
    await expect(list.locator('tbody tr').first()).toBeVisible()
    expect(new Set(await list.locator('tbody td[data-label="Grupo do convite"]').allTextContents()).size).toBeGreaterThan(1)
    await expect(app.getByLabel('Grupo para consultar')).toHaveCount(0)
    await capture('rsvp-todos', ['.content', '#painel'])
    const group = seed.participants[0].groupName
    await ref.locator('#search').fill(group)
    await app.getByRole('searchbox', { name: 'Buscar participante ou grupo' }).fill(group)
    await expect(list.locator('tbody tr').first()).toContainText(group)
    await expect(list.locator('tbody td[data-label="Grupo do convite"]')).toHaveText(
      Array(Math.min(8, seed.participants.filter(item => item.groupName.includes(group)).length)).fill(group),
    )
    await capture('rsvp-busca-grupo', ['.content', '#painel'])
  } else {
  const open = app.getByRole('button', { name: `Abrir grupo ${seed.active.groupName}`, exact: true })
  await expect(open).toBeVisible()
  await capture('grupos', ['.content', '#painel'])
  await ref.locator('#search').fill(seed.active.groupName)
  await app.getByLabel('Buscar grupo').fill(seed.active.groupName)
  await app.getByLabel('Buscar grupo').press('Enter')
  await expect(open).toBeVisible()
  await capture('filtro', ['.content', '#painel'])
  if (stage === 'depois') {
    await ref.locator('#search').fill('Grupo sem correspondência')
    await app.getByLabel('Buscar grupo').fill('Grupo sem correspondência')
    await app.getByLabel('Buscar grupo').press('Enter')
    await expect(app.getByText('Nenhum registro encontrado.', { exact: false })).toBeVisible()
    await capture('grupos-vazio', ['.content', '#painel'])
    await ref.locator('#search').fill(seed.active.groupName)
    await app.getByLabel('Buscar grupo').fill(seed.active.groupName)
    await app.getByLabel('Buscar grupo').press('Enter')
  }
  await ref.locator('#tableBody button').first().click()
  await open.click()
  await expect(app.getByRole('heading', { name: 'Participantes e RSVP', exact: true })).toBeVisible()
  await capture('detalhe', ['.drawer', stage === 'antes' ? `#group-${seed.active.id}` : 'dialog[open]'])
  await ref.getByRole('button', { name: 'Editar grupo', exact: true }).click()
  await app.getByRole('button', { name: 'Editar grupo', exact: true }).click()
  await capture('editar-grupo', ['.drawer', 'dialog[open]'])
  await ref.keyboard.press('Escape')
  await app.keyboard.press('Escape')
  if (stage === 'depois') {
    await app.keyboard.press('Escape')
    await app.getByRole('link', { name: 'RSVP e participantes', exact: true }).click()
    await ref.getByRole('button', { name: 'RSVP e participantes', exact: true }).click()
    await expect(app.getByRole('button', { name: /^Editar / }).first()).toBeVisible()
    await capture('rsvp', ['.content', '#painel'])
    if (auditRoot) {
      const search = app.getByRole('searchbox', { name: 'Buscar participante ou grupo' })
      const group = seed.participants.find(guest => guest.status === 'CONFIRMED')!.groupName
      await ref.locator('#search').fill(group)
      await search.fill(group)
      await app.getByRole('button', { name: 'Confirmado', exact: true }).click()
      await ref.locator('#statusTabs button').filter({ hasText: /^Confirmado/ }).click()
      const list = app.getByRole('region', { name: 'RSVP individual — participantes' })
      await expect(list.locator('tbody tr').first()).toContainText(group)
      await capture('rsvp-filtros', ['.content', '#painel'])

      const exportButton = app.getByRole('button', { name: 'Exportar Respostas', exact: true })
      await exportButton.click()
      const confirmation = app.getByRole('dialog', { name: 'Exportar respostas?' })
      for (const [width, height] of sizes) {
        await app.setViewportSize({ width, height })
        await confirmation.screenshot({ path: join(output, `exportar-confirmacao-${width}x${height}-react.png`) })
      }
      await confirmation.getByRole('button', { name: 'Cancelar', exact: true }).click()
      await exportButton.click()
      const exporting = app.waitForResponse(response => new URL(response.url()).pathname === '/api/admin/export-table')
      const download = app.waitForEvent('download')
      await confirmation.getByRole('button', { name: 'Confirmar', exact: true }).click()
      const response = await exporting
      const exported = await download
      const html = await readFile(await exported.path(), 'utf8')
      expect(exported.suggestedFilename()).toBe('respostas-rsvp.html')
      expect(html).toBe(await response.text())
      expect(html).not.toMatch(/<(?:script|a|input|form|button)\b|\/convite[#?/]/i)
      expect((html.match(/<td data-label="Nome do convidado">/g) ?? []).length).toBe(seed.participants.length)
      const report = await (await demoContext(browser, workers)).newPage()
      await report.setContent(html)
      await report.emulateMedia({ media: 'print' })
      await expect(report.locator('tbody tr')).toHaveCount(seed.participants.length)
      for (const [width, height] of sizes) {
        await report.setViewportSize({ width, height })
        await report.screenshot({ path: join(output, `exportar-impressao-${width}x${height}-react.png`), fullPage: true })
      }
      await report.close()
      await search.fill('')
      await app.getByRole('button', { name: 'Todos', exact: true }).click()
      await app.getByRole('button', { name: /^Excluir / }).first().click()
      const remove = app.getByRole('dialog', { name: 'Excluir participante?' })
      for (const [width, height] of sizes) {
        await app.setViewportSize({ width, height })
        await remove.screenshot({ path: join(output, `exclusao-confirmacao-${width}x${height}-react.png`) })
      }
      await remove.getByRole('button', { name: 'Cancelar', exact: true }).click()
    }
    await app.getByRole('button', { name: /^Editar / }).first().click()
    await expect(app.getByRole('dialog', { name: 'Editar participante', exact: true })).toBeVisible()
    for (const width of [320, 390, 768, 1440]) {
      await app.setViewportSize({ width, height: ({ 320: 780, 390: 844, 768: 1024, 1440: 900 })[width]! })
      await app.locator('dialog[open]').screenshot({ path: join(output, `editar-participante-${width}-react.png`) })
    }
    await app.keyboard.press('Escape')
    await app.getByRole('link', { name: 'Auditoria', exact: true }).click()
    await ref.getByRole('button', { name: 'Auditoria', exact: true }).click()
    await expect(app.getByText('Origem do registro', { exact: true })).toBeVisible()
    await capture('auditoria', ['.content', '#painel'])
    await ref.getByRole('button', { name: 'Novo convite' }).click()
    await app.getByRole('button', { name: 'Novo convite' }).click()
    await capture('novo-convite', ['.drawer', 'dialog[open]'])
    if (auditRoot) {
      const route = '**/api/admin/participants?*'
      await app.route(route, request => request.fulfill({ status: 503, json: {} }))
      await app.goto(target + '?tab=respostas')
      await expect(app.getByRole('alert').first()).toBeVisible()
      const denied = await (await demoContext(browser, workers)).newPage()
      expect((await denied.goto(target))?.status()).toBe(403)
      for (const [width, height] of sizes) {
        for (const page of [app, denied]) await page.setViewportSize({ width, height })
        await app.locator('#painel').screenshot({ path: join(output, `rsvp-erro-${width}x${height}-react.png`) })
        await denied.screenshot({ path: join(output, `access-negado-${width}x${height}-react.png`) })
      }
      await denied.close()
      const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
      await writeFile(join(output, 'manifesto.md'), `# HANDOFF-025B.2 — Convidados e RSVP

- HEAD \`${head}\`, Chromium, ${new Date().toISOString()}. HTML B v0.3 SHA-256 \`d189ac024bca43c0a46c0316bf7403ec276b1b619fe8363100ee74f57faf6115\`.
- 320×780, 390×844, 768×1024 e 1440×900. Fixture local de demonstração com Operador A e ${seed.participants.length} participantes ativos na listagem global. B recebe os mesmos dados sintéticos.
- Pares normativos da moldura, tabelas, controles e drawers de grupo. Abas e filtros quebram linha no React para preservar o acesso. Ações e textos de RSVP seguem o adendo 024C. Registros da auditoria não compõem a comparação normativa.
- Edição de participante, exclusão, confirmação de exportação, impressão, falha injetada e Access negado são evidências funcionais. O download real após filtro ativo contém todas as ${seed.participants.length} linhas previstas, corresponde à resposta do Worker e foi renderizado em modo print. As capturas não incluem diálogos de emissão de credenciais. A auditoria tem identificadores mascarados.
`)
    }
  }
  }
  console.log(`Capturas geradas em ${output}`)
} finally {
  await browser?.close()
  await workers?.stop()
  await closeServer(server)
}
