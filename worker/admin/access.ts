import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { ACCESS_ASSERTION_HEADER } from '../../shared/admin'
import { tokenHash } from '../public/rsvp/security'

export interface AccessBindings {
  ADMIN_ORIGIN?: string
  PUBLIC_ORIGIN?: string
  ACCESS_ISSUER?: string
  ACCESS_JWKS_URL?: string
  ACCESS_AUDIENCE?: string
  ACCESS_ALLOWLIST?: string
}

interface AccessConfig {
  origin: string
  publicOrigin: string
  issuer: string
  jwks: URL
  audience: string
  allowlist: string[]
}

function origin(value: string | undefined): URL | undefined {
  if (!value) return
  const url = new URL(value)
  if (url.origin === value) return url
}

const isLoopback = (url: URL) => url.protocol === 'http:' && url.hostname === '127.0.0.1'

function email(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 254 || !/^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+$/i.test(value)) return
  return value.toLowerCase()
}

export function accessConfig(env: AccessBindings): AccessConfig | undefined {
  try {
    const admin = origin(env.ADMIN_ORIGIN)
    const site = origin(env.PUBLIC_ORIGIN)
    const issuer = origin(env.ACCESS_ISSUER)
    if (!admin || !site || !issuer || !env.ACCESS_AUDIENCE || !env.ACCESS_JWKS_URL || !env.ACCESS_ALLOWLIST) return
    if (!/^[a-f0-9]{64}$/.test(env.ACCESS_AUDIENCE)) return
    if (isLoopback(admin)) {
      if (!isLoopback(issuer) || !isLoopback(site) || issuer.origin === admin.origin || site.origin === admin.origin) return
    } else if (admin.origin !== 'https://admin.luziaemarcio.com.br' || site.protocol !== 'https:'
      || site.origin === admin.origin || issuer.protocol !== 'https:' || issuer.port
      || !/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer.hostname)) return

    const expectedJwks = new URL('/cdn-cgi/access/certs', issuer)
    if (expectedJwks.href !== env.ACCESS_JWKS_URL) return
    const list: unknown = JSON.parse(env.ACCESS_ALLOWLIST)
    if (!Array.isArray(list) || list.length < 1 || list.length > 5) return
    const allowlist = new Set<string>()
    for (const value of list) {
      const address = email(value)
      if (!address || allowlist.has(address)) return
      allowlist.add(address)
    }
    return { origin: admin.origin, publicOrigin: site.origin, issuer: issuer.origin, jwks: expectedJwks,
      audience: env.ACCESS_AUDIENCE, allowlist: [...allowlist] }
  } catch { return }
}

let keySource: { url: string; getKey: JWTVerifyGetKey } | undefined

export interface AccessIdentity { actor: string; account: string; issuedAt: number }

export async function authorize(request: Request, config: AccessConfig): Promise<AccessIdentity | undefined> {
  const assertion = request.headers.get(ACCESS_ASSERTION_HEADER)
  if (!assertion || assertion.length > 8192 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(assertion)) return
  if (keySource?.url !== config.jwks.href) {
    keySource = { url: config.jwks.href, getKey: createRemoteJWKSet(config.jwks, { timeoutDuration: 3000 }) }
  }
  try {
    const { payload, protectedHeader } = await jwtVerify(assertion, keySource.getKey, {
      algorithms: ['RS256'], issuer: config.issuer, audience: config.audience,
      requiredClaims: ['exp', 'iat', 'sub', 'email', 'type'],
    })
    if (typeof protectedHeader.kid !== 'string' || !protectedHeader.kid) return
    const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud]
    if (audiences.length !== 1 || audiences[0] !== config.audience || payload.type !== 'app') return
    if (!Number.isSafeInteger(payload.iat) || Number(payload.iat) > Date.now() / 1000) return
    if (!Number.isSafeInteger(payload.exp) || (payload.nbf !== undefined && !Number.isSafeInteger(payload.nbf))) return
    // Access signs the user email, and may omit email_verified for its Google app tokens.
    const verifiedEmail = email(payload.email)
    if (!verifiedEmail || !config.allowlist.includes(verifiedEmail)
      || (payload.email_verified !== undefined && payload.email_verified !== true)) return
    if (typeof payload.sub !== 'string' || !/^[\w-]{1,128}$/.test(payload.sub)) return
    const [actor, account] = await Promise.all([tokenHash(`${config.issuer}\n${payload.sub}`),
      tokenHash(`${config.issuer}\n${verifiedEmail}`)])
    return { actor, account, issuedAt: Number(payload.iat) * 1000 }
  } catch { return }
}
