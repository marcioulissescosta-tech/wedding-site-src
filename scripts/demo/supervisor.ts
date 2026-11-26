import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { writeFileSync, unlinkSync } from 'node:fs'
import type { Browser } from '@playwright/test'
import { bindLocal, closeServer, demoContext, diagnostics, host, launchDemoBrowser, runDemoWorkers } from './runtime.ts'
import { samplePix, shortcuts } from './fixtures.ts'
import { DEMO_WARNING } from './constants.ts'

export interface DemoControl { portal: string; site: string; admin: string; key: string }
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)

export async function serveDemo(state: string, builds: string, controlPath: string, headless: boolean) {
  const workers = await runDemoWorkers(state, builds)
  const key = randomBytes(32).toString('hex')
  let browser: Browser | undefined
  let opening: Promise<void> | undefined
  let portal = ''
  let end!: () => void
  const stopped = new Promise<void>(resolve => { end = resolve })
  let ending = false
  const stop = () => { ending = true; end() }
  const html = () => `<!doctype html>
<html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Demonstração local do casamento</title>
<style>body{font:1rem/1.6 system-ui,sans-serif;margin:2rem auto;padding:0 1rem;max-width:48rem;background:#faf7ef;color:#293226}
li+li{margin-top:.45rem}code{overflow-wrap:anywhere}a{color:#334e38}</style>
<main><h1>Demonstração local do casamento</h1><p><strong>DEMONSTRAÇÃO LOCAL — DADOS FICTÍCIOS</strong></p>
<p><a href="${workers.site}">Abrir o site público</a></p>
<p>O painel abre na página Resumo em duas janelas administradoras separadas, identificadas como Operador A e Operador B. Use o menu para abrir as demais páginas. Se fechar as janelas, use <code>npm.cmd run demo:open</code>.</p>
<h2>Convites fictícios</h2><p><a href="${workers.site}/convite">Abrir o formulário de código</a></p><ul>${shortcuts(state, workers.site).map(entry => `<li><a href="${escapeHtml(entry.url)}">${escapeHtml(entry.name)}</a> · <code>${escapeHtml(entry.shortCode)}</code></li>`).join('')}</ul>
<p>Os atalhos mostram os convites iniciais. Se rotacionar um link, guarde a nova versão que o painel exibir. Se revogar um link, o atalho inicial passará a indicar indisponibilidade.</p>
<h2>Pix de teste para a aprovação em dupla</h2><p><strong>${DEMO_WARNING}</strong></p><p>Abra a configuração Pix de um presente publicado. Use o código de simulação nos dois operadores.</p><p><code>${samplePix}</code></p><p>O QR da demonstração contém apenas texto.</p></main></html>`

  const server = createServer(async (request, response) => {
    if (!portal || request.headers.host !== new URL(portal).host) { response.writeHead(403).end(); return }
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('Referrer-Policy', 'no-referrer')
    response.setHeader('X-Frame-Options', 'DENY')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
    if (request.url === '/' && request.method === 'GET') {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html())
      return
    }
    const supplied = request.headers['x-demo-control']
    if (typeof supplied !== 'string' || !/^[0-9a-f]{64}$/.test(supplied)
      || !timingSafeEqual(Buffer.from(supplied), Buffer.from(key))) { response.writeHead(403).end(); return }
    try {
      if (request.url === '/status' && request.method === 'GET')
        response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(await diagnostics(workers)))
      else if (request.url === '/stop' && request.method === 'POST') { response.writeHead(204).end(); stop() }
      else if (request.url === '/open' && request.method === 'POST') { await open(); response.writeHead(204).end() }
      else response.writeHead(404).end()
    } catch { response.writeHead(503).end() }
  })

  function open() {
    if (ending) return Promise.reject(new Error('A demonstração está encerrando.'))
    opening ??= (async () => {
      if (browser?.isConnected()) await browser.close()
      browser = await launchDemoBrowser(headless)
      const publicPage = await (await demoContext(browser, workers, portal)).newPage()
      await publicPage.goto(portal)
      const sitePage = await publicPage.context().newPage()
      await sitePage.goto(workers.site)
      for (const identity of [0, 1] as const) {
        const context = await demoContext(browser, workers, portal, identity)
        const page = await context.newPage()
        await page.goto(workers.admin.origin + '/resumo')
        await page.getByText('Sessão administrativa autenticada').waitFor({ timeout: 15_000 })
      }
    })().finally(() => { opening = undefined })
    return opening
  }

  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  try {
    portal = `http://${host}:${await bindLocal(server)}`
    const check = await diagnostics(workers)
    if (!Object.values(check).every(Boolean)) throw new Error('Diagnóstico local falhou; verifique a migration e o estado da demonstração.')
    if (!ending) await open()
    const control: DemoControl = { portal, site: workers.site, admin: workers.admin.origin, key }
    writeFileSync(controlPath, JSON.stringify(control), { mode: 0o600, flag: 'wx' })
    console.log('Pronto para homologação local')
    console.log(`Roteiro ${portal}\nSite ${workers.site}\nPainel ${workers.admin.origin}/resumo`)
    console.log('Use as janelas abertas. Para encerrar, pressione Ctrl+C ou use npm.cmd run demo:stop em outro terminal.')
    await stopped
  } finally {
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
    try { unlinkSync(controlPath) } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('O arquivo de controle precisa de recuperação local.')
    }
    await opening?.catch(() => undefined)
    await Promise.allSettled([browser?.close(), server.listening ? closeServer(server) : undefined, workers.stop()])
  }
}
