import { expect, test } from '@playwright/test'
import { ACCESS_ASSERTION_HEADER } from '../../shared/admin'
import { runtime } from './helpers'

const pages = [
  { path: '/resumo', label: 'Resumo', requests: [/^\/summary$/] },
  { path: '/conteudo', label: 'Conteúdo do site', requests: [/^\/events$/, /^\/content(?:\/|$)/] },
  { path: '/convidados', label: 'Convidados', requests: [/^\/events$/, /^\/invitations$/] },
  { path: '/presentes', label: 'Presentes', requests: [/^\/events$/, /^\/gifts(?:\/|$)/] },
  { path: '/mural', label: 'Mural', requests: [/^\/events$/, /^\/gifts\/messages$/] },
  { path: '/galeria', label: 'Galeria', requests: [/^\/events$/, /^\/gallery(?:\/|$)/] },
]

test('loads one protected section per URL with accessible navigation and browser history', async ({ page, hasTouch }) => {
  const { origin, credentials } = runtime()
  await page.route(url => url.origin === origin, route => route.continue({
    headers: { ...route.request().headers(), [ACCESS_ASSERTION_HEADER]: credentials.valid },
  }))
  const apiReads: string[] = []
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.origin === origin && url.pathname.startsWith('/api/admin/')) apiReads.push(url.pathname.slice('/api/admin'.length))
  })
  const nav = page.getByRole('navigation', { name: 'Administração' })
  const context = page.locator('.admin-context')
  const heading = page.getByRole('heading', { level: 1 })
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto(origin)
  await expect(page).toHaveURL(origin + '/resumo')
  await expect(context).toHaveText('Administração / Resumo')
  await expect(nav.getByRole('link')).toHaveText([...pages.map(item => item.label), 'Sair'])
  await expect(nav.getByRole('link', { name: 'Sair' })).toHaveAttribute('href', '/cdn-cgi/access/logout')
  await expect(page.getByRole('heading', { name: 'Resumo RSVP' })).toBeVisible()
  await expect.poll(() => apiReads).toEqual(['/summary'])
  await expect(page.getByRole('region', { name: 'Convites e grupos' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Catálogo de presentes' })).toHaveCount(0)
  const guests = nav.getByRole('link', { name: 'Convidados', exact: true })
  if (hasTouch) await guests.tap()
  else { await guests.focus(); await page.keyboard.press('Enter') }
  await expect(heading).toBeFocused()
  await expect(heading).toHaveText('Convidados')
  await expect(guests).toHaveAttribute('aria-current', 'page')
  const guestTabs = page.getByRole('navigation', { name: 'Subáreas de Convidados' })
  await guestTabs.getByRole('link', { name: 'RSVP e participantes' }).click()
  const participants = page.getByRole('region', { name: 'RSVP individual — participantes' })
  await expect(participants.locator('tbody tr').first()).toBeVisible()
  await expect(page.getByLabel('Grupo para consultar')).toHaveCount(0)
  const exportResponses = page.getByRole('button', { name: 'Exportar Respostas' })
  if (hasTouch) await exportResponses.tap()
  else await exportResponses.click()
  await expect(page.getByRole('dialog', { name: 'Exportar respostas?' })).toBeVisible()
  await page.goBack()
  await expect(guestTabs.getByRole('link', { name: 'Grupos e convites' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.goBack()
  await expect(heading).toHaveText('Resumo')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.goForward()
  await expect(heading).toHaveText('Convidados')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(guestTabs.getByRole('link', { name: 'Auditoria' })).toBeVisible()
  expect(apiReads).not.toContain('/audit')

  for (const item of pages) {
    for (const open of [() => page.goto(origin + item.path), () => page.reload()]) {
      apiReads.length = 0
      const response = await open()
      expect(response?.status()).toBe(200)
      await expect(heading).toHaveText(item.label)
      await expect(context).toHaveText('Administração / ' + item.label)
      await expect(nav.locator('[aria-current=page]')).toHaveText(item.label)
      await expect.poll(() => apiReads.length).toBeGreaterThan(0)
      await page.waitForLoadState('networkidle')
      expect(apiReads.every(path => item.requests.some(pattern => pattern.test(path)))).toBe(true)
      expect(apiReads.filter(path => path === '/events').length).toBeLessThanOrEqual(1)
    }
  }
  const viewports = [
    { width: 320, height: 780 },
    { width: 375, height: 780 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1280, height: 780 },
    { width: 1440, height: 900 },
  ]
  const sidebar = page.locator('.admin-sidebar')
  for (const viewport of viewports) {
    const { width } = viewport
    await page.setViewportSize(viewport)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    if (width > 850) {
      await expect(sidebar).toHaveCSS('width', '244px')
    } else {
      await expect.poll(() => width <= 540
        ? nav.evaluate(node => node.scrollWidth > node.clientWidth)
        : sidebar.evaluate(node => node.scrollWidth > node.clientWidth)).toBe(true)
    }
  }
  const logout = page.waitForRequest(origin + '/cdn-cgi/access/logout')
  await nav.getByRole('link', { name: 'Sair' }).click()
  await expect(page).toHaveURL(origin + '/cdn-cgi/access/logout')
  expect((await logout).method()).toBe('GET')
  await expect(page.getByRole('navigation', { name: 'Administração' })).toHaveCount(0)
})
