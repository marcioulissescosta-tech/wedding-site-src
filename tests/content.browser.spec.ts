import { expect, test, type Locator } from '@playwright/test'
import { CONTENT_API, HOME_MEDIA_API, INVITED_CONTENT_API, eventExtraPath } from '../shared/siteContent'
import { abstractImage } from '../scripts/demo/image'
import { syntheticStory } from '../scripts/site-content-fixtures'
import { openFixture } from './rsvp-fixtures'

test('renders the published story and pending facts, then presents ordered FAQ and safe links on small screens', async ({ page, hasTouch }) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await openFixture(page)
  await page.goto('/historia')
  await expect(page.getByRole('heading', { name: syntheticStory.blocks[0].title })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: syntheticStory.blocks[0].title })).toBeVisible()
  await page.goto('/evento')
  await expect(page.getByText('A definir', { exact: true })).toHaveCount(2)
  await expect(page.getByRole('link', { name: /Abrir endereço no mapa/ })).toHaveCount(0)
  await page.route(`**${INVITED_CONTENT_API}`, route => route.fulfill({ json: {
    lodging: { items: [{ kind: 'TRANSPORT', title: 'Operador fictício', body: 'Orientação de demonstração para transporte.', url: 'https://example.com/' }] },
    faq: { items: [{ question: 'Primeira pergunta de teste?', answer: 'Resposta com acentuação.' }, { question: 'Segunda pergunta?', answer: 'Resposta sintética.' }] },
  } }))
  await page.goto('/evento')
  await expect(page.getByRole('heading', { name: 'Orientações de transporte' })).toBeVisible()
  const link = page.getByRole('link', { name: 'Abrir site de Operador fictício (link externo)' })
  await expect(link).toHaveAttribute('href', 'https://example.com/')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  const summary = page.getByText('Primeira pergunta de teste?', { exact: true })
  if (hasTouch) await summary.tap()
  else { await summary.focus(); await page.keyboard.press('Enter') }
  await expect(page.getByText('Resposta com acentuação.')).toBeVisible()
  await expect(page.locator('.faq summary')).toHaveText(['Primeira pergunta de teste?', 'Segunda pergunta?'])
  for (const width of [320, 375, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: width === 768 ? 390 : 780 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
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
  const playlist = page.locator('details').filter({ has: page.locator('summary').filter({ hasText: /^Playlist da festa$/ }) })
  const dress = page.locator('details').filter({ has: page.locator('summary').filter({ hasText: /^Dress-code$/ }) })
  await expect(playlist).toBeVisible()
  await expect(dress).not.toHaveAttribute('open', '')
  await expect(playlist).not.toHaveAttribute('open', '')
  expect(reads).toEqual([])
  await activate(playlist.locator('summary'))
  await expect(playlist.getByRole('alert')).toBeVisible()
  expect(reads).not.toContain(eventExtraPath('dress-code'))
  status = 200
  await activate(playlist.getByRole('button', { name: 'Tentar novamente' }))
  await expect(playlist.getByRole('listitem')).toHaveText([
    'Primeira faixa fictícia · Intérprete sintético', 'Segunda faixa fictícia · Outro intérprete sintético',
  ])
  await activate(dress.locator('summary'))
  await expect(dress.getByText('Observação ilustrativa.')).toBeVisible()
  await expect(dress.locator('li strong')).toHaveText(['Azul fictício', 'Verde fictício'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  status = 204
  await activate(playlist.locator('summary'))
  await expect(playlist.getByRole('listitem')).toHaveCount(0)
  await activate(playlist.locator('summary'))
  await expect(playlist.getByText('Conteúdo ainda não publicado.')).toBeVisible()
  await expect(dress.getByText('Azul fictício')).toBeVisible()
  await page.route('**' + eventExtraPath('dress-code'), route => route.fulfill({ json: { sections: [] } }))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(dress.getByText('Ainda não há orientações publicadas.')).toBeVisible()
  await page.reload()
  await expect(playlist).not.toHaveAttribute('open', '')
  await expect(dress).not.toHaveAttribute('open', '')
})

test('fits published Home content to mobile and falls back when the cover fails', async ({ page }) => {
  const id = crypto.randomUUID()
  const alt = 'Ilustração fictícia de homologação'
  let welcome = 'Bem-vindos à demonstração do casamento'
  let available = true
  await page.route('**' + CONTENT_API, route => route.fulfill({ json: { home: {
    headline: '', welcome, introduction: '', hero: { id, alt, width: 480, height: 320 },
  } } }))
  await page.route('**' + HOME_MEDIA_API + '/' + id, route => available
    ? route.fulfill({ contentType: 'image/png', body: Buffer.from(abstractImage(1)) })
    : route.fulfill({ status: 404 }))
  await page.goto('/')
  const photo = page.getByRole('img', { name: alt })
  const welcomeTitle = page.getByRole('heading', { name: welcome })
  await expect(welcomeTitle).toBeVisible()
  await expect(photo).toHaveAttribute('width', '480')
  await expect(photo).toHaveCSS('object-fit', 'cover')
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 780 })
    await expect(photo).toBeVisible()
    expect((await photo.boundingBox())?.width).toBe(width)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  welcome = 'Fictício'.repeat(8)
  await page.setViewportSize({ width: 320, height: 780 })
  await page.reload()
  const longTitle = page.getByRole('heading', { name: welcome })
  await expect(longTitle).toHaveCSS('overflow-wrap', 'anywhere')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  available = false
  await page.reload()
  await expect(page.locator('.hero-art img')).toHaveAttribute('src', '/visual/floral-960.webp')
  await expect(photo).toHaveCount(0)
})
