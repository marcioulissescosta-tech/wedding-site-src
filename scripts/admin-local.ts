import { execFileSync } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import { resolve } from 'node:path'
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose'
import { unstable_dev } from 'wrangler'
import { ACCESS_ASSERTION_HEADER } from '../shared/admin.ts'

const host = '127.0.0.1'
const certsPath = '/cdn-cgi/access/certs'
const accounts = ['operador-a@example.invalid', 'operador-b@example.invalid']
const audience = 'a'.repeat(64)
const workerOutput = resolve('admin/dist/wedding_site_admin')

async function listen(server: Server, port = 0): Promise<number> {
  await new Promise<void>((accept, reject) => {
    server.once('error', reject)
    server.listen(port, host, accept)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Local server did not bind to TCP.')
  return address.port
}

const close = (server: Server) => new Promise<void>((accept, reject) => server.close(error => error ? reject(error) : accept()))

export function migrateLocal(state: string) {
  execFileSync(process.execPath, [resolve('node_modules/wrangler/bin/wrangler.js'), 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', state], {
    stdio: 'pipe', env: { ...process.env, X_LOCAL_OBSERVABILITY: 'false', WRANGLER_SEND_METRICS: 'false' },
  })
}

export async function localAdmin(state: string, port?: number, publicPort = 5173, demo?: { output: string; eventId: string; issuerPort?: number; pepper: string }) {
  process.env.X_LOCAL_OBSERVABILITY = 'false'
  process.env.X_LOCAL_EXPLORER = 'false'
  if (!port) {
    const reservation = createServer()
    port = await listen(reservation)
    await close(reservation)
  }
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const kid = crypto.randomUUID()
  const jwk = { ...await exportJWK(publicKey), kid, alg: 'RS256', use: 'sig' }
  const jwks = createServer((request, response) => {
    if (request.method !== 'GET' || request.url !== certsPath) { response.writeHead(404).end(); return }
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ keys: [jwk] }))
  })
  const issuer = `http://${host}:${await listen(jwks, demo?.issuerPort)}`
  const origin = `http://${host}:${port}`
  const bindings = {
    ADMIN_ORIGIN: origin, PUBLIC_ORIGIN: `http://${host}:${publicPort}`, ACCESS_ISSUER: issuer,
    ACCESS_JWKS_URL: issuer + certsPath, ACCESS_AUDIENCE: audience, ACCESS_ALLOWLIST: JSON.stringify(accounts),
    INVITE_CODE_PEPPER: demo?.pepper ?? Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex'),
    INVITE_SHARE_KEY: demo
      ? Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('local-invite-share:' + demo.pepper))).toString('hex')
      : Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex'),
    ...(demo && { SITE_EVENT_DETAILS_APPROVED: demo.eventId, SITE_DEMO_MAP_ORIGIN: `http://${host}:${publicPort}` }),
  }

  async function issue(overrides: JWTPayload = {}, variant?: 'wrong-key' | 'key-not-in-jwks' | 'wrong-algorithm') {
    const now = Math.floor(Date.now() / 1000)
    const claims = { iss: issuer, aud: [audience], iat: now, exp: now + 60 * 30,
      sub: 'operador-sintetico-A', email: accounts[0], type: 'app', ...overrides }
    if (variant === 'wrong-algorithm') {
      return new SignJWT(claims).setProtectedHeader({ alg: 'HS256', kid }).sign(crypto.getRandomValues(new Uint8Array(32)))
    }
    const signingKey = variant === 'wrong-key' ? (await generateKeyPair('RS256')).privateKey : privateKey
    return new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: variant === 'key-not-in-jwks' ? 'missing-key' : kid }).sign(signingKey)
  }

  try {
    const output = demo?.output ?? workerOutput
    const worker = await unstable_dev(resolve(output, 'index.js'), {
      config: resolve(output, 'wrangler.json'), ip: host, port, persistTo: state, local: true, vars: bindings, ...(demo && { envFiles: [], inspect: false }),
      bundle: false, logLevel: 'none', experimental: { disableExperimentalWarning: true, disableDevRegistry: true, forceLocal: true },
    })
    return { origin, bindings, issue, accounts, async stop() { try { await worker.stop() } finally { await close(jwks) } } }
  } catch (error) {
    await close(jwks)
    throw error
  }
}

// The development browser receives the same signed assertion as the HTTP integration tests.
// Intercept only this loopback origin. No assertion is placed in an app URL or browser storage.
export async function signedBrowser(context: import('@playwright/test').BrowserContext, origin: string, jwt: string | (() => Promise<string>)) {
  await context.route(new RegExp(`^${origin.replaceAll('.', '\\.')}(/|$)`), async route => route.continue({
    headers: { ...route.request().headers(), [ACCESS_ASSERTION_HEADER]: typeof jwt === 'string' ? jwt : await jwt() },
  }))
}
