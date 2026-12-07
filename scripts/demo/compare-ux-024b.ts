import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { expect } from '@playwright/test'
import { ADMIN_CONTENT_API, HOME_MEDIA_API, sectionNames, type ContentSection, type ContentState, type DressCodeContent, type HomeContent, type PlaylistContent } from '../../shared/siteContent.ts'
import { MAIN_EVENT } from './constants.ts'
import { abstractImage } from './image.ts'
import { bindLocal, closeServer, demoContext, launchDemoBrowser, prepareDemo, runDemoWorkers } from './runtime.ts'

const [catalogFile, homeFile, stage, outputRoot = '.wrangler/handoff-024b-visual', mode] = process.argv.slice(2)
if (!catalogFile || !homeFile || !['antes', 'depois'].includes(stage)) throw new Error('Informe os dois HTMLs originais e a etapa antes ou depois.')
const [catalog, home] = await Promise.all([readFile(catalogFile), readFile(homeFile)])
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
if (hash(catalog) !== 'ee07221330d56c1e3fc6b32bfe13b41894f31612376630b8cb394cfed49d2490' ||
    hash(home) !== 'a634ec8dd31065b508acb6a3466d4bdcfbca62b4e00c9f7d8feea3809dcb22f3') throw new Error('Referência original divergente.')

const audit = stage === 'depois' && mode === '--auditoria'
const output = resolve(outputRoot, stage)
await mkdir(output, { recursive: true })
const scratch = await mkdtemp(join(output, 'cenario-'))
const db = join(scratch, 'state')
await mkdir(db)
await prepareDemo(db)
const image = Buffer.from(abstractImage(2))
// The original keeps its fixtures in a closure. Expose only a fixture input in the comparison copy.
const catalogWithFixture = catalog.toString('utf8').replace('<script>', `
<div hidden aria-hidden="true">
  <div id="sectionTabs"></div><div id="currentSectionTitle"></div><div id="currentSectionInfo"></div><div id="sectionActions"></div>
  <button id="addSectionBtn"></button><button id="editSectionBtn"></button><button id="deleteSectionBtn"></button>
  <div id="sectionOverlay" hidden><h2 id="sectionDrawerTitle"></h2><button id="closeSectionDrawer"></button>
    <form id="sectionForm"><input id="sectionName"></form><button id="cancelSection"></button><button id="saveSection"></button>
  </div>
</div><script>`).replace('draw();})();', `
window.addEventListener('editorial-fixture', event => {
  for (const kind of ['playlist', 'dress']) {
    const groups = event.detail[kind].sections;
    groupNames[kind] = groups.map(group => group.title);
    state.items[kind] = groups.flatMap((group, section) => (group.tracks ?? group.colors).map(item =>
      ({ id: item.id, section, title: item.title ?? item.name, detail: item.artist ?? item.note })));
    state.published[kind] = null;
  }
  state.savedSections = structuredClone(groupNames);
  state.savedItems = structuredClone(state.items);
  draw();
});
draw();})();`)
const server = createServer((req, res) => {
  if (req.url === '/assets/hero.jpg') {
    res.writeHead(200, { 'Content-Type': 'image/png' }).end(image)
    return
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(req.url === '/home' ? home : catalogWithFixture)
})
const port = await bindLocal(server)
const origin = `http://127.0.0.1:${port}`
let workers: Awaited<ReturnType<typeof runDemoWorkers>> | undefined
let browser: Awaited<ReturnType<typeof launchDemoBrowser>> | undefined
try {
  workers = await runDemoWorkers(db, join(scratch, 'build'))
  browser = await launchDemoBrowser(true)
  const reference = await (await demoContext(browser, workers, origin)).newPage()
  const app = await (await demoContext(browser, workers, undefined, 0)).newPage()
  const montage = await browser.newPage()
  const appUrl = workers.admin.origin + '/conteudo'
  await app.goto(appUrl)
  const fixture = await app.evaluate(async ({ id, bytes }) => {
    const path = '/api/admin/content/' + id
    const get = async (section: string): Promise<ContentState> => {
      const response = await fetch(path + '/' + section)
      if (!response.ok) throw new Error('Falha ao ler a fixture editorial.')
      return response.json()
    }
    const savedHome = await get('home')
    const upload = await fetch(path + '/home/media', { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: new Uint8Array(bytes) })
    if (!upload.ok) throw new Error('Falha ao carregar a imagem geométrica da fixture.')
    const media = await upload.json() as { id: string }
    const draft = { headline: 'Nosso casamento', welcome: 'Luzia & Marcio', introduction: 'Uma história de amor que queremos celebrar com você.',
      hero: { id: media.id, alt: 'Ilustração geométrica fictícia', approvedForPublicUse: false } }
    const save = await fetch(path + '/home', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: savedHome.revision, draft }) })
    if (!save.ok) throw new Error('Falha ao salvar a fixture da capa.')
    return { playlist: (await get('playlist')).draft as PlaylistContent, dress: (await get('dress-code')).draft as DressCodeContent }
  }, { id: MAIN_EVENT, bytes: [...image] })
  await app.reload()
  await app.getByLabel('Evento do conteúdo').selectOption(MAIN_EVENT)

  async function capture(name: string, selectors: [string | null, string]) {
    for (const [width, height] of [[320, 780], [390, 844], [768, 1024], [1440, 900]]) {
      const prefix = join(output, `${name}-${width}x${height}`)
      const sides = [[reference, selectors[0], 'prototipo'], [app, selectors[1], 'react']] as const
      const images: string[] = []
      for (const [page, selector, label] of sides) {
        if (!selector) continue
        await page.setViewportSize({ width, height })
        await page.evaluate(() => window.scrollTo(0, 0))
        if (stage === 'depois' && label === 'react') expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
        const screenshot = await page.locator(selector).screenshot({ path: `${prefix}-${label}.png`, animations: 'disabled' })
        images.push(screenshot.toString('base64'))
      }
      if (images.length !== 2) continue
      const png = await montage.evaluate(async data => {
        const [left, right] = await Promise.all(data.map(async value => {
          const image = new Image()
          image.src = 'data:image/png;base64,' + value
          await image.decode()
          return image
        }))
        const canvas = document.createElement('canvas')
        canvas.width = left.width + right.width + 4
        canvas.height = Math.max(left.height, right.height)
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = '#dce4e9'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(left, 0, 0)
        ctx.drawImage(right, left.width + 4, 0)
        return canvas.toDataURL().split(',')[1]
      }, images)
      await writeFile(`${prefix}-comparacao.png`, Buffer.from(png, 'base64'))
    }
  }
  const functional = (name: string, selector: string) => capture('funcional-' + name, [null, selector])
  const contentPath = ADMIN_CONTENT_API + '/' + MAIN_EVENT
  const readState = (section: 'home' | 'playlist') => app.evaluate(async url => {
    const response = await fetch(url)
    if (!response.ok) throw new Error('Falha ao consultar a revisão da fixture.')
    return response.json() as Promise<ContentState>
  }, contentPath + '/' + section)
  const selectSection = (section: ContentSection) => app.getByRole('navigation', { name: 'Seções do site' })
    .getByRole('link', { name: sectionNames[section], exact: true }).click()
  const editor = app.locator('.editorial-drawer')
  const confirmation = app.locator('dialog[open]').last()
  const preview = app.getByRole('button', { name: 'Pré-visualizar rascunho' })
  const save = app.getByRole('button', { name: 'Salvar rascunho' })

  await reference.goto(origin + '/home')
  await app.getByRole('button', { name: 'Pré-visualizar rascunho' }).click()
  await expect(app.getByAltText('Ilustração geométrica fictícia')).toBeVisible()
  await capture('home-capa', ['main', stage === 'antes' ? '#conteudo-admin' : '.editorial-home'])
  await reference.goto(origin + '/catalog')
  await reference.evaluate(fixture => window.dispatchEvent(new CustomEvent('editorial-fixture', { detail: fixture })), fixture)
  for (const [kind, key] of [['playlist', 'playlist'], ['dress-code', 'dress']] as const) {
    await reference.locator(`[data-kind=${key}]`).click()
    await selectSection(kind)
    await expect(app.getByRole('button', { name: 'Pré-visualizar rascunho' })).toBeEnabled()
    const surface = stage === 'antes' ? '#conteudo-admin' : '.editorial-catalog'
    await expect(app.locator(surface)).toBeVisible()
    await capture(`${kind}-lista`, ['.content', surface])
    if (audit) {
      const group = (kind === 'playlist' ? fixture.playlist : fixture.dress).sections[0]
      const item = 'tracks' in group ? group.tracks[0].title : group.colors[0].name
      await reference.locator('#search').fill(item)
      await app.getByLabel('Buscar itens').fill(item)
      await capture(`${kind}-busca`, ['.content', surface])
      await reference.locator('#search').fill('item sem correspondência')
      await app.getByLabel('Buscar itens').fill('item sem correspondência')
      await capture(`${kind}-vazio`, ['.content', surface])
      await reference.locator('#search').fill('')
      await app.getByLabel('Buscar itens').fill('')
    }
    if (stage === 'depois') {
      await reference.locator('#rows button').first().click()
      await app.locator('.editorial-catalog tbody').getByRole('button', { name: 'Editar', exact: true }).first().click()
      await capture(`${kind}-editor`, ['.drawer', '.editorial-drawer'])
      await reference.keyboard.press('Escape')
      await app.keyboard.press('Escape')
    }
    await reference.locator('#previewBtn').click()
    await app.getByRole('button', { name: 'Pré-visualizar rascunho' }).click()
    await expect(reference.locator('#publicPreview')).toBeVisible()
    await expect(app.getByRole(stage === 'antes' ? 'region' : 'dialog', { name: stage === 'antes' ? 'Prévia do rascunho' : 'Como ficará no site para convidados' })).toBeVisible()
    await capture(`${kind}-previa`, ['#publicPreview', stage === 'antes' ? '[aria-label="Prévia do rascunho"]' : '.editorial-preview-dialog'])
    await reference.keyboard.press('Escape')
    if (stage === 'depois') {
      await app.keyboard.press('Escape')
      await reference.locator('#publishBtn').click()
      await app.getByRole('button', { name: 'Publicar versão' }).click()
      await capture(`${kind}-confirmacao`, ['#dialog', 'dialog[open]'])
      await reference.keyboard.press('Escape')
      await app.keyboard.press('Escape')
    }
    if (audit) {
      const group = (kind === 'playlist' ? fixture.playlist : fixture.dress).sections[0]
      await app.getByLabel('Filtrar por seção').selectOption({ label: group.title })
      await functional(`${kind}-filtro-secao`, surface)
      await app.locator('.editorial-groups summary').click()
      await app.getByRole('button', { name: 'Editar seção', exact: true }).click()
      await expect(app.getByRole('dialog', { name: 'Editar seção' })).toBeVisible()
      await functional(`${kind}-drawer-secao`, '.editorial-drawer')
      await app.keyboard.press('Escape')
    }
  }
  if (stage === 'depois' && !audit) {
    await reference.locator('#search').fill('item sem correspondência')
    await app.getByLabel('Buscar itens').fill('item sem correspondência')
    await capture('dress-code-vazio', ['.content', '.editorial-catalog'])
  }
  if (audit) {
    await selectSection('playlist')
    const edit = app.locator('.editorial-catalog tbody').getByRole('button', { name: 'Editar', exact: true }).first()
    for (let attempt = 0; attempt < 3; attempt++) {
      await edit.click()
      const title = editor.getByLabel('Música', { exact: true })
      await expect(title).toBeFocused()
      if (attempt === 2) break
      await app.keyboard.press('Escape')
      await expect(edit).toBeFocused()
    }
    await functional('playlist-reabertura', '.editorial-drawer')
    const changeTitle = async (title: string) => {
      await editor.getByLabel('Música', { exact: true }).fill(title)
      await editor.getByRole('button', { name: 'Aplicar no rascunho' }).click()
    }
    const playlistBefore = await readState('playlist')
    await changeTitle('Faixa fictícia revisada')
    await expect(preview).toBeDisabled()
    await expect(app.getByRole('button', { name: 'Publicar versão' })).toBeDisabled()
    await functional('playlist-alteracao-local', '#painel')
    await save.click()
    await expect(app.getByText(`Rascunho disponível · revisão ${playlistBefore.revision + 1}`)).toBeVisible()
    expect((await readState('playlist')).publishedRevision).toBe(playlistBefore.publishedRevision)
    await functional('playlist-rascunho-salvo', '#painel')
    await preview.click()
    await expect(app.getByRole('region', { name: 'Prévia do rascunho' }).getByText('Faixa fictícia revisada')).toBeVisible()
    await app.keyboard.press('Escape')
    await app.getByRole('button', { name: 'Publicar versão' }).click()
    await confirmation.getByRole('button', { name: 'Confirmar', exact: true }).click()
    await expect(app.getByText(`Versão publicada ${playlistBefore.revision + 1}`)).toBeVisible()
    await functional('playlist-publicada', '#painel')
    await app.getByRole('button', { name: 'Despublicar seção', exact: true }).click()
    await functional('confirmacao-despublicacao', 'dialog[open]')
    await confirmation.getByRole('button', { name: 'Confirmar', exact: true }).click()
    await expect(app.getByText('Sem versão pública', { exact: true })).toBeVisible()
    await functional('playlist-despublicada', '#painel')
    await edit.click()
    await changeTitle('Faixa fictícia com revisão concorrente')
    const competing = await readState('playlist')
    expect(await app.evaluate(async ({ url, revision, draft }) => (await fetch(url, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision, draft }),
    })).status, { url: contentPath + '/playlist', revision: competing.revision, draft: competing.draft })).toBe(204)
    await save.click()
    await expect(app.getByRole('alert').first()).toBeVisible()
    await expect(app.getByRole('row').filter({ hasText: 'Faixa fictícia com revisão concorrente' })).toBeVisible()
    await functional('conflito-de-revisao', '#painel')
    await app.getByRole('button', { name: 'Descartar alterações', exact: true }).click()
    await confirmation.getByRole('button', { name: 'Confirmar', exact: true }).click()
    await selectSection('home')

    const homeBefore = await readState('home')
    const mediaId = (homeBefore.draft as HomeContent).hero!.id
    const publicPage = await (await demoContext(browser, workers)).newPage()
    const publicMedia = workers.site + HOME_MEDIA_API + '/' + mediaId
    await preview.click()
    const publishHome = app.getByRole('button', { name: 'Aprovar e publicar', exact: true })
    await expect(app.getByRole('region', { name: 'Prévia do rascunho' })).toBeVisible()
    await expect(publishHome).toBeDisabled()
    expect((await publicPage.request.get(publicMedia)).status()).toBe(404)
    await functional('capa-sem-autorizacao', '.editorial-home')
    await app.getByRole('checkbox', { name: /Confirmo que tenho autorização/ }).check()
    await expect(preview).toBeDisabled()
    await save.click()
    await expect(app.getByText(`Rascunho disponível · revisão ${homeBefore.revision + 1}`)).toBeVisible()
    expect((await publicPage.request.get(publicMedia)).status()).toBe(404)
    await preview.click()
    await expect(publishHome).toBeEnabled()
    await functional('capa-autorizada-rascunho-salvo', '.editorial-home')
    await publishHome.click()
    await functional('confirmacao-publicacao-capa', 'dialog[open]')
    await confirmation.getByRole('button', { name: 'Confirmar', exact: true }).click()
    await expect(app.getByText(`Versão publicada ${homeBefore.revision + 1}`)).toBeVisible()
    expect((await publicPage.request.get(publicMedia)).status()).toBe(200)
    await publicPage.goto(workers.site)
    const position = (page: typeof app, selector: string) => page.locator(selector).evaluate(image => getComputedStyle(image).objectPosition)
    expect(await position(app, '.editorial-home-art img')).toBe(await position(publicPage, '.home-hero .hero-art img'))
    await functional('capa-publicada', '.editorial-home')
    await app.getByRole('button', { name: 'Despublicar seção', exact: true }).click()
    await confirmation.getByRole('button', { name: 'Confirmar', exact: true }).click()
    await expect(app.getByText('Sem versão pública', { exact: true })).toBeVisible()
    expect((await publicPage.request.get(publicMedia)).status()).toBe(404)
    await publicPage.close()
    await app.route('**' + contentPath + '/playlist', route => route.fulfill({ status: 503, json: {} }))
    await selectSection('playlist')
    await expect(app.getByRole('alert').first()).toBeVisible()
    await functional('erro-carregamento', '#painel')

    const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
    await writeFile(join(output, 'manifesto.md'), `# HANDOFF-025B.5 — Conteúdo do site

- HEAD ${head}. Chromium. ${new Date().toISOString()}. A SHA-256 ${hash(catalog)}. Capa SHA-256 ${hash(home)}.
- 320×780, 390×844, 768×1024 e 1440×900. Evento fictício ${MAIN_EVENT}. Catálogos D1 com os mesmos itens, ordem e estado no HTML e React. Capa usa a mesma imagem geométrica sintética, em R2 emulado. Pares anteriores às mutações funcionais.
- Comparações aguardam homologação. O recorte da Capa usa a posição fixa da Home; a referência simula ajuste editorial. React preserva evento, autorizações, texto alternativo, revisões e ações independentes.
- Prefixo funcional indica **BLOCKED — REFERÊNCIA AUSENTE** para a aparência de fluxos completos. Inclui filtro e drawer de seção, reabertura repetida, rascunhos, publicação, despublicação, conflito, erro e consentimento. O seletor em A está vazio. Controles ocultos apenas viabilizam sua inicialização sem alterar a aparência normativa.
`)
  }
  console.log(`Capturas geradas em ${output}`)
} finally {
  await browser?.close()
  await workers?.stop()
  await closeServer(server)
}
