import { expect, test, type Page } from '@playwright/test'
import { createToken } from '../worker/public/rsvp/security'
import { fixture } from './rsvp-fixtures'

async function openLink(page: Page, token: string, legacy = false) {
  await page.goto('/')
  // Don't include the synthetic credential in named Playwright actions or assertions.
  await page.evaluate(path => location.assign(path), legacy ? `/convite/${token}` : `/convite#${token}`)
  await expect(page.getByRole('heading', { name: 'Meu convite', level: 1 })).toBeVisible()
  await expect(new URL(page.url()).pathname === '/convite' && !new URL(page.url()).hash).toBe(true)
}

test('reads, responds, reloads and manages a companion with the public layout', async ({ page, hasTouch }, info) => {
  const data = fixture(info.project.name)
  const isMobile = info.project.name === 'android' || info.project.name === 'ios'
  const widths = isMobile ? [320, 375, 390, 844] : [320, 375, 390, 768, 1280]
  await page.setViewportSize({ width: widths[0], height: 780 })
  const remoteRequests: string[] = []
  let exposedCredential = false
  page.on('console', message => { exposedCredential ||= message.text().includes(data.token) })
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.origin !== 'http://127.0.0.1:4173') remoteRequests.push(url.origin)
    exposedCredential ||= (request.headers().referer ?? '').includes(data.token)
  })
  await openLink(page, data.token, info.project.name === 'webkit')
  await expect(page.getByRole('heading', { name: data.groupName })).toBeVisible()
  expect(await page.evaluate(token => Object.values(sessionStorage).includes(token) || Object.values(localStorage).includes(token), data.token)).toBe(false)
  expect(await page.evaluate(() => document.cookie.includes('rsvp_session'))).toBe(false)

  for (const width of widths) {
    await page.setViewportSize({ width, height: width === 844 ? 390 : 780 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  await page.setViewportSize({ width: 390, height: 780 })

  const person = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Pessoa fictícia A' }) })
  const choice = person.getByRole('combobox', { name: 'Resposta de Pessoa fictícia A' })
  const saveResponse = person.getByRole('button', { name: 'Salvar resposta' })
  await expect(person.getByRole('textbox')).toHaveCount(0)
  await choice.selectOption('CONFIRMED')
  if (hasTouch) await saveResponse.tap()
  else {
    await choice.focus()
    await page.keyboard.press('Tab')
    await expect(saveResponse).toBeFocused()
    await page.keyboard.press('Enter')
  }
  await expect(page.getByRole('status')).toHaveText('Resposta salva.')
  await page.reload()
  await expect(person.locator('strong')).toHaveText('Confirmado')
  await expect(person.getByRole('combobox')).toHaveValue('CONFIRMED')

  const input = page.getByLabel('Nome do novo acompanhante')
  const add = page.getByRole('button', { name: 'Adicionar acompanhante' })
  await input.fill('   ')
  if (hasTouch) await add.tap()
  else await add.click()
  await expect(page.getByRole('alert')).toContainText('Confira os campos')
  await input.fill('Acompanhante fictício novo')
  if (hasTouch) await add.tap()
  else await add.click()
  const companion = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Acompanhante fictício novo' }) })
  await companion.getByLabel('Nome do acompanhante').fill('Acompanhante fictício revisado')
  const saveCompanion = companion.getByRole('button', { name: 'Salvar acompanhante' })
  if (hasTouch) await saveCompanion.tap()
  else await saveCompanion.click()
  await expect(page.getByRole('heading', { name: 'Acompanhante fictício revisado' })).toBeVisible()
  const revised = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Acompanhante fictício revisado' }) })
  const remove = revised.getByRole('button', { name: 'Remover acompanhante' })
  if (hasTouch) await remove.tap()
  else await remove.click()
  await expect(page.getByLabel('Nome do novo acompanhante')).toBeVisible()
  await page.getByRole('button', { name: 'Sair do convite' }).click()
  await expect(page.getByText(/Abra o link individual enviado pelos noivos/)).toBeVisible()
  await page.reload()
  await expect(page.getByText(/Abra o link individual enviado pelos noivos/)).toBeVisible()
  expect(remoteRequests).toEqual([])
  expect(exposedCredential, 'no original credential in console or referrers').toBe(false)
})

test('keeps closed invitations read-only and recovers from an unusable link', async ({ page }) => {
  await openLink(page, createToken())
  await expect(page.getByRole('alert')).toContainText('Convite indisponível')
  await expect(page.getByRole('main').getByRole('list')).toHaveCount(0)
  await openLink(page, fixture('closed').token)
  await expect(page.getByText('Somente leitura.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Pessoa fictícia A' })).toBeVisible()
  await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(0)
  await expect(page.getByRole('main').getByRole('combobox')).toHaveCount(0)
  await expect(page.getByRole('main').getByRole('button')).toHaveCount(1)
})
