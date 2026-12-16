import jsQR from 'jsqr'
import { expect, test, type Locator } from '@playwright/test'
import { giftFixture } from './gift-fixtures'
import { fixture, openFixture } from './rsvp-fixtures'

test('opens, decodes and copies synthetic Pix with fallback and registers an independent declaration', async ({ page, hasTouch }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { async writeText() { throw new Error('fixture denied clipboard') } } }))
  const activate = (locator: Locator) => hasTouch ? locator.tap() : locator.click()
  await page.setViewportSize({ width: 320, height: 760 })
  await openFixture(page)
  await page.goto('/presentes')
  const gift = giftFixture('active')
  await expect(page.getByRole('heading', { name: gift.title })).toBeVisible()
  const open = page.getByRole('button', { name: `Ver presente ${gift.title}` })
  if (hasTouch) await open.tap()
  else { await open.focus(); await page.keyboard.press('Enter') }
  const dialog = page.getByRole('dialog', { name: gift.title, exact: true })
  const close = dialog.getByRole('button', { name: 'Fechar', exact: true })
  await expect(dialog).toBeVisible()
  await expect(close).toBeFocused()
  await open.evaluate(button => button.focus())
  await expect(close).toBeFocused()
  if (hasTouch) await close.tap()
  else await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(open).toBeFocused()
  await activate(open)
  await expect(page.getByText(/SIMULAÇÃO — NÃO REALIZAR PAGAMENTO/)).toBeVisible()
  await expect(page.getByRole('region', { name: 'Recado para os Noivos', exact: true })).toBeVisible()
  for (const width of [320, 375, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: width === 768 ? 390 : 760 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
  }
  await page.setViewportSize({ width: 390, height: 780 })
  const canvas = await page.getByRole('img', { name: 'QR de simulação' }).evaluate(element => {
    const qr = element as HTMLCanvasElement
    return { width: qr.width, height: qr.height, data: Array.from(qr.getContext('2d')!.getImageData(0, 0, qr.width, qr.height).data) }
  })
  const payload = await page.getByLabel('Texto da simulação', { exact: true }).inputValue()
  expect(jsQR(Uint8ClampedArray.from(canvas.data), canvas.width, canvas.height)?.data === payload).toBe(true)
  await activate(page.getByRole('button', { name: 'Copiar Texto da simulação', exact: true }))
  await expect(page.getByText(/Use a seleção para copiar manualmente/)).toBeVisible()
  await expect(page.getByLabel('Texto da simulação', { exact: true })).toBeFocused()
  await page.getByLabel('Informar meu nome').check()
  await page.getByLabel('Seu nome', { exact: true }).fill('Remetente fictício')
  const submit = page.getByRole('button', { name: 'Registrar declaração' })
  if (hasTouch) await submit.tap()
  else { await submit.focus(); await page.keyboard.press('Enter') }
  await expect(page.getByText('Declaração registrada.', { exact: true })).toBeVisible()
  await expect(page.getByText(/O recebimento do Pix não foi confirmado/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Registrar outra declaração' })).toBeVisible()
  await activate(close)
  await expect(open).toBeFocused()
  await activate(open)
  await expect(dialog.getByText('Declaração registrada.', { exact: true })).toHaveCount(0)
})

test('reuses the invitation in the same tab and offers explicit recovery for an unavailable session', async ({ page }) => {
  const invitation = fixture('active')
  await page.goto(`/convite#${invitation.token}`)
  await expect(page.getByRole('heading', { name: invitation.groupName })).toBeVisible()
  const openGift = async () => {
    await page.goto('/presentes')
    await page.getByRole('button', { name: `Ver presente ${giftFixture('active').title}` }).click()
    await expect(page.getByLabel('Usar meu convite')).toBeChecked()
    await page.getByRole('button', { name: 'Carregar participantes do meu grupo' }).click()
  }
  await openGift()
  const people = page.getByLabel('Remetente do grupo')
  await expect(people.getByRole('option')).toHaveCount(invitation.guests.length + 1)
  await people.selectOption(invitation.guests[0].id)
  await page.getByRole('button', { name: 'Registrar declaração' }).click()
  await expect(page.getByText('Declaração registrada.', { exact: true })).toBeVisible()

  await page.evaluate(() => sessionStorage.setItem('rsvp-session-context', crypto.randomUUID()))
  await page.goto('/presentes')
  await expect(page.getByRole('heading', { name: 'Acesso por convite' })).toBeVisible()
  await expect(page.getByLabel('Seu nome', { exact: true })).toHaveCount(0)
  await page.goto(`/convite#${invitation.token}`)
  await expect(page).toHaveURL(/\/presentes$/)
  await openGift()
  await expect(page.getByLabel('Remetente do grupo')).toBeVisible()
})
