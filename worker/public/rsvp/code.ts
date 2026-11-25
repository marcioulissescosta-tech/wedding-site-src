import type { GiftDatabase } from '../../gifts/storage'
import { json, problem } from '../responses'
import { createToken, inviteHmac, invitePepper } from './security'

export interface InviteCodeBindings {
  INVITE_CODE_PEPPER?: string
  INVITE_CODE_DEMO?: string
  INVITE_CODE_ENABLED?: string
  INVITE_CODE_ORIGIN?: string
  INVITE_CODE_EDGE_LIMIT?: { limit(input: { key: string }): Promise<{ success: boolean }> }
  INVITE_CODE_TURNSTILE_SECRET?: string
  INVITE_CODE_TURNSTILE_SITE_KEY?: string
}

export function codeConfig(url: URL, env: InviteCodeBindings) {
  const key = invitePepper(env.INVITE_CODE_PEPPER)
  if (!key) return
  if (url.origin === env.INVITE_CODE_ORIGIN && url.hostname === '127.0.0.1' && url.protocol === 'http:' && env.INVITE_CODE_DEMO === 'true')
    return { mode: 'demo', key } as const
  if (url.protocol === 'https:' && url.origin === env.INVITE_CODE_ORIGIN && env.INVITE_CODE_ENABLED === 'true'
    && env.INVITE_CODE_EDGE_LIMIT && env.INVITE_CODE_TURNSTILE_SECRET && env.INVITE_CODE_TURNSTILE_SITE_KEY)
    return { mode: 'turnstile', key, siteKey: env.INVITE_CODE_TURNSTILE_SITE_KEY } as const
}

export async function codeChallenge(url: URL, env: InviteCodeBindings) {
  const config = codeConfig(url, env)
  if (!config) return problem(503, 'code_unavailable')
  if (config.mode === 'turnstile') return json({ mode: config.mode, siteKey: config.siteKey })
  const proof = `${Date.now() + 120_000}.${createToken()}`
  return json({ mode: config.mode, proof: `${proof}.${await inviteHmac(config.key, 'demo-proof', proof)}` })
}

export async function reserveCodeAttempt(db: GiftDatabase, source: string, now: number) {
  const minute = Math.floor(now / 60_000)
  const day = Math.floor(now / 86_400_000)
  // Negative keys are minute buckets; positive keys are UTC days. Reserve both or neither.
  const results = await db.batch([
    db.prepare('DELETE FROM invitation_code_global WHERE (window < 0 AND window > ?1) OR (window >= 0 AND window < ?2)').bind(-minute, day),
    db.prepare('DELETE FROM invitation_code_source WHERE expires_at <= ?').bind(now),
    db.prepare('DELETE FROM invitation_code_demo_proof WHERE expires_at <= ?').bind(now),
    db.prepare(`WITH limits(bucket, cap) AS (VALUES (?1, 60), (?2, 600)), eligible AS MATERIALIZED (
      SELECT NOT EXISTS (SELECT 1 FROM limits l JOIN invitation_code_global g ON g.window = l.bucket WHERE g.attempts >= l.cap) AS allowed)
      INSERT INTO invitation_code_global(window, attempts) SELECT bucket, 1 FROM limits WHERE (SELECT allowed FROM eligible)
      ON CONFLICT(window) DO UPDATE SET attempts = attempts + 1 RETURNING window`).bind(-minute, day),
    db.prepare(`INSERT INTO invitation_code_source(source, expires_at, attempts, blocked_until)
      SELECT ?1, ?2, 1, 0 WHERE changes() = 2 ON CONFLICT(source) DO UPDATE SET
      attempts = attempts + 1, blocked_until = CASE WHEN attempts >= 4 THEN ?3 + min(300000, 5000 * (1 << min(attempts - 4, 6))) ELSE 0 END
      WHERE blocked_until <= ?3 RETURNING attempts`).bind(source, now + 900_000, now),
  ])
  return results[4].results.length === 1
}

export async function allowCodeAttempt(request: Request, url: URL, db: GiftDatabase, env: InviteCodeBindings,
  config: NonNullable<ReturnType<typeof codeConfig>>, proof: unknown, now: number) {
  const ip = config.mode === 'demo' ? 'loopback' : request.headers.get('CF-Connecting-IP')
  if (!ip || ip.length > 45) return false
  const source = await inviteHmac(config.key, 'rate-source', `${Math.floor(now / 86_400_000)}\n${ip}`)
  if (!(await reserveCodeAttempt(db, source, now))) return false
  if (typeof proof !== 'string' || !proof || proof.length > 2048) return false
  if (config.mode === 'demo') {
    const match = /^(\d{13})\.([\w-]{43})\.([a-f0-9]{64})$/.exec(proof)
    if (!match || Number(match[1]) <= now) return false
    const expected = await inviteHmac(config.key, 'demo-proof', `${match[1]}.${match[2]}`)
    if (expected !== match[3]) return false
    return Boolean(await db.prepare(`INSERT INTO invitation_code_demo_proof(nonce, expires_at) VALUES (?, ?)
      ON CONFLICT(nonce) DO NOTHING RETURNING nonce`).bind(match[2], Number(match[1])).first())
  }
  if (!(await env.INVITE_CODE_EDGE_LIMIT!.limit({ key: source })).success) return false
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(3000),
    body: new URLSearchParams({ secret: env.INVITE_CODE_TURNSTILE_SECRET!, response: proof, remoteip: ip }),
  })
  if (!response.ok) throw new Error('Challenge unavailable')
  const result = await response.json() as { success?: boolean; hostname?: string; action?: string }
  return result.success === true && result.hostname === url.hostname && result.action === 'invite_code'
}
