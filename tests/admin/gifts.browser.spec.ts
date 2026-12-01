import { expect, test, type Locator } from '@playwright/test'
import { ACCESS_ASSERTION_HEADER } from '../../shared/admin'
import { call, fixture, runtime } from './helpers'
import { testPng } from '../../scripts/png-fixture'

test('operates the gift editor and protected image with keyboard or touch', async ({ page, hasTouch }, info) => {
  const { origin, credentials } = runtime()
  await page.route(url => url.origin === origin, route => route.continue({
    headers: { ...route.request().headers(), [ACCESS_ASSERTION_HEADER]: credentials.valid },
  }))
  const activate = (locator: Locator) => hasTouch ? locator.tap() : locator.click()
  const title = `Presente sintético ${info.project.name}`
  const reference = await call('/gifts', { method: 'POST', body: {
    eventId: fixture(info.project.name).eventId, title: `Referência ${info.project.name}`,
    description: 'Referência para ordenação acessível', sortOrder: 0, suggestedCents: 1000,
  } })
  expect(reference.status).toBe(201)
  const referenceId = ((await reference.json()) as { id: string }).id
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto(`${origin}/presentes`)
  const catalog = page.getByRole('region', { name: 'Catálogo de presentes' })
  if (info.project.name === 'admin-chromium') {
    const sameEvent = fixture(info.project.name).eventId
    for (let index = 0; index < 10; index++) {
      const draft = await call('/gifts', { method: 'POST', body: {
        eventId: sameEvent, title: `Rascunho de teste ${index}`, description: 'Fixture de paginação por descrição',
        sortOrder: index === 0 ? 0 : 1000 + index, suggestedCents: 1234,
      } })
      expect(draft.status).toBe(201)
    }
    const search = catalog.getByRole('searchbox')
    await search.fill('Fixture de paginação por descrição')
    await expect(catalog.locator('tbody tr')).toHaveCount(9)
    await catalog.getByRole('button', { name: 'Próxima', exact: true }).click()
    await expect(catalog.locator('tbody tr')).toHaveCount(1)
    await expect(catalog.getByText('10–10 de 10 registros', { exact: true })).toBeVisible()
    await search.fill('')
    await page.setViewportSize({ width: 1440, height: 900 })
    const original = catalog.getByRole('row').filter({ hasText: `Referência ${info.project.name}` })
    const moved = catalog.getByRole('row').filter({ hasText: 'Rascunho de teste 0' })
    const handle = moved.locator('[draggable=true]')
    await expect(original).toBeVisible()
    await handle.hover()
    const [response] = await Promise.all([
      page.waitForResponse(result => result.request().method() === 'PATCH' && new URL(result.url()).pathname.endsWith('/position')),
      (async () => {
        await page.mouse.down()
        await original.hover({ position: { x: 30, y: 12 } })
        await original.hover({ position: { x: 40, y: 12 } })
        await page.mouse.up()
      })(),
    ])
    expect(response.status()).toBe(204)
    await search.fill('Rascunho de teste 0')
    await expect(moved).toBeVisible()
    await search.fill('')
    await page.setViewportSize({ width: 320, height: 780 })
  }
  await activate(catalog.getByRole('button', { name: 'Novo presente' }))
  const editor = page.getByRole('dialog', { name: 'Novo presente' })
  await editor.getByLabel('Evento do presente').selectOption(fixture(info.project.name).eventId)
  await expect(editor.getByLabel('Selecionar imagem', { exact: false })).toHaveCount(0)
  await expect(editor.getByLabel('Código de simulação')).toHaveCount(0)
  await editor.getByRole('textbox', { name: 'Nome do presente' }).fill(title)
  await editor.getByRole('textbox', { name: 'Descrição' }).fill('Item fictício e simbólico')
  await editor.getByRole('textbox', { name: 'Valor fixo (R$)', exact: true }).fill('12,34')
  await activate(editor.getByRole('button', { name: 'Criar presente' }))
  await editor.getByLabel('Selecionar imagem', { exact: false }).setInputFiles({
    name: 'synthetic.png', mimeType: 'image/png', buffer: testPng(),
  })
  await expect(editor.getByRole('img', { name: 'Prévia da imagem selecionada' })).toBeVisible()
  await editor.getByLabel('Texto alternativo da imagem').fill('Imagem sintética')
  await activate(editor.getByRole('button', { name: 'Enviar imagem' }))
  const image = editor.getByRole('img', { name: 'Imagem sintética' })
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(2)
  await editor.getByLabel('Texto alternativo da imagem').fill('Imagem revisada')
  await activate(editor.getByRole('button', { name: 'Salvar texto alternativo' }))
  await expect(editor.getByRole('img', { name: 'Imagem revisada' })).toBeVisible()
  await expect(editor.getByRole('region', { name: 'Configuração Pix' }).getByLabel('Código de simulação')).toBeVisible()
  for (const width of [320, 375, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: width === 768 ? 390 : 780 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    expect(await editor.evaluate(node => node.scrollWidth)).toBeLessThanOrEqual(await editor.evaluate(node => node.clientWidth))
  }
  if (hasTouch) await activate(editor.getByRole('button', { name: 'Fechar painel' }))
  else await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
  await expect(catalog.getByRole('button', { name: 'Novo presente' })).toBeFocused()
  await catalog.getByRole('searchbox', { name: 'Buscar presente' }).fill(title)
  const row = catalog.getByRole('row').filter({ hasText: title })
  await expect(row).toContainText(/R\$\s*12,34/)
  await expect(row).toContainText('Comprados 0')
  await expect(row).toContainText('Imagem cadastrada')
  await expect(row).toContainText('Não publicado')
  await activate(catalog.getByRole('button', { name: 'Não publicados', exact: true }))
  await expect(row).toBeVisible()
  const edit = row.getByRole('button', { name: 'Editar ' + title, exact: true })
  if (hasTouch) await edit.tap()
  else { await edit.focus(); await page.keyboard.press('Enter') }
  const editing = page.getByRole('dialog', { name: 'Editar presente' })
  await expect(editing.getByRole('img', { name: 'Imagem revisada' })).toBeVisible()
  await editing.getByLabel('Posicionar', { exact: true }).selectOption('before')
  await editing.getByLabel('Presente de referência').selectOption(referenceId)
  const savePosition = editing.getByRole('button', { name: 'Atualizar ordem' })
  if (hasTouch) await savePosition.tap()
  else { await savePosition.focus(); await page.keyboard.press('Enter') }
  await expect(editing.getByText('Ordem do catálogo atualizada.', { exact: true })).toBeVisible()
  await editing.getByLabel('Nome do presente').fill('Alteração ainda não salva')
  await activate(editing.getByRole('button', { name: 'Fechar painel' }))
  const leave = page.getByRole('dialog', { name: 'Descartar alterações?' })
  await activate(leave.getByRole('button', { name: 'Cancelar' }))
  await expect(editing.getByLabel('Nome do presente')).toHaveValue('Alteração ainda não salva')
  await editing.getByLabel('Nome do presente').fill(title)
  await activate(editing.getByRole('button', { name: 'Salvar presente' }))
  await expect(editing.getByText('Presente atualizado.', { exact: true })).toBeVisible()
  const closeEditor = editing.getByRole('button', { name: 'Fechar painel' })
  await expect(closeEditor).toBeEnabled()
  if (hasTouch) await activate(closeEditor)
  else await page.keyboard.press('Escape')
  await expect(editing).toHaveCount(0)
  await expect(edit).toBeFocused()
  await expect(catalog.getByRole('searchbox')).toHaveValue(title)
  await expect(catalog.getByRole('button', { name: 'Não publicados', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await activate(catalog.getByRole('button', { name: 'Todos', exact: true }))
  await activate(edit)
  for (const action of ['Publicar presente', 'Despublicar presente', 'Excluir presente']) {
    await activate(editing.getByRole('button', { name: action, exact: true }))
    await activate(page.getByRole('dialog', { name: action + '?' }).getByRole('button', { name: 'Confirmar' }))
  }
  await expect(editing).toHaveCount(0)
  await expect(row).toHaveCount(0)
  await expect(catalog.getByRole('searchbox')).toBeFocused()
  await activate(page.getByRole('link', { name: 'Recados aos noivos' }))
  await expect(page).toHaveURL(/tab=recados$/)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Fila de moderação' })).toBeVisible()
  const filters = page.getByRole('group', { name: 'Filtrar por situação' })
  const table = page.getByRole('region', { name: 'Tabela de recados' })
  for (const width of [320, 390, 768, 860, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    for (const container of [filters, table])
      expect(await container.evaluate(node => node.scrollWidth <= node.clientWidth), String(width)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  await page.getByRole('searchbox', { name: 'Buscar recado, pessoa ou presente' }).fill('Pesquisa sem correspondência sintética')
  await expect(page.getByText('Nenhum recado para este filtro.')).toBeVisible()
  await activate(page.getByRole('button', { name: 'Contribuições identificadas' }))
  const report = page.getByRole('dialog', { name: 'Contribuições identificadas' })
  await expect(report.getByText(/O recebimento do Pix não foi confirmado/)).toBeVisible()
  await report.getByLabel('Código do presente').fill(crypto.randomUUID())
  await activate(report.getByRole('button', { name: 'Aplicar filtros' }))
  await expect(report.getByText('Nenhum registro para este filtro.')).toBeVisible()
})
