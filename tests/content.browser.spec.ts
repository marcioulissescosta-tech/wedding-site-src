import { expect, test, type Locator } from '@playwright/test'
import { CONTENT_API, HOME_MEDIA_API, INVITED_CONTENT_API, STORY_MEDIA_API, eventExtraPath } from '../shared/siteContent'
import { RSVP_CONTEXT_HEADER } from '../shared/rsvp'
import { testPng } from '../scripts/png-fixture'
import { abstractImage } from '../scripts/demo/image'
import { syntheticStory } from '../scripts/site-content-fixtures'
import { fixture, openFixture } from './rsvp-fixtures'

test('explains protected access in context and returns to the original lodging anchor', async ({ page }) => {
  await page.goto('/convite')
  await expect(page.getByRole('heading', { name: 'Meu Convite', exact: true })).toBeVisible()
  await expect(page.getByText('O convite especial que preparamos para receber você e sua família.')).toBeVisible()
  await page.goto('/evento#hospedagem')
  await expect(page.getByRole('heading', { name: 'Acesso por convite' })).toBeVisible()
  await expect(page.getByText('Para acessar “Hospedagem e transporte”, informe o código do seu convite.')).toBeVisible()
  await expect(page.getByText('O convite especial que preparamos para receber você e sua família.')).toHaveCount(0)
  await expect(page.getByLabel('Código do convite')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page).toHaveURL(/\/convite\?destino=%2Fevento%23hospedagem$/)
  await page.goto(`/convite#${fixture('active').token}`)
  await expect(page).toHaveURL(/\/evento#hospedagem$/)
  await expect(page.getByRole('dialog', { name: 'Hospedagem', exact: true })).toBeVisible()
})

test('renders the published story and pending facts, then presents ordered FAQ and safe links on small screens', async ({ page, hasTouch }) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await openFixture(page)
  await page.goto('/historia')
  await expect(page.getByRole('heading', { name: syntheticStory.blocks[0].title })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: syntheticStory.blocks[0].title })).toBeVisible()
  await page.goto('/evento')
  await expect(page.getByText('A definir', { exact: true })).toHaveCount(3)
  await expect(page.getByRole('link', { name: /Abrir endereço no mapa/ })).toHaveCount(0)
  await page.route(`**${INVITED_CONTENT_API}`, route => route.fulfill({ json: {
    event: { notice: 'Aviso fictício.', instructions: '', details: {
      eventAt: Date.UTC(2032, 0, 10, 18), timeZone: 'UTC', venue: 'Local fictício', address: 'Endereço fictício',
      mapUrl: 'https://example.com/mapa',
    } },
    lodging: { items: [{ kind: 'TRANSPORT', title: 'Operador fictício', body: 'Orientação de demonstração para transporte.', url: 'https://example.com/' }] },
    faq: { items: [{ question: 'Primeira pergunta de teste?', answer: 'Resposta com acentuação.' }, { question: 'Segunda pergunta?', answer: 'Resposta sintética.' }] },
  } }))
  await page.goto('/evento')
  const map = page.getByRole('link', { name: /Abrir endereço no mapa/ })
  await expect(map).toHaveAttribute('href', 'https://example.com/mapa')
  await expect(map).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(map).toHaveAttribute('target', '_blank')
  await expect(page.locator('main time')).toHaveAttribute('datetime', '2032-01-10T18:00:00.000Z')
  const openLodging = page.locator('#hospedagem button').first()
  if (hasTouch) await openLodging.tap()
  else { await openLodging.focus(); await page.keyboard.press('Enter') }
  const lodging = page.getByRole('dialog', { name: 'Hospedagem', exact: true })
  await expect(lodging.getByRole('heading', { name: 'Orientações de transporte' })).toBeVisible()
  await expect(lodging.getByRole('button', { name: 'Fechar hospedagem' })).toBeFocused()
  await expect(lodging.getByRole('button', { name: /^Fechar/ })).toHaveCount(1)
  await expect(lodging).toHaveCSS('border-top-left-radius', '28px')
  const link = page.getByRole('link', { name: 'Abrir site de Operador fictício (link externo)' })
  await expect(link).toHaveAttribute('href', 'https://example.com/')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  if (hasTouch) await lodging.getByRole('button', { name: 'Fechar hospedagem', exact: true }).tap()
  else await page.keyboard.press('Escape')
  await expect(lodging).not.toBeVisible()
  await expect(openLodging).toBeFocused()
  const summary = page.getByText('Primeira pergunta de teste?', { exact: true })
  await expect(page.getByText('Resposta com acentuação.')).toBeHidden()
  if (hasTouch) await summary.tap()
  else { await summary.focus(); await page.keyboard.press('Enter') }
  await expect(page.getByText('Resposta com acentuação.')).toBeVisible()
  await expect(page.locator('.faq summary')).toHaveText(['Primeira pergunta de teste?', 'Segunda pergunta?'])
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width === 768 ? 390 : 780 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
})

test('pairs each published story photo with its own chapter and requests it with invitation context', async ({ page }) => {
  await openFixture(page)
  const blocks = [
    { title: 'Primeiro capítulo', body: 'História de teste.', image: { id: 'photo-1', alt: 'Primeira foto fictícia' } },
    { title: 'Capítulo sem foto', body: 'História de teste.' },
    { title: 'Último capítulo', body: 'História de teste.', image: { id: 'photo-2', alt: 'Segunda foto fictícia' } },
  ]
  await page.route('**' + INVITED_CONTENT_API, route => route.fulfill({ json: { story: { blocks } } }))
  const contexts: string[] = []
  await page.route('**' + STORY_MEDIA_API + '/*', route => {
    contexts.push(route.request().headers()[RSVP_CONTEXT_HEADER.toLowerCase()])
    return route.fulfill({ contentType: 'image/png', body: Buffer.from(testPng()) })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/historia')
  for (const [index, block] of blocks.entries()) {
    const chapter = page.locator('.story-chapters .story-chapter').nth(index)
    await expect(chapter.getByRole('heading')).toHaveText(block.title)
    if (block.image) await expect(chapter.getByRole('img', { name: block.image.alt })).toHaveJSProperty('naturalWidth', 2)
    else await expect(chapter.locator('img')).toHaveCount(0)
  }
  expect(contexts).toHaveLength(2)
  expect(contexts.every(Boolean)).toBe(true)
  await expect(page.locator('.story-page .home-photo')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('keeps the story in CMS order and fits long chapters in the editorial layout', async ({ page, hasTouch }) => {
  await openFixture(page)
  const blocks = [
    ...syntheticStory.blocks,
    { title: 'Continuação fictícia', body: 'TextoLongoFictício'.repeat(12) + '\nLinha editorial seguinte.' },
  ]
  await page.route('**' + INVITED_CONTENT_API, route => route.fulfill({ json: { story: { blocks } } }))
  await page.route('**' + CONTENT_API, route => route.fulfill({ json: {} }))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/historia')
  const article = page.locator('.story-chapter')
  await expect(article.getByRole('heading', { level: 2 })).toHaveText(blocks.map(block => block.title))
  const longBody = article.locator('.editorial-text').last()
  await expect(longBody).toHaveJSProperty('textContent', blocks[1].body)
  await expect(longBody).toHaveCSS('white-space', 'pre-wrap')
  await expect(article.locator('img')).toHaveAttribute('alt', '')
  await expect(page.getByRole('heading', { name: 'O melhor ainda está por vir' })).toBeVisible()
  const firstChapter = article.getByRole('heading', { name: blocks[0].title })
  const photo = article.locator('img')
  expect((await firstChapter.boundingBox())!.x).toBeGreaterThan((await photo.boundingBox())!.x)
  for (const [width, height] of [[390, 844], [768, 1024], [1440, 900], [320, 780]]) {
    await page.setViewportSize({ width, height })
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width}px`).toBeLessThanOrEqual(width)
  }
  expect((await firstChapter.boundingBox())!.y).toBeGreaterThan((await photo.boundingBox())!.y + 300)
  const menu = page.getByRole('button', { name: 'Menu' })
  if (hasTouch) await menu.tap()
  else { await menu.focus(); await page.keyboard.press('Enter') }
  const selected = page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Nossa história' })
  await expect(selected).toHaveAttribute('aria-current', 'page')
  if (hasTouch) await menu.tap()
  else { await selected.focus(); await page.keyboard.press('Escape'); await expect(menu).toBeFocused() }
  await expect(menu).toHaveAttribute('aria-expanded', 'false')
})

test('withholds story chapters while checking access and when no publication is available', async ({ page }) => {
  const anonymous = await page.context().newPage()
  await anonymous.goto('/historia')
  await expect(anonymous).toHaveURL(/\/convite\?destino=%2Fhistoria$/)
  await expect(anonymous.locator('.story-chapter, .story-ending')).toHaveCount(0)
  await anonymous.close()
  await openFixture(page)
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  let denied = false
  await page.route('**' + INVITED_CONTENT_API, async route => {
    await pending
    await (denied ? route.fulfill({ status: 404 }) : route.fulfill({ json: {} }))
  })
  try {
    await page.goto('/historia')
    await expect(page.getByText('Verificando convite…')).toBeVisible()
    await expect(page.locator('.story-chapter, .story-ending')).toHaveCount(0)
  } finally {
    release()
  }
  await expect(page.getByRole('heading', { name: 'Texto provisório' })).toBeVisible()
  await expect(page.locator('.story-chapter, .story-ending')).toHaveCount(0)
  denied = true
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Acesso restrito' })).toBeVisible()
  await expect(page.locator('.story-chapter, .story-ending')).toHaveCount(0)
})

test('keeps the event cards and their catalog requests behind the invitation gate', async ({ page }) => {
  const requests: string[] = []
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (path.startsWith(INVITED_CONTENT_API)) requests.push(path)
  })
  await page.goto('/evento')
  await expect(page).toHaveURL(/\/convite\?destino=%2Fevento$/)
  await expect(page.locator('.event-card, .event-faq, .event-dialog')).toHaveCount(0)
  expect(requests).toEqual([])
  for (const section of ['playlist', 'dress-code'] as const) {
    expect((await page.request.get(eventExtraPath(section))).status()).toBe(404)
  }
})

test('renders the approved wedding time in the event time zone while the location is pending', async ({ browser }) => {
  const context = await browser.newContext({ timezoneId: 'Asia/Tokyo' })
  try {
    const page = await context.newPage()
    await openFixture(page)
    await page.route('**' + INVITED_CONTENT_API, route => route.fulfill({ json: {
      event: { notice: '', instructions: '', details: {
        eventAt: Date.parse('2037-07-04T22:45:00Z'), timeZone: 'America/New_York', venue: '', address: '', mapUrl: null,
      } },
    } }))
    await page.goto('/evento')
    const date = page.locator('main time')
    await expect(date).toHaveAttribute('datetime', '2037-07-04T22:45:00.000Z')
    await expect(date).toContainText('4 de julho de 2037')
    await expect(date).toContainText('18:45')
    await expect(page.locator('main')).not.toContainText('America/New_York')
    await expect(page.getByText('Local da celebração', { exact: true })).toHaveCount(0)
    await expect(page.getByRole('link', { name: /Abrir endereço no mapa/ })).toHaveCount(0)
  } finally { await context.close() }
})

test('loads only the opened event catalog, then clears and rechecks it on reopen', async ({ page, hasTouch }) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await openFixture(page)
  const activate = async (control: Locator) => {
    if (hasTouch) await control.tap()
    else { await control.focus(); await page.keyboard.press('Enter') }
  }
  const reads: string[] = []
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (path.startsWith(INVITED_CONTENT_API + '/')) reads.push(path)
  })
  let status = 503
  const music = eventExtraPath('playlist')
  await page.route('**' + music, route => status === 200 ? route.continue() : route.fulfill({ status }))
  const response = await page.goto('/evento')
  expect(await response!.text()).not.toContain('Primeira faixa fictícia')
  const musicButton = page.getByRole('button', { name: 'Ver músicas · Playlist da festa' })
  const dressButton = page.getByRole('button', { name: 'Ver orientações · Dress-code' })
  const playlist = page.getByRole('dialog', { name: 'Playlist da festa', exact: true })
  const dress = page.getByRole('dialog', { name: 'Dress-code', exact: true })
  await expect(musicButton).toBeVisible()
  await expect(dressButton).toBeVisible()
  await expect(dress).toHaveCount(0)
  await expect(playlist).toHaveCount(0)
  expect(reads).toEqual([])
  await activate(musicButton)
  await expect(playlist.getByRole('alert')).toBeVisible()
  expect(reads).not.toContain(eventExtraPath('dress-code'))
  status = 200
  await activate(playlist.getByRole('button', { name: 'Tentar novamente' }))
  await expect(playlist.locator('.event-track-list strong')).toHaveText(['Primeira faixa fictícia', 'Segunda faixa fictícia'])
  await expect(playlist.locator('.event-track-list p')).toHaveText(['Intérprete sintético', 'Outro intérprete sintético'])
  await expect(playlist.getByRole('button', { name: /^Fechar/ })).toHaveCount(1)
  await expect(playlist).toHaveCSS('border-top-left-radius', '28px')
  if (hasTouch) await playlist.getByRole('button', { name: 'Fechar Playlist da festa', exact: true }).tap()
  else await page.keyboard.press('Escape')
  await expect(playlist).toHaveCount(0)
  await expect(musicButton).toBeFocused()
  await activate(dressButton)
  await expect(dress.getByRole('button', { name: /^Fechar/ })).toHaveCount(1)
  await expect(dress).toHaveCSS('border-top-left-radius', '28px')
  await expect(dress.getByText('Observação ilustrativa.')).toBeVisible()
  await expect(dress.locator('li strong')).toHaveText(['Azul fictício', 'Verde fictício'])
  const swatches = dress.locator('.dress-swatches > span')
  await expect(swatches).toHaveCount(2)
  await expect(swatches.first()).toHaveCSS('background-color', 'rgb(0, 31, 84)')
  await expect(swatches.last()).toHaveCSS('background-color', 'rgb(135, 206, 235)')
  await page.route('**' + eventExtraPath('dress-code'), route => route.fulfill({ json: { sections: [] } }))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(dress.getByText('Ainda não há orientações publicadas.')).toBeVisible()
  await activate(dress.getByRole('button', { name: 'Fechar Dress-code' }))
  await expect(dress).toHaveCount(0)
  await expect(dressButton).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  status = 204
  await activate(musicButton)
  await expect(playlist.getByText('Conteúdo ainda não publicado.')).toBeVisible()

  status = 404
  const reopened = page.waitForResponse(response => new URL(response.url()).pathname === music && response.status() === 404)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await reopened
  await expect(playlist.getByText('Conteúdo indisponível para esta sessão.')).toBeVisible()
  await page.reload()
  await expect(playlist).toHaveCount(0)
  await expect(dress).toHaveCount(0)
  await activate(musicButton)
  await expect(playlist.getByText('Conteúdo indisponível para esta sessão.')).toBeVisible()
  await expect(playlist.getByRole('listitem')).toHaveCount(0)
})

test('shows ten tracks per page and switches playlist sections by keyboard and touch', async ({ page, hasTouch }) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await openFixture(page)
  const tracks = Array.from({ length: 12 }, (_, index) => ({
    id: crypto.randomUUID(), title: `Faixa ${index + 1}`, artist: 'Artista fictício',
  }))
  await page.route('**' + eventExtraPath('playlist'), route => route.fulfill({ json: { sections: [
    { id: crypto.randomUUID(), title: 'Recepção', tracks },
    { id: crypto.randomUUID(), title: 'Encerramento', tracks: [{ ...tracks[0], id: crypto.randomUUID(), title: 'Música final' }] },
  ] } }))
  await page.goto('/evento')
  await page.getByRole('button', { name: 'Ver músicas · Playlist da festa' }).click()
  const dialog = page.getByRole('dialog', { name: 'Playlist da festa', exact: true })
  const reception = dialog.getByRole('tab', { name: 'Recepção' })
  const closing = dialog.getByRole('tab', { name: 'Encerramento' })
  await expect(reception).toHaveAttribute('aria-selected', 'true')
  await expect(reception).toHaveCSS('border-top-left-radius', '999px')
  await expect(dialog.getByRole('listitem')).toHaveCount(10)
  await dialog.getByRole('button', { name: 'Próxima' }).click()
  await expect(dialog.getByRole('status')).toHaveText('Página 2 de 2')
  await expect(dialog.locator('.event-track-list strong')).toHaveText(['Faixa 11', 'Faixa 12'])
  await expect(dialog.locator('.event-track-list p')).toHaveText(['Artista fictício', 'Artista fictício'])
  if (hasTouch) await closing.tap()
  else { await reception.focus(); await page.keyboard.press('ArrowRight'); await expect(closing).toBeFocused() }
  await expect(dialog.getByRole('tabpanel', { name: 'Encerramento' })).toBeVisible()
  await expect(dialog.locator('.event-track-list strong')).toHaveText(['Música final'])
  await reception.click()
  await expect(dialog.getByRole('status')).toHaveText('Página 1 de 2')
  await expect(dialog.getByRole('listitem')).toHaveCount(10)
  expect(await dialog.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(await dialog.evaluate(element => element.clientWidth))
  await dialog.locator('.event-dialog-content').evaluate(element => { element.scrollTop = element.scrollHeight })
  await expect(dialog.getByRole('button', { name: 'Fechar Playlist da festa' })).toBeInViewport()
})

test('fits published Home content to mobile and falls back when the cover fails', async ({ page }) => {
  const id = crypto.randomUUID()
  const alt = 'Ilustração fictícia de homologação'
  let welcome = 'Bem-vindos à demonstração do casamento'
  let available = true
  let resumeCover!: () => void
  const delayedCover = new Promise<void>(resolve => { resumeCover = resolve })
  await page.route('**' + CONTENT_API, route => route.fulfill({ json: { home: {
    headline: '', welcome, introduction: '', hero: { id, alt, width: 480, height: 320 },
  } } }))
  await page.route('**' + HOME_MEDIA_API + '/' + id, async route => {
    await delayedCover
    return available ? route.fulfill({ contentType: 'image/png', body: Buffer.from(abstractImage(1)) })
      : route.fulfill({ status: 404 })
  })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  const photo = page.getByRole('img', { name: alt })
  const welcomeTitle = page.getByRole('heading', { name: welcome })
  await expect(welcomeTitle).toBeVisible()
  await expect(photo).toHaveAttribute('data-ready', 'false')
  await expect(page.locator('.hero-art img[src="/visual/floral-960.webp"]')).toBeVisible()
  resumeCover()
  await expect(photo).toHaveAttribute('data-ready', 'true')
  await expect(photo).toHaveAttribute('width', '480')
  await expect(photo).toHaveCSS('object-fit', 'cover')
  for (const [width, height] of [[320, 780], [390, 844], [768, 1024], [1440, 900]]) {
    await page.setViewportSize({ width, height })
    await expect(photo).toBeVisible()
    await page.evaluate(() => window.scrollTo(0, 0))
    const bounds = (await photo.boundingBox())!
    expect(bounds).toEqual({ x: 0, y: 0, width, height })
    expect((await page.getByRole('banner').boundingBox())?.y).toBe(bounds.y)
    expect((await welcomeTitle.boundingBox())?.y).toBeGreaterThanOrEqual(height)
    await expect(page.getByRole('heading', { name: 'Luzia e Marcio' })).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  welcome = 'Fictício'.repeat(8)
  await page.setViewportSize({ width: 320, height: 780 })
  await page.reload()
  const longTitle = page.getByRole('heading', { name: welcome })
  await expect(longTitle).toHaveCSS('overflow-wrap', 'anywhere')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  available = false
  const missing = page.waitForResponse(response => response.url().endsWith(HOME_MEDIA_API + '/' + id) && response.status() === 404)
  await page.reload()
  await missing
  await expect(page.locator('.hero-art img[src="/visual/floral-960.webp"]')).toBeVisible()
  await expect(photo).toHaveCount(0)
})
