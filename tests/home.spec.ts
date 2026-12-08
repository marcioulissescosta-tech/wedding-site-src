import { expect, test } from '@playwright/test'
import { fixture, openFixture } from './rsvp-fixtures'
import { INVITED_CONTENT_API } from '../shared/siteContent'
import { games } from '../shared/games'

const pages = [
  ['/', 'Luzia e Marcio'],
  ['/historia', 'Nossa história'],
  ['/evento', 'O evento'],
  ['/galeria', 'Nosso álbum de recordações'],
  ['/enviar-fotos', 'Enviar fotos'],
  ['/presentes', 'Presentes'],
  ['/mural', 'Mural de carinho'],
  ['/games', 'Games'],
  ['/privacidade', 'Privacidade'],
  ['/convite', 'Meu Convite'],
] as const

for (const [width, height] of [[320, 640], [375, 667], [390, 844], [844, 390], [768, 1024], [1280, 800]]) {
  test(`keeps public pages usable at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })

    await openFixture(page)
    for (const [path, heading] of pages) {
      const response = await page.goto(path)
      expect(response?.status()).toBe(200)
      await expect(page.getByRole('banner')).toBeVisible()
      await expect(page.getByRole('contentinfo')).toBeVisible()
      const main = page.getByRole('main')
      await expect(main.getByRole('heading', { level: 1 })).toHaveCount(1)
      await expect(main.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(width)
    }
  })
}

test('connects the home, public navigation, FAQ and footer with native links', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  await expect(page).toHaveTitle('Luzia e Marcio | Nosso casamento')
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Luzia e Marcio | Nosso casamento')
  await expect(page.getByText('Mensagem de boas-vindas provisória')).toBeVisible()
  const menu = page.getByRole('navigation', { name: 'Principal' })
  await expect(menu.getByRole('link')).toHaveText(['Início', 'Nossa história', 'O evento', 'Galeria', 'Presentes', 'Mural', 'Games', 'Meu Convite'])
  await expect(page.locator('.overview-grid strong')).toHaveText(['Nossa história', 'O evento', 'Nosso álbum'])
  const cards = page.locator('.overview-grid')
  await expect(cards.locator('span[aria-hidden=true]')).toHaveText(['01 / Conheça', '02 / Planeje', '03 / Recorde'])
  await expect(cards.getByRole('link', { name: /^Nossa história / })).toHaveAttribute('href', '/historia')
  await expect(cards.getByRole('link', { name: /^O evento / })).toHaveAttribute('href', '/evento')
  await expect(cards.getByRole('link', { name: /^Nosso álbum / })).toHaveAttribute('href', '/galeria')
  const cover = page.getByRole('region', { name: 'Luzia e Marcio' })
  await expect(cover.getByRole('link', { name: 'Abrir meu convite' })).toHaveAttribute('href', '/convite')
  await cover.getByRole('link', { name: 'Conhecer o evento' }).click()
  await expect(page).toHaveURL(/\/convite\?destino=%2Fevento$/)
  await expect(page.getByRole('heading', { name: 'Acesso por convite' })).toBeVisible()
  await expect(page.getByText('Para acessar “O evento”, informe o código do seu convite.')).toBeVisible()
  await page.goto('/hospedagem')
  await expect(page).toHaveURL(/\/convite\?destino=%2Fevento%23hospedagem$/)
  await page.goto(`/convite#${fixture('active').token}`)
  await expect(page).toHaveURL(/\/evento#hospedagem$/)
  await expect(page).toHaveTitle('O evento | Luzia e Marcio')

  const lodging = page.getByRole('dialog', { name: 'Hospedagem', exact: true })
  await expect(lodging.getByRole('button', { name: 'Fechar hospedagem' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(lodging).not.toBeVisible()
  await expect(page.locator('#hospedagem button').first()).toBeFocused()
  await expect(page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'O evento' })).toHaveAttribute('aria-current', 'page')
  const event = page.getByRole('region', { name: 'Informações do evento' })
  await expect(event.getByText('A definir', { exact: true })).toHaveCount(3)
  await expect(event.getByRole('heading', { level: 2 })).toHaveText(['Cerimônia', 'Recepção', 'Como chegar', 'Hospedagem', 'Playlist', 'Dress-code'])
  await expect(event.getByRole('link')).toHaveCount(0)
  await page.route('**' + INVITED_CONTENT_API, route => route.fulfill({ json: { faq: {
      items: [{ question: 'Onde estão as orientações?', answer: 'Resposta fictícia para o teste de teclado.' }],
    } } }))
  await page.goto('/hospedagem')
  await expect(page).toHaveURL(/\/evento#hospedagem$/)
  await expect(lodging.getByRole('button', { name: 'Fechar hospedagem' })).toBeFocused()
  await page.keyboard.press('Escape')
  const question = page.getByText('Onde estão as orientações?', { exact: true })
  await question.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Resposta fictícia para o teste de teclado.')).toBeVisible()
  await page.getByRole('contentinfo').getByRole('link', { name: 'Privacidade' }).click()
  await expect(page.getByText(/três meses de calendário após a data efetiva/)).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Privacidade', level: 1 })).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/evento#hospedagem$/)
})

test('offers a visible skip link and a keyboard-operated mobile menu', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  const menu = page.getByRole('button', { name: 'Menu' })
  const navigation = page.getByRole('navigation', { name: 'Principal' })
  await expect(menu).toHaveAttribute('aria-expanded', 'false')
  await expect(navigation).toBeHidden()

  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Pular para o conteúdo' })
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()
  await expect(skip).toHaveCSS('outline-style', 'solid')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()

  await page.goto('/')
  await expect(menu).toBeVisible()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(menu).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(menu).toHaveAttribute('aria-expanded', 'true')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await page.keyboard.press('Tab')
  await expect(navigation.getByRole('link', { name: 'Início' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(navigation).toBeHidden()
  await expect(menu).toBeFocused()
  await expect(menu).toHaveAttribute('aria-expanded', 'false')

  await menu.click()
  await navigation.getByRole('link', { name: 'Nossa história' }).click()
  await expect(page).toHaveURL(/\/convite\?destino=%2Fhistoria$/)
  await expect(page.getByRole('heading', { name: 'Acesso por convite', level: 1 })).toBeVisible()
  await expect(navigation).toBeHidden()
})

test('keeps the empty gallery usable without showing photos', async ({ page }) => {
  await openFixture(page)
  await page.route('**/api/invitations/gallery/albums?*', route => route.fulfill({ json: { items: [], hasMore: false } }))
  await page.goto('/galeria')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { name: 'Em preparação', level: 2 })).toBeVisible()
  await expect(main.locator('img, iframe')).toHaveCount(0)
  await expect(main.getByRole('button', { name: /^Abrir álbum/ })).toHaveCount(0)
  await expect(main.getByRole('link', { name: 'Enviar minhas fotos' })).toHaveAttribute('href', '/enviar-fotos')
  await expect(main.locator('input[type=file]')).toHaveCount(0)
})

test('requires a session for Games and displays the four illustrated coming-soon cards', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/games')
  await expect(page).toHaveURL(/\/convite\?destino=%2Fgames$/)
  expect((await page.request.get('/visual/games-melvin.webp')).status()).toBe(404)
  await page.goto(`/convite#${fixture('active').token}`)
  await expect(page).toHaveURL(/\/games$/)
  const menu = page.getByRole('navigation', { name: 'Principal' })
  await expect(menu.getByRole('link')).toHaveText(['Início', 'Nossa história', 'O evento', 'Galeria', 'Presentes', 'Mural', 'Games', 'Meu Convite'])
  await expect(menu.getByRole('link', { name: 'Games' })).toHaveAttribute('aria-current', 'page')
  const grid = page.getByRole('region', { name: 'Jogos' })
  await expect(grid.getByRole('heading')).toHaveText(Object.values(games).map(game => game.title))
  await expect(grid.getByText('Em breve', { exact: true })).toHaveCount(4)
  for (const button of await grid.getByRole('button').all()) await expect(button).toBeDisabled()
  await expect.poll(() => grid.locator('img').evaluateAll(images =>
    images.every(image => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0))).toBe(true)
  expect(await grid.evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length)).toBe(3)
  await page.setViewportSize({ width: 320, height: 780 })
  expect(await grid.evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length)).toBe(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})
