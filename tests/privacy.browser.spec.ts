import { randomBytes } from 'node:crypto'
import { expect, test, type Locator } from '@playwright/test'
import { GUEST_WITHDRAW } from '../shared/guestPhotos'
import { REVOKE_API, REVOKE_PROTECTION_API } from '../shared/messages'

const absentReceipt = () => randomBytes(32).toString('hex')

test('offers distinct withdrawal forms and focuses the existing link target without a session', async ({ page, hasTouch }) => {
  expect((await page.goto('/privacidade#retirar-autorizacao'))?.status()).toBe(200)
  const message = page.getByRole('region', { name: 'Retirar autorização de um recado' })
  const anchor = message.getByRole('heading')
  await expect(anchor).toBeFocused()
  const messageField = message.getByLabel('Comprovante privado', { exact: true })
  if (hasTouch) await messageField.tap()
  else {
    // Verify keyboard traversal within the form after verifying the deep link's heading focus.
    const send = message.getByRole('button', { name: 'Retirar autorização', exact: true })
    await messageField.press('Tab')
    await expect(send).toBeFocused()
  }
  if (hasTouch) await expect(messageField).toBeFocused()
  const photo = page.getByRole('region', { name: 'Retirar autorização de uma foto' })
  const photoField = photo.getByLabel('Comprovante privado da foto')
  for (const field of [messageField, photoField]) {
    await expect(field).toBeVisible()
    await expect(field).toHaveAttribute('type', 'password')
    await expect(field).toHaveAttribute('autocomplete', 'off')
  }
  for (const [width, height] of [[320, 780], [390, 844], [768, 1024], [1440, 900]]) {
    await page.setViewportSize({ width, height })
    const [a, b] = await Promise.all([photo.boundingBox(), message.boundingBox()])
    expect(a?.y === b?.y).toBe(width > 760)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  await expect(page.getByRole('heading', { name: 'Proteção de dados' })).toBeVisible()
  await expect(page.getByText(/até três meses de calendário/)).toBeVisible()
  expect((await page.request.get('/api/gifts/mural')).status()).toBe(404)
})

test('handles malformed and unknown receipts and denied protection without exposing records', async ({ page, hasTouch }) => {
  await page.goto('/privacidade')
  const message = page.getByRole('region', { name: 'Retirar autorização de um recado' })
  const photo = page.getByRole('region', { name: 'Retirar autorização de uma foto' })
  const messageField = message.getByLabel('Comprovante privado', { exact: true })
  const photoField = photo.getByLabel('Comprovante privado da foto')
  const sendMessage = message.getByRole('button', { name: 'Retirar autorização', exact: true })
  const sendPhoto = photo.getByRole('button', { name: 'Solicitar retirada da foto' })
  const activate = (control: Locator) => hasTouch ? control.tap() : control.press('Enter')
  const requests: string[] = []
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.pathname === REVOKE_API || url.pathname === GUEST_WITHDRAW) {
      expect(url.search).toBe('')
      expect(request.method()).toBe('POST')
      requests.push(url.pathname)
    }
  })

  await messageField.fill('inválido')
  await activate(sendMessage)
  await expect(message.getByRole('status')).toHaveText('Confira o comprovante de 64 caracteres.')
  expect(requests).toEqual([])
  await photoField.fill('inválido')
  await activate(sendPhoto)
  const photoResult = 'Pedido processado. Se o comprovante correspondia a uma foto, sua autorização foi retirada.'
  await expect(photo.getByRole('status')).toHaveText(photoResult)
  await photoField.fill(absentReceipt())
  await activate(sendPhoto)
  await expect(photo.getByRole('status')).toHaveText(photoResult)
  await expect(photoField).toHaveValue('')

  const protection = '**' + REVOKE_PROTECTION_API
  await page.route(protection, route => route.fulfill({ json: { mode: 'disabled' } }))
  await messageField.fill(absentReceipt())
  await activate(sendMessage)
  await expect(message.getByRole('status')).toContainText('Guarde o comprovante para tentar novamente.')
  expect(await messageField.evaluate((input: HTMLInputElement) => input.value.length)).toBe(64)
  expect(requests).toEqual([GUEST_WITHDRAW, GUEST_WITHDRAW])

  await page.unroute(protection)
  const blocked = '**' + GUEST_WITHDRAW
  await page.route(blocked, route => route.fulfill({ status: 429, json: {} }))
  await photoField.fill(absentReceipt())
  await activate(sendPhoto)
  await expect(photo.getByRole('status')).toContainText('Guarde o comprovante para tentar novamente.')
  await page.unroute(blocked)
  await activate(sendMessage)
  await expect(message.getByRole('status')).toHaveText('Pedido processado. Se o comprovante correspondia a uma autorização, ela foi retirada.')
  await expect(messageField).toHaveValue('')
  expect(requests).toEqual([GUEST_WITHDRAW, GUEST_WITHDRAW, GUEST_WITHDRAW, REVOKE_API])
  await expect(page).toHaveURL(/\/privacidade$/)
})
