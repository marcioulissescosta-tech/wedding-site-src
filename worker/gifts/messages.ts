import { isMessageReceipt, type MuralEntry } from '../../shared/messages'
import { json, problem } from '../public/responses'
import { tokenHash } from '../public/rsvp/security'
import { exactFields, readJson } from '../public/rsvp/validation'
import { checkGiftAbuse } from './abuse'
import type { GiftPublicEnv } from './public'
import { loopback, publicGift, retainedEvent } from './storage'

export const messageRelations = `FROM gift_messages m JOIN gift_contributions c ON c.id = m.gift_contribution_id
  JOIN gifts g ON g.id = c.gift_id JOIN events e ON e.id = g.event_id`

export async function mural(request: Request, url: URL, env: GiftPublicEnv, eventId: string) {
  if (request.method !== 'GET') return problem(405, 'method_not_allowed', { Allow: 'GET' })
  const skip = url.searchParams.get('offset') ?? '0'
  if (!/^\d{1,5}$/.test(skip) || Number(skip) > 10000 || url.searchParams.size !== Number(url.searchParams.has('offset')))
    return problem(400, 'invalid_input')
  if (!loopback(url) && (url.protocol !== 'https:' || env.GIFT_PUBLIC_ORIGIN !== url.origin || env.GIFT_MURAL_LIVE_ENABLED !== 'true'))
    return json({ items: [], hasMore: false })
  try {
    const { results } = await env.DB.prepare(`SELECT m.body, upper(substr(c.sender_name, 1, 1)) || '.' AS author
      ${messageRelations} WHERE ${publicGift} AND g.event_id = ?3 AND m.moderation_status = 'APPROVED'
      AND m.publication_consent_at IS NOT NULL AND m.consent_revoked_at IS NULL
      AND m.published_at >= m.publication_consent_at AND m.published_at <= ?1
      ORDER BY m.published_at DESC, m.id LIMIT 25 OFFSET ?2`)
      .bind(Date.now(), Number(skip), eventId).all<MuralEntry>()
    return json({ items: results.slice(0, 24), hasMore: results.length > 24 }, 200, { 'X-Robots-Tag': 'noindex, nofollow, noarchive' })
  } catch { return problem(503, 'temporarily_unavailable') }
}

export async function revokeMessage(request: Request, url: URL, env: GiftPublicEnv) {
  if (request.method !== 'POST') return problem(405, 'method_not_allowed', { Allow: 'POST' })
  if (url.search || request.headers.get('origin') !== url.origin) return problem(403, 'request_denied')
  try {
    const input = await readJson(request, 3072)
    if (!input || !exactFields(input, ['receipt', 'challenge']) || !isMessageReceipt(input.receipt)) return problem(400, 'invalid_input')
    const now = Date.now()
    const blocked = await checkGiftAbuse(request, url, env.DB, env, 'gift_revoke', input.challenge, now)
    if (blocked) return problem(blocked, 'protection_unavailable')
    await env.DB.prepare(`UPDATE gift_messages
      SET consent_revoked_at = max(?1, publication_consent_at), published_at = NULL, updated_at = max(updated_at, ?1), version = version + 1,
        moderation_status = CASE WHEN moderation_status = 'REJECTED' THEN 'REJECTED' ELSE 'UNPUBLISHED' END
      WHERE id = (SELECT m.id ${messageRelations} WHERE c.receipt_hash = ?2 AND ${retainedEvent})
        AND publication_consent_at IS NOT NULL AND consent_revoked_at IS NULL`).bind(now, await tokenHash(input.receipt)).run()
    // A valid-looking unknown receipt, a repeated request and a withdrawal have the same response.
    return json({ status: 'PROCESSED' })
  } catch { return problem(503, 'temporarily_unavailable') }
}
