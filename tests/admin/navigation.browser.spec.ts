import { expect, test } from '@playwright/test'
import { ACCESS_ASSERTION_HEADER, ADMIN_API, type AdminSummary } from '../../shared/admin'
import { fixture, runtime } from './helpers'

const pages = [
  { path: '/resumo', label: 'Resumo', requests: [/^\/summary$/] },
  { path: '/conteudo', label: 'Conteúdo do site', requests: [/^\/events$/, /^\/content(?:\/|$)/] },
  { path: '/convidados', label: 'Convidados', requests: [/^\/events$/, /^\/invitations$/] },
  { path: '/presentes', label: 'Presentes', requests: [/^\/events$/, /^\/gifts(?:\/|$)/] },
  { path: '/mural', label: 'Mural', requests: [/^\/events$/, /^\/gifts\/messages$/] },
  { path: '/galeria', label: 'Galeria', requests: [/^\/events$/, /^\/gallery(?:\/|$)/] },
  { path: '/games', label: 'Games', requests: [/^\/events$/, /^\/content\/selection$/, /^\/games\//] },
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
      await expect(page).toHaveTitle(item.label + ' | Administração do casamento')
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

test('reveals the mobile navigation by keyboard and preserves modified link activation', async ({ page }) => {
  const { origin, credentials } = runtime()
  await page.route(url => url.origin === origin, route => route.continue({
    headers: { ...route.request().headers(), [ACCESS_ASSERTION_HEADER]: credentials.valid },
  }))
  const nav = page.getByRole('navigation', { name: 'Administração' })
  const logout = nav.getByRole('link', { name: 'Sair' })
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto(origin + '/resumo')
    await expect(nav.getByRole('link', { name: 'Resumo' })).toHaveAttribute('aria-current', 'page')
    expect(await nav.evaluate(node => node.scrollLeft)).toBe(0)
    await expect(nav).toHaveCSS('background-attachment', 'local, local, scroll, scroll')
    await page.keyboard.press('Tab')
    await expect(page.getByRole('link', { name: 'Pular para o painel' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('main')).toBeFocused()
    await page.getByRole('link', { name: 'Pular para o painel' }).focus()
    for (const label of [...pages.map(item => item.label), 'Sair']) {
      await page.keyboard.press('Tab')
      const link = nav.getByRole('link', { name: label, exact: true })
      await expect(link).toBeFocused()
      expect(await link.evaluate(node => {
        const parent = node.closest('nav')!
        const box = node.getBoundingClientRect()
        const bounds = parent.getBoundingClientRect()
        return box.height >= 44 && box.left >= bounds.left - 1 && box.right <= bounds.right + 1
      })).toBe(true)
    }
    await expect(logout).toHaveCSS('outline-width', '3px')
    expect(await nav.evaluate(node => node.scrollLeft)).toBeGreaterThan(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)

    await page.goto(origin + '/galeria')
    await expect(nav.getByRole('link', { name: 'Galeria' })).toHaveAttribute('aria-current', 'page')
    await expect.poll(() => nav.evaluate(node => node.scrollLeft)).toBeGreaterThan(0)
    const nativeModifier = await nav.getByRole('link', { name: 'Resumo' }).evaluate(link => {
      let allowed = false
      document.addEventListener('click', event => {
        allowed = !event.defaultPrevented
        event.preventDefault()
      }, { once: true })
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }))
      return allowed
    })
    expect(nativeModifier).toBe(true)
    await expect(page).toHaveURL(origin + '/galeria')
    await page.setViewportSize({ width: 1440, height: 900 })
    await nav.evaluate(element => { element.scrollLeft = 0 })
    await page.setViewportSize({ width, height: 844 })
    await expect.poll(() => nav.evaluate(node => node.scrollLeft)).toBeGreaterThan(0)
  }
})

test('keeps unsaved Mural edits and the selected subpage when leaving is canceled', async ({ page }, info) => {
  const { origin, credentials } = runtime()
  await page.route(url => url.origin === origin, route => route.continue({
    headers: { ...route.request().headers(), [ACCESS_ASSERTION_HEADER]: credentials.valid },
  }))
  await page.goto(origin + '/resumo')
  const nav = page.getByRole('navigation', { name: 'Administração' })
  await nav.getByRole('link', { name: 'Mural' }).click()
  await page.getByRole('link', { name: 'Apresentação do mural' }).click()
  const presentation = origin + '/mural?tab=apresentacao'
  const picker = page.getByLabel('Evento do mural')
  await picker.selectOption(fixture(info.project.name).eventId)
  const layout = page.getByLabel('Estilo de apresentação')
  const previous = await layout.inputValue()
  const edited = previous === 'QUOTES' ? 'CARDS' : 'QUOTES'
  await layout.selectOption(edited)
  const respond = (allow: boolean) => page.once('dialog', async dialog => {
    expect(dialog.message()).toBe('Descartar alterações sem salvar?')
    if (allow) await dialog.accept()
    else await dialog.dismiss()
  })
  respond(false)
  await nav.getByRole('link', { name: 'Galeria' }).click()
  await expect(page).toHaveURL(presentation)
  await expect(layout).toHaveValue(edited)

  // Skip the previous Mural subtab to exercise the shared route guard.
  const historyPrompt = page.waitForEvent('dialog')
  respond(false)
  await page.evaluate(() => window.history.go(-2))
  await historyPrompt
  await expect(page).toHaveURL(presentation)
  await expect(layout).toHaveValue(edited)
  respond(true)
  await nav.getByRole('link', { name: 'Resumo' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await page.goBack({ waitUntil: 'commit' })
  await expect(page).toHaveURL(presentation)
  await picker.selectOption(fixture(info.project.name).eventId)
  await expect(layout).toHaveValue(previous)
})

test('navigates to Access logout by keyboard or touch and denies the return after session loss', async ({ page, hasTouch }) => {
  const { origin, credentials } = runtime()
  let authorized = true
  await page.route(url => url.origin === origin, async route => {
    if (new URL(route.request().url()).pathname === '/cdn-cgi/access/logout') {
      authorized = false
      return route.fulfill({ status: 200, contentType: 'text/plain', body: 'Sessão fictícia encerrada' })
    }
    const headers = { ...route.request().headers() }
    if (authorized) headers[ACCESS_ASSERTION_HEADER] = credentials.valid
    await route.continue({ headers })
  })
  for (const width of [320, 390]) {
    authorized = true
    await page.setViewportSize({ width, height: 844 })
    await page.goto(origin + '/resumo')
    await expect(page.getByRole('region', { name: 'Resumo RSVP' }).locator('.guest-metric-value')).toHaveCount(5)
    await page.evaluate(() => window.addEventListener('pagehide', () => {
      const shell = document.querySelector<HTMLElement>('.admin-shell')
      sessionStorage.setItem('private-shell-hidden', String(!shell || shell.hidden && getComputedStyle(shell).display === 'none'))
    }, { once: true }))
    const link = page.getByRole('link', { name: 'Sair', exact: true })
    const request = page.waitForRequest(origin + '/cdn-cgi/access/logout')
    if (hasTouch) {
      await link.scrollIntoViewIfNeeded()
      await link.tap()
    } else {
      await link.focus()
      await page.keyboard.press('Enter')
    }
    expect((await request).method()).toBe('GET')
    await expect(page).toHaveURL(origin + '/cdn-cgi/access/logout')
    expect(await page.evaluate(() => sessionStorage.getItem('private-shell-hidden'))).toBe('true')
    const denied = page.waitForResponse(response => response.url() === origin + '/resumo' && response.status() === 403)
    await page.goBack({ waitUntil: 'commit' })
    expect((await denied).headers()['cache-control']).toBe('private, no-store')
    await expect(page.getByRole('heading', { name: 'Resumo RSVP' })).toHaveCount(0)
    await expect(page.getByRole('navigation', { name: 'Administração' })).toHaveCount(0)
  }
})

test('renders empty totals, loading and a summary failure without stale values', async ({ page }) => {
  const { origin, credentials } = runtime()
  await page.route(url => url.origin === origin, route => route.continue({
    headers: { ...route.request().headers(), [ACCESS_ASSERTION_HEADER]: credentials.valid },
  }))
  const empty: AdminSummary = { invitations: 0, nominal: 0, additionalSlots: 0, pendingNominal: 0,
    availableAdditionalSlots: 0, declined: 0, pending: 0, confirmed: 0, confirmedNominal: 0, confirmedAdditional: 0 }
  let release!: () => void
  const loading = new Promise<void>(resolve => { release = resolve })
  await page.route(origin + ADMIN_API + '/summary', async route => {
    await loading
    await route.fulfill({ json: empty })
  }, { times: 1 })
  await page.goto(origin + '/resumo')
  const summary = page.getByRole('region', { name: 'Resumo RSVP' })
  await expect(summary.getByRole('status')).toHaveText('Carregando…')
  release()
  await expect(summary.locator('dl dt')).toHaveText(['Convidados', 'Acompanhantes', 'A confirmar', 'Rejeitados', 'Confirmados'])
  await expect(summary.locator('.guest-metric-value')).toHaveText(['0', '0', '0', '0', '0'])
  await expect(summary.locator('.guest-metric-detail')).toHaveText(['0 vagas de acompanhante a preencher', 'Nominais 0 · Acompanhantes 0'])
  const metrics = summary.locator('.guest-metrics')
  for (const [width, columns] of [[320, 2], [390, 2], [768, 3], [1440, 5]]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(() => metrics.evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length)).toBe(columns)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  await page.route(origin + ADMIN_API + '/summary', route => route.fulfill({ status: 503, json: {} }))
  await page.reload()
  await expect(summary.getByRole('alert')).toBeVisible()
  await expect(summary.locator('dl dd')).toHaveCount(0)
})
