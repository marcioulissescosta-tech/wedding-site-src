import { expect, test } from '@playwright/test'
import { EVENT_COUNTDOWN_API } from '../shared/eventCountdown'
import { RSVP_CONTEXT_HEADER } from '../shared/rsvp'
import { openFixture } from './rsvp-fixtures'

test.use({ timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce' })

test('hides anonymous data and follows the event timezone in the shared footer', async ({ page }) => {
  const eventAt = Date.parse('2032-01-01T18:15:30-03:00')
  let authorized = false
  await page.route('**' + EVENT_COUNTDOWN_API, async route => {
    if (authorized && route.request().headers()[RSVP_CONTEXT_HEADER.toLowerCase()]) {
      await route.fulfill({ json: { eventAt, timeZone: 'America/Sao_Paulo' } })
    } else await route.continue()
  })
  const timer = page.getByRole('contentinfo').getByRole('timer', { name: 'Contagem regressiva do casamento' })
  for (const path of ['/', '/convite', '/privacidade']) {
    const document = await page.goto(path)
    expect(await document!.text()).not.toContain(String(eventAt))
    await expect(timer).toHaveCount(0)
  }
  await page.evaluate(() => sessionStorage.setItem('rsvp-session-context', crypto.randomUUID()))
  const deny = page.waitForResponse(response => response.url().endsWith(EVENT_COUNTDOWN_API))
  await page.reload()
  expect((await deny).status()).toBe(404)
  await expect(timer).toHaveCount(0)

  authorized = true
  await page.clock.install({ time: new Date('2032-01-01T02:58:45Z') })
  await openFixture(page)
  await expect(timer).toContainText('segundos')
  await expect(timer).toHaveAttribute('aria-live', 'off')
  for (const path of ['/privacidade', '/evento', '/']) {
    await page.goto(path)
    await expect(timer).toContainText('18 horas')
  }
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 760 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  await page.clock.setSystemTime(new Date('2032-01-01T03:00:00Z'))
  await page.clock.runFor(1000)
  await expect(timer).toHaveText('É hoje!')
  await page.clock.setSystemTime(new Date('2032-01-02T02:59:57Z'))
  await page.clock.runFor(1000)
  await expect(timer).toHaveText('É hoje!')
  await page.clock.setSystemTime(new Date('2032-01-02T03:00:00Z'))
  await page.clock.runFor(1000)
  await expect(timer).toHaveCount(0)
})

test('clears the footer at logout and rechecks an idle or restored tab', async ({ page }) => {
  await page.clock.install()
  let allowed = true
  let calls = 0
  await page.route('**' + EVENT_COUNTDOWN_API, async route => {
    calls++
    if (allowed) await route.fulfill({ json: { eventAt: Date.now() + 1_209_600_000, timeZone: 'UTC' } })
    else await route.fulfill({ status: 404, json: { error: 'invitation_unavailable' } })
  })
  await openFixture(page)
  const timer = page.getByRole('timer')
  await expect(timer).toBeVisible()
  const first = calls
  allowed = false
  await page.clock.fastForward(15_000)
  await expect(timer).toHaveCount(0)
  await expect.poll(() => calls).toBeGreaterThan(first)
  allowed = true
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
  await expect(timer).toBeVisible()
  const restore = calls
  allowed = false
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
    if (document.querySelector('.footer-countdown')) throw new Error('Private footer survived pagehide')
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
  })
  await expect.poll(() => calls).toBeGreaterThan(restore)
  await expect(timer).toHaveCount(0)
  allowed = true
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(timer).toBeVisible()
  await page.getByRole('button', { name: 'Sair do convite' }).click()
  await expect(timer).toHaveCount(0)
})
