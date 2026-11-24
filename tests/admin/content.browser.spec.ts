import { expect, test, type Locator } from '@playwright/test'
import { ACCESS_ASSERTION_HEADER } from '../../shared/admin'
import { fixture, runtime } from './helpers'

test('previews, reorders, approves and withdraws FAQ using the Access-protected editor', async ({ page, hasTouch }, info) => {
  const { origin, credentials } = runtime()
  await page.route(url => url.origin === origin, route => route.continue({
    headers: { ...route.request().headers(), [ACCESS_ASSERTION_HEADER]: credentials.valid },
  }))
  const activate = (control: Locator) => hasTouch ? control.tap() : control.click()
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto(origin + '/#conteudo-admin')
  const panel = page.getByRole('region', { name: 'Conteúdo do site' })
  await panel.getByLabel('Evento do conteúdo').selectOption(fixture(info.project.name).eventId)
  await panel.getByLabel('Seção do site').selectOption('faq')
  const add = panel.getByRole('button', { name: 'Adicionar pergunta' })
  await activate(add)
  await activate(add)
  for (const index of [1, 2]) {
    const group = panel.getByRole('group', { name: `Pergunta ${index}`, exact: true })
    await group.getByRole('textbox', { name: 'Pergunta do FAQ' }).fill(`Pergunta sintética número ${index}?`)
    await group.getByRole('textbox', { name: 'Resposta do FAQ' }).fill(`Resposta fictícia número ${index}.`)
  }
  const move = panel.getByRole('group', { name: 'Pergunta 2', exact: true }).getByRole('button', { name: 'Subir pergunta' })
  if (hasTouch) await move.tap()
  else { await move.focus(); await page.keyboard.press('Enter') }
  const publish = panel.getByRole('button', { name: 'Aprovar e publicar' })
  await expect(publish).toBeDisabled()
  await activate(panel.getByRole('button', { name: 'Salvar rascunho' }))
  await expect(panel.getByText('Rascunho disponível · revisão 1')).toBeVisible()
  await activate(panel.getByRole('button', { name: 'Pré-visualizar rascunho' }))
  const preview = panel.getByRole('region', { name: 'Prévia do rascunho' })
  await expect(preview.locator('summary')).toHaveText(['Pergunta sintética número 2?', 'Pergunta sintética número 1?'])
  await activate(publish)
  const modal = page.getByRole('dialog')
  await activate(modal.getByRole('button', { name: 'Cancelar' }))
  await expect(panel.getByText('Sem versão pública')).toBeVisible()
  await activate(publish)
  await activate(modal.getByRole('button', { name: 'Confirmar' }))
  await expect(panel.getByText(/Versão publicada 1/)).toBeVisible()
  await activate(panel.getByRole('button', { name: 'Despublicar seção' }))
  await activate(modal.getByRole('button', { name: 'Confirmar' }))
  await expect(panel.getByText('Sem versão pública')).toBeVisible()
  await expect(panel.getByText('Rascunho disponível · revisão 3')).toBeVisible()
  for (const width of [320, 375, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: width === 768 ? 390 : 780 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
})
