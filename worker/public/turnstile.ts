import type { GiftDatabase } from '../gifts/storage'
import { tokenHash } from './rsvp/security'

const tokenLifetimeMs = 300_000

export async function verifyTurnstile(db: GiftDatabase, token: unknown,
  { secret, ip, hostname, action }: { secret: string; ip: string; hostname: string; action: string },
  verify: typeof fetch = fetch): Promise<boolean> {
  if (typeof token !== 'string' || !token || token.length > 2048) return false

  const response = await verify('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(3000),
    body: new URLSearchParams({ secret, response: token, remoteip: ip }),
  })
  if (!response.ok) throw new Error('Challenge unavailable')
  const result = await response.json() as { success?: boolean; hostname?: string; action?: string; challenge_ts?: string } | null
  if (result?.success !== true || result.hostname !== hostname || result.action !== action
    || typeof result.challenge_ts !== 'string') return false

  const hash = await tokenHash(token)
  const issuedAt = Date.parse(result.challenge_ts)
  const expiresAt = issuedAt + tokenLifetimeMs
  const now = Date.now()
  if (!(issuedAt <= now && now < expiresAt)) return false

  // Siteverify's redemption is eventually consistent. D1 admits one operation per token across all actions.
  const [, claim] = await db.batch([
    db.prepare("DELETE FROM turnstile_redemptions WHERE expires_at <= unixepoch('subsec') * 1000"),
    db.prepare(`INSERT INTO turnstile_redemptions(token_hash, expires_at)
      SELECT ?1, ?2 WHERE ?2 > unixepoch('subsec') * 1000
      ON CONFLICT(token_hash) DO NOTHING RETURNING 1`).bind(hash, expiresAt),
  ])
  return claim.results.length === 1
}
