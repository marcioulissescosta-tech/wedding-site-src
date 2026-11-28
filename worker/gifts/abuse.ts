import type { GiftProtection } from '../../shared/gifts'
import { tokenHash } from '../public/rsvp/security'
import { loopback, type GiftDatabase } from './storage'

export interface GiftAbuseBindings {
  GIFT_RATE_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> }
  GIFT_TURNSTILE_SECRET?: string
  GIFT_TURNSTILE_SITE_KEY?: string
  GIFT_PUBLIC_ORIGIN?: string
}

type GiftAction = 'gift_sender' | 'gift_submit' | 'gift_ai' | 'gift_revoke' | 'gallery_batch' | 'gallery_withdraw'

export function giftProtection(url: URL, env: GiftAbuseBindings): GiftProtection {
  if (loopback(url)) return { mode: 'local' }
  if (url.protocol === 'https:' && url.origin === env.GIFT_PUBLIC_ORIGIN && env.GIFT_RATE_LIMIT
    && env.GIFT_TURNSTILE_SECRET && env.GIFT_TURNSTILE_SITE_KEY) return { mode: 'turnstile', siteKey: env.GIFT_TURNSTILE_SITE_KEY }
  return { mode: 'disabled' }
}

export async function localGiftLimit(db: GiftDatabase, action: GiftAction, now: number, maximum = 100): Promise<boolean> {
  const window = Math.floor(now / 60_000)
  return Boolean(await db.prepare(`INSERT INTO gift_local_limits(scope, window_start, hits) VALUES (?, ?, 1)
    ON CONFLICT(scope) DO UPDATE SET hits = CASE WHEN window_start = excluded.window_start THEN hits + 1 ELSE 1 END,
      window_start = excluded.window_start WHERE window_start <> excluded.window_start OR hits < ? RETURNING hits`)
    .bind(action, window, maximum).first())
}

export async function checkGiftAbuse(request: Request, url: URL, db: GiftDatabase, env: GiftAbuseBindings,
  action: GiftAction, challenge: unknown, now: number, verify: typeof fetch = fetch): Promise<number | undefined> {
  const { mode } = giftProtection(url, env)
  if (mode === 'local') return await localGiftLimit(db, action, now) ? undefined : 429
  if (mode === 'disabled') return 503
  const ip = request.headers.get('CF-Connecting-IP')
  if (!ip || ip.length > 45) return 403
  if (!(await env.GIFT_RATE_LIMIT!.limit({ key: await tokenHash(`${action}\n${ip}\n${env.GIFT_TURNSTILE_SECRET}`) })).success) return 429
  if (typeof challenge !== 'string' || !challenge || challenge.length > 2048) return 403
  try {
    const response = await verify('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', body: new URLSearchParams({ secret: env.GIFT_TURNSTILE_SECRET!, response: challenge, remoteip: ip }),
      redirect: 'error', signal: AbortSignal.timeout(3000),
    })
    if (!response.ok) return 503
    const result = await response.json() as { success?: boolean; hostname?: string; action?: string }
    return result.success === true && result.hostname === url.hostname && result.action === action ? undefined : 403
  } catch { return 503 }
}
