import { messageTones, type MessageTone } from '../../shared/messages'
import { isInvitationToken, isOpaqueId } from '../../shared/rsvp'
import { json, problem } from '../public/responses'
import { createToken, tokenHash } from '../public/rsvp/security'
import { exactFields, readJson } from '../public/rsvp/validation'
import { checkGiftAbuse, giftProtection } from './abuse'
import { candidateModel, safeSuggestion, workersAi, type MessageGenerationService, type WorkersAi } from './message-generation'
import type { GiftPublicEnv } from './public'
import { loopback, publicGift, type GiftDatabase } from './storage'

export interface GiftAiBindings {
  AI?: WorkersAi
  GIFT_AI_ENABLED?: string
  GIFT_AI_MODEL?: string
  GIFT_AI_BROWSER_DAILY?: string
  GIFT_AI_SOURCE_DAILY?: string
  GIFT_AI_ORIGIN_DAILY?: string
  GIFT_AI_GLOBAL_DAILY?: string
}

const dayMs = 86_400_000
type Limits = [browser: number, source: number, origin: number, global: number]
const localLimits: Limits = [3, 100, 150, 200]
type Env = GiftPublicEnv & GiftAiBindings
const cookieName = (url: URL) => url.protocol === 'https:' ? '__Host-gift_ai' : 'gift_ai'

function browserIdentifier(request: Request, url: URL) {
  const prefix = cookieName(url) + '='
  const matches = request.headers.get('cookie')?.split(';').map(value => value.trim()).filter(value => value.startsWith(prefix))
  const value = matches?.length === 1 ? matches[0].slice(prefix.length) : ''
  return isInvitationToken(value) ? value : undefined
}

function productionLimits(env: GiftAiBindings): Limits | undefined {
  const [browser, source, origin, global] = [env.GIFT_AI_BROWSER_DAILY, env.GIFT_AI_SOURCE_DAILY, env.GIFT_AI_ORIGIN_DAILY, env.GIFT_AI_GLOBAL_DAILY]
    .map(value => value && /^[1-9]\d{0,4}$/.test(value) ? Number(value) : 0)
  if (browser && browser <= source && source <= origin && origin <= global) return [browser, source, origin, global]
}

function configuration(url: URL, env: Env, fake?: MessageGenerationService): { provider: MessageGenerationService; limits: Limits } | undefined {
  if (loopback(url)) return fake ? { provider: fake, limits: localLimits } : undefined
  const limits = productionLimits(env)
  if (giftProtection(url, env).mode === 'turnstile' && env.GIFT_AI_ENABLED === 'true' && limits
    && env.GIFT_AI_MODEL === candidateModel && env.AI) return { provider: workersAi(env.AI, env.GIFT_AI_MODEL), limits }
}

export function protectionResponse(request: Request, url: URL, env: Env, fake?: MessageGenerationService) {
  const suggestion = Boolean(configuration(url, env, fake))
  const cookie = suggestion && !browserIdentifier(request, url)
    ? { 'Set-Cookie': `${cookieName(url)}=${createToken()}; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400${url.protocol === 'https:' ? '; Secure' : ''}` }
    : undefined
  return json({ ...giftProtection(url, env), suggestion }, 200, cookie)
}

export async function reserveSuggestion(db: GiftDatabase, day: number, scopes: [string, string, string, string], limits: Limits) {
  const { results } = await db.prepare(`WITH limits(scope, cap) AS (VALUES (?2, ?3), (?4, ?5), (?6, ?7), (?8, ?9)),
    eligible AS MATERIALIZED (SELECT NOT EXISTS (SELECT 1 FROM limits l JOIN gift_ai_quota q
      ON q.day = ?1 AND q.scope = l.scope WHERE q.attempts >= l.cap) AS allowed)
    INSERT INTO gift_ai_quota(day, scope, attempts)
    SELECT ?1, scope, 1 FROM limits WHERE (SELECT allowed FROM eligible)
    ON CONFLICT(day, scope) DO UPDATE SET attempts = attempts + 1 RETURNING scope`)
    .bind(day, scopes[0], limits[0], scopes[1], limits[1], scopes[2], limits[2], scopes[3], limits[3]).all()
  return results.length === 4
}

async function metric(db: GiftDatabase, day: number, success: boolean) {
  await db.batch([
    db.prepare(`INSERT INTO gift_ai_metrics(day, succeeded, failed) VALUES (?1, ?2, ?3)
      ON CONFLICT(day) DO UPDATE SET succeeded = succeeded + excluded.succeeded, failed = failed + excluded.failed`)
      .bind(day, Number(success), Number(!success)),
    db.prepare('DELETE FROM gift_ai_quota WHERE day < ?').bind(day - 1),
    db.prepare('DELETE FROM gift_ai_metrics WHERE day < ?').bind(day - 30),
  ])
}

async function generate(provider: MessageGenerationService, tone: MessageTone) {
  let cancel = () => {}
  try {
    const result = await Promise.race([
      provider.generate({ tone, context: 'wedding_gift' }),
      new Promise<undefined>(resolve => {
        const timeout = setTimeout(resolve, 6000)
        cancel = () => clearTimeout(timeout)
      }),
    ])
    return safeSuggestion(result)
  } catch { return undefined }
  finally { cancel() }
}

export async function suggestGiftMessage(request: Request, url: URL, env: Env, eventId: string, fake?: MessageGenerationService, verify?: typeof fetch) {
  if (request.method !== 'POST') return problem(405, 'method_not_allowed', { Allow: 'POST' })
  if (url.search || request.headers.get('origin') !== url.origin) return problem(403, 'request_denied')
  try {
    const input = await readJson(request, 3072)
    if (!input || !exactFields(input, ['giftId', 'tone', 'challenge'])
      || typeof input.giftId !== 'string' || !isOpaqueId(input.giftId)
      || typeof input.tone !== 'string' || !Object.hasOwn(messageTones, input.tone)) return problem(400, 'invalid_input')
    const config = configuration(url, env, fake)
    if (!config) return problem(503, 'suggestion_unavailable')
    const browser = browserIdentifier(request, url)
    if (!browser) return problem(403, 'request_denied')
    const now = Date.now()
    const blocked = await checkGiftAbuse(request, url, env.DB, env, 'gift_ai', input.challenge, now, verify)
    if (blocked) return problem(blocked, blocked === 429 ? 'suggestion_limit' : 'suggestion_unavailable')
    if (!await env.DB.prepare(`SELECT g.id FROM gifts g JOIN events e ON e.id = g.event_id WHERE g.id = ?2 AND g.event_id = ?3 AND ${publicGift}`)
      .bind(now, input.giftId, eventId).first()) return problem(404, 'not_found')
    const day = Math.floor(now / dayMs)
    const source = loopback(url) ? 'loopback' : request.headers.get('CF-Connecting-IP')
    if (!source) return problem(403, 'request_denied')
    const hashes = await Promise.all([tokenHash(browser), tokenHash(`${day}\n${env.GIFT_TURNSTILE_SECRET ?? ''}\n${source}`)])
    const reserved = await reserveSuggestion(env.DB, day, [`browser:${hashes[0]}`, `source:${hashes[1]}`, `origin:${url.origin}`, 'global'], config.limits)
    if (!reserved) return problem(429, 'suggestion_limit')
    const suggestion = await generate(config.provider, input.tone as MessageTone)
    await metric(env.DB, day, Boolean(suggestion)).catch(() => undefined)
    return suggestion ? json({ suggestion }) : problem(503, 'suggestion_unavailable')
  } catch { return problem(503, 'suggestion_unavailable') }
}
