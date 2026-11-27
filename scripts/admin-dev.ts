import { chromium } from '@playwright/test'
import { defaultState } from './rsvp-fixtures.ts'
import { localAdmin, migrateLocal, signedBrowser } from './admin-local.ts'

migrateLocal(defaultState)
const admin = await localAdmin(defaultState, 5174)
try {
  const smoke = process.argv.includes('--smoke')
  const browser = await chromium.launch({ headless: smoke })
  try {
    const context = await browser.newContext()
    await signedBrowser(context, admin.origin, await admin.issue())
    const page = await context.newPage()
    await page.goto(admin.origin + '/resumo')
    await page.getByText('Sessão administrativa autenticada').waitFor()
    if (!smoke && process.argv.includes('--dual')) {
      const other = await browser.newContext()
      await signedBrowser(other, admin.origin, await admin.issue({ sub: 'operador-sintetico-B', email: admin.accounts[1] }))
      await (await other.newPage()).goto(admin.origin + '/resumo')
    }
    if (smoke) {
      console.log('Worker e painel locais verificados com JWT assinado.')
    } else {
      console.log(`Painel sintético aberto em ${admin.origin}. Feche o navegador para parar o Worker local.`)
      if (browser.isConnected()) await new Promise<void>(done => browser.once('disconnected', () => done()))
    }
  } finally { if (browser.isConnected()) await browser.close() }
} finally { await admin.stop() }
