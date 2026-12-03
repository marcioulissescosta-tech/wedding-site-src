import { createServer, type Server } from 'node:http'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { chromium, type Browser } from '@playwright/test'
import { unstable_dev } from 'wrangler'
import { ACCESS_ASSERTION_HEADER } from '../../shared/admin.ts'
import { localAdmin, migrateLocal, signedBrowser } from '../admin-local.ts'
import { MAIN_EVENT } from './constants.ts'
import { demoPepper, seedDemo } from './fixtures.ts'

export const host = '127.0.0.1'
const expectedR2 = new Map([['GIFT_MEDIA', 'wedding-gifts-local-only'], ['GALLERY_MEDIA', 'wedding-gallery-local-only']])
function configured(value: unknown): boolean {
  return value !== null && typeof value === 'object' ? Object.values(value).some(configured) : Boolean(value)
}

export function localConfig(path: string) {
  const cfg = JSON.parse(readFileSync(path, 'utf8')) as {
    d1_databases?: { binding: string; database_id: string; remote?: boolean }[]
    r2_buckets?: { binding: string; bucket_name: string; remote?: boolean }[]
    [key: string]: unknown
  }
  const risky = ['ai', 'browser', 'services', 'hyperdrive', 'vectorize', 'kv_namespaces', 'queues', 'email', 'send_email', 'env',
    'durable_objects', 'workflows', 'containers', 'dispatch_namespaces', 'mtls_certificates', 'pipelines', 'vpc_services',
    'developer_tunnel', 'routes', 'route', 'placement', 'tail_consumers', 'secrets_store_secrets', 'analytics_engine_datasets']
  if (cfg.d1_databases?.length !== 1 || cfg.d1_databases[0].binding !== 'DB'
    || cfg.d1_databases[0].database_id !== 'rsvp-local-only' || cfg.d1_databases[0].remote === true
    || cfg.r2_buckets?.length !== 2 || new Set(cfg.r2_buckets.map(bucket => bucket.binding)).size !== 2
    || cfg.r2_buckets.some(bucket => bucket.remote === true || expectedR2.get(bucket.binding) !== bucket.bucket_name)
    || risky.some(key => configured(cfg[key]))) throw new Error('A configuração contém bindings ou rotas fora do escopo local da demonstração.')
}

export function checkSourceConfigs() {
  localConfig(resolve('wrangler.jsonc'))
  localConfig(resolve('admin/wrangler.jsonc'))
}

export async function prepareDemo(state: string) {
  checkSourceConfigs()
  migrateLocal(state)
  return seedDemo(state)
}

export function checkBrowser() {
  if (!existsSync(chromium.executablePath())) throw new Error('Chromium do Playwright ausente. Execute npx.cmd playwright install chromium.')
}

export async function bindLocal(server: Server, port = 0) {
  await new Promise<void>((accept, reject) => {
    server.once('error', reject)
    server.listen(port, host, accept)
  })
  const address = server.address()
  if (!address || typeof address === 'string' || address.address !== host) throw new Error('Falha ao reservar porta em loopback.')
  return address.port
}

export const closeServer = (server: Server) => new Promise<void>((accept, reject) =>
  server.close(error => error ? reject(error) : accept()))

async function freePort() {
  const reservation = createServer()
  const port = await bindLocal(reservation)
  await closeServer(reservation)
  return port
}

function build(dir: string, admin = false) {
  const args = ['build', '--mode', 'demo-local', '--outDir', dir]
  if (admin) args.push('--config', 'vite.admin.config.ts')
  execFileSync(process.execPath, [resolve('node_modules/vite/bin/vite.js'), ...args], { stdio: 'pipe' })
  const output = join(dir, admin ? 'wedding_site_admin' : 'wedding_site_public')
  localConfig(join(output, 'wrangler.json'))
  return output
}

export async function runDemoWorkers(state: string, buildDir: string) {
  checkSourceConfigs()
  const publicBuild = build(join(buildDir, 'public'))
  const adminBuild = build(join(buildDir, 'admin'), true)
  const sitePort = await freePort()
  const pepper = demoPepper(state)
  const site = await unstable_dev(join(publicBuild, 'index.js'), {
    config: join(publicBuild, 'wrangler.json'), ip: host, port: sitePort, persistTo: state,
    vars: { INVITE_CODE_PEPPER: pepper, INVITE_CODE_DEMO: 'true', INVITE_CODE_ORIGIN: `http://${host}:${sitePort}` },
    local: true, envFiles: [], bundle: false, inspect: false, logLevel: 'none',
    experimental: { forceLocal: true, disableDevRegistry: true, disableExperimentalWarning: true, watch: false },
  })
  try {
    if (site.address !== host) throw new Error('O Worker público não inicializou em loopback.')
    const issuerFile = join(state, 'issuer.port')
    const issuerPort = existsSync(issuerFile) ? Number(readFileSync(issuerFile, 'utf8')) : undefined
    if (issuerPort !== undefined && (!Number.isInteger(issuerPort) || issuerPort < 1024 || issuerPort > 65535))
      throw new Error('A porta reservada para a identidade local está inválida.')
    const admin = await localAdmin(state, undefined, site.port, { output: adminBuild, eventId: MAIN_EVENT, issuerPort, pepper })
    try {
      if (issuerPort === undefined) writeFileSync(issuerFile, new URL(admin.bindings.ACCESS_ISSUER).port, { flag: 'wx' })
      return { site: `http://${host}:${site.port}`, admin, async stop() { await Promise.allSettled([site.stop(), admin.stop()]) } }
    } catch (error) { await admin.stop(); throw error }
  } catch (error) { await site.stop(); throw error }
}

export type DemoWorkers = Awaited<ReturnType<typeof runDemoWorkers>>

export async function diagnostics(workers: DemoWorkers) {
  const fetchLocal = (url: string, headers?: HeadersInit) => fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(5000) })
  const [publicHealth, localStorage, protection, anonymous, adminHealth] = await Promise.all([
    fetchLocal(workers.site + '/api/health'), fetchLocal(workers.site + '/api/demo/status'),
    fetchLocal(workers.site + '/api/invitations/code/challenge'), fetchLocal(workers.admin.origin + '/api/admin/summary'),
    fetchLocal(workers.admin.origin + '/api/admin/summary', { [ACCESS_ASSERTION_HEADER]: await workers.admin.issue() }),
  ])
  const values = await localStorage.json() as { migrations?: number; giftsR2?: boolean; galleryR2?: boolean; fakeAI?: boolean }
  const code = await protection.json() as { mode?: string; proof?: string }
  return { public: publicHealth.ok, admin: adminHealth.ok && anonymous.status === 403,
    d1: localStorage.ok && values.migrations === 13, giftsR2: values.giftsR2 === true,
    galleryR2: values.galleryR2 === true, fakeAI: values.fakeAI === true, shortCodes: code.mode === 'demo' && Boolean(code.proof) }
}

export function launchDemoBrowser(headless = false) {
  return chromium.launch({ headless, args: ['--disable-background-networking', '--disable-component-update', '--disable-sync',
    '--no-proxy-server'] })
}

export async function demoContext(browser: Browser, workers: DemoWorkers, portal?: string, identity?: 0 | 1) {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const origins = new Set([workers.site, workers.admin.origin, portal])
  await context.route('**/*', route => origins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort())
  if (identity !== undefined) {
    let credentials: { token: string; until: number } | undefined
    await signedBrowser(context, workers.admin.origin, async () => {
      if (!credentials || credentials.until < Date.now()) credentials = {
        token: await workers.admin.issue({ sub: 'demo-operator-' + identity, email: workers.admin.accounts[identity] }),
        until: Date.now() + 4 * 60_000,
      }
      return credentials.token
    })
    await context.addInitScript((label) => {
      document.addEventListener('DOMContentLoaded', () => { document.title = `Operador ${label} · ${document.title}` })
    }, identity === 0 ? 'A' : 'B')
  }
  return context
}
