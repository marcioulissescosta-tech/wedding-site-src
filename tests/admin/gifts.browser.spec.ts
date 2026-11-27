import { expect, test, type Locator } from '@playwright/test'
import { ACCESS_ASSERTION_HEADER } from '../../shared/admin'
import { fixture, runtime } from './helpers'
import { testPng } from '../../scripts/png-fixture'

test('operates the gift editor and protected image with keyboard or touch', async ({ page, hasTouch }, info) => {
  const { origin, credentials } = runtime()
  await page.route(url => url.origin === origin, route => route.continue({
    headers: { ...route.request().headers(), [ACCESS_ASSERTION_HEADER]: credentials.valid },
  }))
  const activate = (locator: Locator) => hasTouch ? locator.tap() : locator.click()
  const title = `Presente sintético ${info.project.name}`
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto(`${origin}/presentes`)
  const catalog = page.getByRole('region', { name: 'Catálogo de presentes' })
  await catalog.getByLabel('Evento do presente').selectOption(fixture(info.project.name).eventId)
  await catalog.getByRole('textbox', { name: 'Título do presente' }).fill(title)
  await catalog.getByRole('textbox', { name: 'Descrição' }).fill('Item fictício e simbólico')
  await catalog.getByRole('textbox', { name: 'Valor fixo (R$)', exact: true }).fill('12,34')
  await activate(catalog.getByRole('button', { name: 'Criar presente' }))
  const disclosure = catalog.getByRole('button', { name: new RegExp(`^(Abrir|Recolher) presente ${title}$`) })
  await expect(disclosure).toContainText(/Valor R\$\s*12,34 - Ordem 0 - Comprados 0/)
  const group = catalog.locator('#' + await disclosure.getAttribute('aria-controls'))
  if (hasTouch) await disclosure.tap()
  else { await disclosure.focus(); await page.keyboard.press('Enter') }
  await expect(group.getByText('Pix não configurado', { exact: true })).toBeVisible()
  await expect(group.getByText('Item fictício e simbólico', { exact: true })).toBeVisible()
  await expect(group.getByRole('textbox')).toHaveCount(0)
  const edit = group.getByRole('button', { name: 'Editar presente', exact: true })
  await activate(edit)
  const editor = page.getByRole('dialog', { name: 'Editar presente' })
  await editor.getByLabel('Selecionar imagem', { exact: false }).setInputFiles({
    name: 'synthetic.png', mimeType: 'image/png', buffer: testPng(),
  })
  await editor.getByLabel('Texto alternativo da imagem').fill('Imagem sintética')
  await activate(editor.getByRole('button', { name: 'Enviar imagem' }))
  const image = editor.getByRole('img', { name: 'Imagem sintética' })
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(2)
  await editor.getByLabel('Texto alternativo da imagem').fill('Imagem revisada')
  await activate(editor.getByRole('button', { name: 'Salvar texto alternativo' }))
  await expect(editor.getByRole('img', { name: 'Imagem revisada' })).toBeVisible()
  await activate(editor.getByText('Configuração Pix do presente', { exact: true }))
  await expect(editor.getByRole('region', { name: 'Configuração Pix' }).getByLabel('Código de simulação')).toBeVisible()
  for (const width of [320, 375, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: width === 768 ? 390 : 780 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    expect(await editor.evaluate(node => node.scrollWidth)).toBeLessThanOrEqual(await editor.evaluate(node => node.clientWidth))
  }
  if (hasTouch) await activate(editor.getByRole('button', { name: 'Fechar edição' }))
  else await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
  await expect(edit).toBeFocused()
  await expect(group.getByRole('img', { name: 'Imagem revisada' })).toBeVisible()
  for (const action of ['Publicar presente', 'Despublicar presente', 'Excluir presente']) {
    await activate(group.getByRole('button', { name: action, exact: true }))
    await activate(page.getByRole('dialog', { name: action + '?' }).getByRole('button', { name: 'Confirmar' }))
  }
  await expect(group.getByRole('button', { name: 'Editar presente' })).toHaveCount(0)
  const report = page.getByRole('region', { name: 'Recado para os Noivos', exact: true })
  await expect(report.getByRole('heading', { name: 'Recado para os Noivos', exact: true })).toBeVisible()
  await report.getByLabel('Código do presente').fill(crypto.randomUUID())
  await activate(report.getByRole('button', { name: 'Aplicar filtros' }))
  await expect(report.getByText('Nenhum registro para este filtro.')).toBeVisible()
})
