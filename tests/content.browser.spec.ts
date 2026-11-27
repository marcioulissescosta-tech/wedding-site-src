import { expect, test } from '@playwright/test'
import { INVITED_CONTENT_API } from '../shared/siteContent'
import { syntheticStory } from '../scripts/site-content-fixtures'
import { openFixture } from './rsvp-fixtures'

test('renders the published story and pending facts, then presents ordered FAQ and safe links on small screens', async ({ page, hasTouch }) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await openFixture(page)
  await page.goto('/nossa-historia')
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
  await page.goto('/hospedagem')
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
