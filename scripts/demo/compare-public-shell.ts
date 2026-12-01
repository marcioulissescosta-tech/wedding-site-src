import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { publicRoutes } from '../../shared/publicRoutes.ts'
import { shortcuts } from './fixtures.ts'
import { demoContext, launchDemoBrowser, prepareDemo, runDemoWorkers } from './runtime.ts'

const root = resolve('.wrangler', 'public-shell-visual')
await mkdir(root, { recursive: true })
const scratch = await mkdtemp(join(root, 'cenario-'))
const output = join(scratch, 'evidencias')
const state = join(scratch, 'state')
await mkdir(output)
await mkdir(state)
await prepareDemo(state)
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const workers = await runDemoWorkers(state, join(scratch, 'build'))
let browser: Awaited<ReturnType<typeof launchDemoBrowser>> | undefined

async function sheet(page: Page, rows: { name: string; image: Buffer }[], path: string) {
  const bytes = await page.evaluate(async inputs => {
    const items = await Promise.all(inputs.map(async ({ name, image }) => {
      const bitmap = new Image()
      bitmap.src = 'data:image/png;base64,' + image
      await bitmap.decode()
      return { name, bitmap }
    }))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(...items.map(({ bitmap }) => bitmap.width))
    canvas.height = items.reduce((height, { bitmap }) => height + bitmap.height + 24, 0)
    const context = canvas.getContext('2d')!
    context.fillStyle = '#e5e4dc'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.fillStyle = '#273731'
    context.font = '13px system-ui'
    let y = 0
    for (const { name, bitmap } of items) {
      context.fillText(name, 12, y + 16)
      context.drawImage(bitmap, 0, y + 24)
      y += bitmap.height + 24
    }
    return canvas.toDataURL('image/png').split(',')[1]
  }, rows.map(({ name, image }) => ({ name, image: image.toString('base64') })))
  await writeFile(path, Buffer.from(bytes, 'base64'))
}

try {
  browser = await launchDemoBrowser(true)
  const guest = await (await demoContext(browser, workers)).newPage()
  const anonymous = await (await demoContext(browser, workers)).newPage()
  const canvas = await browser.newPage()
  await guest.clock.setFixedTime(Date.now())
  await guest.goto(shortcuts(state, workers.site)[0].url)
  await expect(guest.getByRole('button', { name: 'Sair do convite' })).toBeVisible()
  const measurements = []
  for (const [width, height] of [[320, 780], [390, 844], [768, 1024], [1440, 900]]) {
    const size = `${width}x${height}`
    const headers = []
    const footers = []
    const menu = []
    for (const page of [guest, anonymous]) await page.setViewportSize({ width, height })
    for (const route of Object.keys(publicRoutes)) {
      const response = await guest.goto(workers.site + route)
      expect(response?.status()).toBe(200)
      const shell = guest.getByRole('banner')
      const footer = guest.getByRole('contentinfo')
      await expect(guest.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
      await expect(footer.getByRole('timer')).toBeVisible()
      const slug = route.slice(1) || 'home'
      await guest.screenshot({ path: join(output, `${size}-${slug}.png`), animations: 'disabled' })
      headers.push({ name: route, image: await shell.screenshot() })
      const toggle = shell.getByRole('button', { name: 'Menu' })
      if (width <= 760) {
        await toggle.click()
        await expect(shell.getByRole('navigation')).toBeVisible()
        menu.push({ name: route, image: await shell.screenshot() })
        await toggle.press('Escape')
        await expect(toggle).toBeFocused()
      }
      footers.push({ name: route + ' · convite válido', image: await footer.screenshot() })
      measurements.push({ size, route, ...(await shell.evaluate(header => ({
        font: getComputedStyle(header.querySelector('nav a')!).font,
        height: header.getBoundingClientRect().height, scrollWidth: document.documentElement.scrollWidth,
      }))) })
    }
    for (const path of ['/', '/convite', '/privacidade']) {
      expect((await anonymous.goto(workers.site + path))?.status()).toBe(200)
      const footer = anonymous.getByRole('contentinfo')
      await expect(footer.getByRole('timer')).toHaveCount(0)
      footers.push({ name: path + ' · visitante sem convite', image: await footer.screenshot() })
    }
    await sheet(canvas, headers, join(output, `${size}-cabecalhos.png`))
    await sheet(canvas, footers, join(output, `${size}-rodapes.png`))
    if (menu.length) await sheet(canvas, menu, join(output, `${size}-menu-aberto.png`))
  }
  await writeFile(join(output, 'manifesto.md'), `# PR #38 — Moldura pública

- HEAD \`${commit}\`; ${new Date().toISOString()}; Chromium; 320×780, 390×844, 768×1024 e 1440×900.
- Comparação entre as dez rotas, com a mesma sessão e evento fictícios em D1/R2 locais. A hora do convidado está fixa para que a contagem seja comparável.
- Pranchas de cabeçalhos, rodapés e menus abertos. Os rodapés anônimos de Home, Meu Convite e Privacidade estão identificados separadamente.
- Cada rota tem uma captura de viewport com o menu fechado. Nenhuma credencial ou estado do emulador integra o pacote.

## Medições em pixels CSS

\`\`\`json
${JSON.stringify(measurements, null, 2)}
\`\`\`
`)
  console.log(`Capturas geradas em ${output}`)
} finally {
  await browser?.close()
  await workers.stop()
}
