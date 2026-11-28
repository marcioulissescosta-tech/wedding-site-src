import { MURAL_API, isMessageReceipt, type MuralEntry, type MuralLayout, type MuralPage } from '../../shared/messages'
import { isOpaqueId } from '../../shared/rsvp'
import { json, problem } from '../public/responses'
import { readSession } from '../public/rsvp/api'
import { authorizedSession } from '../public/rsvp/repository'
import { tokenHash } from '../public/rsvp/security'
import { emptyBody, exactFields, readJson } from '../public/rsvp/validation'
import { checkGiftAbuse } from './abuse'
import { openMuralCursor, sealMuralCursor } from './mural-cursor'
import type { GiftPublicEnv } from './public'
import { loopback, publicGift, retainedEvent } from './storage'

export const messageRelations = `FROM gift_messages m JOIN gift_contributions c ON c.id = m.gift_contribution_id
  JOIN gifts g ON g.id = c.gift_id JOIN events e ON e.id = g.event_id`

export const eligibleMural = `${publicGift}
  AND length(trim(m.body, char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279))) > 0
  AND m.moderation_status = 'APPROVED' AND m.publication_consent_at IS NOT NULL
  AND m.consent_revoked_at IS NULL AND m.published_at BETWEEN m.publication_consent_at AND ?1`
export const muralProjection = `m.id, m.body, upper(substr(c.sender_name, 1, 1)) || '.' AS author,
  (SELECT count(*) FROM mural_reactions r WHERE r.message_id = m.id) AS likes`
const scoped = `${messageRelations} JOIN auth a ON a.event_id = g.event_id WHERE ${eligibleMural.replaceAll('?1', '?3')}`
const auth = `WITH auth AS (${authorizedSession})`
const unavailable = () => problem(404, 'invitation_unavailable')
const enabled = (url: URL, env: GiftPublicEnv) => loopback(url) || (url.protocol === 'https:'
  && env.GIFT_PUBLIC_ORIGIN === url.origin && env.GIFT_MURAL_LIVE_ENABLED === 'true')

export async function mural(request: Request, url: URL, env: GiftPublicEnv) {
  if (request.method !== 'GET') return problem(405, 'method_not_allowed', { Allow: 'GET' })
  const cursor = url.searchParams.get('cursor')
  if (url.searchParams.size !== Number(cursor !== null))
    return problem(400, 'invalid_input')
  try {
    const session = await readSession(request, url)
    if (!session) return unavailable()
    const boundary = cursor === null ? undefined : await openMuralCursor(cursor, session.hash)
    if (cursor !== null && !boundary) return problem(400, 'invalid_input')
    const now = Date.now()
    const { results } = await env.DB.prepare(`${auth}, page AS (
      SELECT ${muralProjection}, EXISTS (SELECT 1 FROM mural_reactions r
        WHERE r.message_id = m.id AND r.invitation_id = a.id) AS likedByInvitation, m.published_at
      ${scoped} AND ?6 = 1 AND m.published_at <= coalesce(?4, ?3)
        AND (?4 IS NULL OR m.published_at < ?4 OR (m.published_at = ?4 AND m.id > ?5))
      ORDER BY m.published_at DESC, m.id LIMIT 25
      ) SELECT page.id, page.body, page.author, page.likes, page.likedByInvitation, page.published_at AS publishedAt,
        CASE WHEN ?6 = 1 THEN coalesce(s.published_layout, 'CARDS') ELSE 'CARDS' END AS layout
      FROM auth a LEFT JOIN mural_presentation s ON s.event_id = a.event_id AND ?6 = 1 LEFT JOIN page ON 1 = 1
      ORDER BY page.published_at DESC, page.id`)
      .bind(session.context, session.hash, now, boundary?.publishedAt ?? null, boundary?.id ?? null, Number(enabled(url, env)))
      .all<Omit<MuralEntry, 'likedByInvitation'> & { layout: MuralLayout; publishedAt: number; likedByInvitation: number }>()
    if (!results.length) return unavailable()
    const items = results[0].id ? results.slice(0, 24).map(({ id, body, author, likes, likedByInvitation }) =>
      ({ id, body, author, likes, likedByInvitation: Boolean(likedByInvitation) })) : []
    const nextCursor = results.length > 24 ? await sealMuralCursor(results[23], session.hash) : null
    return json({ layout: results[0].layout, items, nextCursor } satisfies MuralPage)
  } catch { return problem(503, 'temporarily_unavailable') }
}

export async function reactToMural(request: Request, url: URL, env: GiftPublicEnv) {
  const [id, action, ...extra] = url.pathname.slice(MURAL_API.length + 1).split('/')
  if (!isOpaqueId(id) || action !== 'like' || extra.length || !enabled(url, env)) return unavailable()
  if (request.method !== 'POST' && request.method !== 'DELETE') return problem(405, 'method_not_allowed', { Allow: 'POST, DELETE' })
  if (request.headers.get('origin') !== url.origin) return problem(403, 'request_denied')
  if (url.search || !await emptyBody(request)) return problem(400, 'invalid_input')
  try {
    const session = await readSession(request, url)
    if (!session) return unavailable()
    const { DB: db } = env
    const now = Date.now()
    const eligible = `SELECT a.id AS invitation_id, g.event_id, m.id AS message_id ${scoped} AND m.id = ?4`
    const key = [session.context, session.hash, now, id] as const
    const target = await db.prepare(`${auth} ${eligible}`).bind(...key).first<{ invitation_id: string }>()
    if (!target) return unavailable()
    if (!loopback(url)) {
      if (!env.GIFT_RATE_LIMIT) return problem(503, 'temporarily_unavailable')
      const limited = await env.GIFT_RATE_LIMIT.limit({ key: await tokenHash('mural\n' + target.invitation_id) })
      if (!limited.success) return problem(429, 'rate_limited')
    }
    const limit = await db.prepare(`INSERT INTO mural_reaction_limits(invitation_id, window_start, hits) VALUES (?1, ?2, 1)
      ON CONFLICT(invitation_id) DO UPDATE SET hits = CASE WHEN window_start < excluded.window_start THEN 1 ELSE hits + 1 END,
      window_start = max(window_start, excluded.window_start)
      WHERE window_start < excluded.window_start OR hits < 60 RETURNING hits`)
      .bind(target.invitation_id, Math.floor(now / 60_000)).first()
    if (!limit) return problem(429, 'rate_limited')
    const mutation = request.method === 'POST'
      ? `${auth}, eligible AS (${eligible}) INSERT INTO mural_reactions(event_id,message_id,invitation_id,created_at)
        SELECT event_id,message_id,invitation_id,?3 FROM eligible WHERE 1 ON CONFLICT(message_id,invitation_id) DO NOTHING`
      : `${auth} DELETE FROM mural_reactions WHERE (invitation_id,event_id,message_id) IN (${eligible})`
    // Revalidate eligibility and invitation in the transaction, including no-op mutations.
    const current = [session.context, session.hash, Date.now(), id] as const
    const [, state] = await db.batch<{ likes: number; likedByInvitation: number }>([
      db.prepare(mutation).bind(...current),
      db.prepare(`${auth}, eligible AS (${eligible})
        SELECT (SELECT count(*) FROM mural_reactions r WHERE r.message_id = x.message_id) AS likes,
          EXISTS (SELECT 1 FROM mural_reactions r WHERE r.message_id = x.message_id AND r.invitation_id = x.invitation_id) AS likedByInvitation
        FROM eligible x`).bind(...current),
    ])
    const row = state.results[0]
    return row ? json({ likes: row.likes, likedByInvitation: Boolean(row.likedByInvitation) }) : unavailable()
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
