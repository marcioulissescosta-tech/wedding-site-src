import { GIFTS_API, INVITED_GIFTS_API, type Gift, type GiftDetail, type Sender } from '../../shared/gifts'
import { isOpaqueId } from '../../shared/rsvp'
import { json, problem } from '../public/responses'
import { readSession } from '../public/rsvp/api'
import { authorizedSession } from '../public/rsvp/repository'
import { exactFields, guestName, readJson } from '../public/rsvp/validation'
import { checkGiftAbuse, giftProtection, type GiftAbuseBindings } from './abuse'
import { pixCode, pixKey, pixLabel } from './pix'
import { giftFields, giftIdentity, imageHeaders, loopback, publicGift, type GiftBucket, type GiftDatabase } from './storage'

export interface GiftPublicEnv extends GiftAbuseBindings {
  DB: GiftDatabase
  GIFT_MEDIA?: GiftBucket
  GIFTS_PIX_LIVE_ENABLED?: string
}

const switchedGift = publicGift.replaceAll('?1', '?3')
const validGuest = 'p.removed_at IS NULL AND p.admin_removed = 0 AND p.display_name IS NOT NULL'
const missing = () => problem(404, 'not_found')
const invalid = () => problem(400, 'invalid_input')
const unavailable = () => problem(404, 'invitation_unavailable')
const replay = `ON CONFLICT(id) DO UPDATE SET id = excluded.id WHERE gift_contributions.gift_id = excluded.gift_id
  AND gift_contributions.invitation_id IS excluded.invitation_id AND gift_contributions.guest_id IS excluded.guest_id
  AND (excluded.guest_id IS NOT NULL OR gift_contributions.sender_name = excluded.sender_name) RETURNING id`

export async function publicGiftApi(request: Request, url: URL, env: GiftPublicEnv): Promise<Response> {
  const invited = url.pathname.startsWith(`${INVITED_GIFTS_API}/`)
  const [name, subpath, ...rest] = url.pathname.slice((invited ? INVITED_GIFTS_API : GIFTS_API).length + 1).split('/')
  const db = env.DB
  const now = Date.now()
  if (rest.length || !name) return missing()
  const isSubmission = isOpaqueId(name) && (subpath === 'contributions' || (invited && subpath === 'senders'))
  if (isSubmission && request.method !== 'POST') return problem(405, 'method_not_allowed', { Allow: 'POST' })
  try {
    if (request.method === 'GET' && !invited) {
      if (name === 'protection' && subpath === undefined && !url.search) return json(giftProtection(url, env))
      if (name === 'catalog' && subpath === undefined) {
        const skip = url.searchParams.get('offset') ?? '0'
        if (!/^\d{1,5}$/.test(skip) || Number(skip) > 10000 || url.searchParams.size !== Number(url.searchParams.has('offset'))) return invalid()
        const { results } = await db.prepare(`SELECT ${giftFields} ${giftIdentity} WHERE ${publicGift}
          ORDER BY g.sort_order, g.id LIMIT 25 OFFSET ?2`).bind(now, Number(skip)).all<Gift>()
        return json({ items: results.slice(0, 24), hasMore: results.length > 24 })
      }
      if (url.search) return invalid()
      if (name === 'media' && subpath && isOpaqueId(subpath)) {
        const image = await db.prepare(`SELECT m.object_key AS key ${giftIdentity} WHERE ${publicGift} AND m.id = ?2`)
          .bind(now, subpath).first<{ key: string }>()
        if (!image) return missing()
        if (!env.GIFT_MEDIA) return problem(503, 'temporarily_unavailable')
        const object = await env.GIFT_MEDIA.get(image.key)
        return object ? new Response(object.body, { headers: imageHeaders }) : missing()
      }
      if (isOpaqueId(name) && subpath === undefined) {
        const row = await db.prepare(`SELECT ${giftFields}, x.key_uuid, x.receiver, x.city, x.test_only
          ${giftIdentity} LEFT JOIN gift_pix x ON x.event_id = e.id AND x.published = 1 AND x.test_only = ?3
          WHERE ${publicGift} AND g.id = ?2`).bind(now, name, loopback(url) ? 1 : 0)
          .first<Gift & { key_uuid: string | null; receiver: string | null; city: string | null; test_only: number }>()
        if (!row) return missing()
        const { key_uuid, receiver, city, test_only, ...gift } = row
        const showPix = (loopback(url) || (url.protocol === 'https:' && env.GIFTS_PIX_LIVE_ENABLED === 'true'
          && url.origin === env.GIFT_PUBLIC_ORIGIN)) && pixKey(key_uuid) && pixLabel(receiver, 25) === receiver && pixLabel(city, 15) === city
        const result: GiftDetail = { ...gift, pix: showPix && key_uuid && receiver && city ? {
          key: key_uuid, receiver, city, testOnly: test_only === 1, copyCode: pixCode(key_uuid, receiver, city, gift.suggestedCents),
        } : null }
        return json(result)
      }
      return missing()
    }
    if (!isSubmission) return missing()
    if (url.search || request.headers.get('origin') !== url.origin) return problem(403, 'request_denied')
    const fields = await readJson(request, 4096)
    if (!fields) return invalid()
    const senders = subpath === 'senders'
    if (!exactFields(fields, senders ? ['challenge'] : ['challenge', 'operationId', invited ? 'guestId' : 'name'])) return invalid()
    if (!senders && (typeof fields.operationId !== 'string' || !isOpaqueId(fields.operationId))) return invalid()
    const abuse = await checkGiftAbuse(request, url, db, env, senders ? 'gift_sender' : 'gift_submit', fields.challenge, now)
    if (abuse) return problem(abuse, abuse === 429 ? 'rate_limited' : abuse === 403 ? 'challenge_denied' : 'protection_unavailable')
    if (invited) {
      const session = await readSession(request, url)
      if (!session) return unavailable()
      if (senders) {
        const { results } = await db.prepare(`WITH auth AS (${authorizedSession})
          SELECT p.id, p.display_name AS name FROM auth a JOIN gifts g ON g.event_id = a.event_id
          JOIN events e ON e.id = g.event_id LEFT JOIN guests p ON p.invitation_id = a.id AND ${validGuest}
          WHERE g.id = ?4 AND ${switchedGift} ORDER BY p.display_name, p.id`).bind(session.context, session.hash, now, name)
          .all<{ id: string | null; name: string | null }>()
        if (!results.length) return unavailable()
        const identified = results.flatMap<Sender>(row => row.id && row.name ? [{ id: row.id, name: row.name }] : [])
        return json({ senders: identified })
      }
      if (typeof fields.guestId !== 'string' || !isOpaqueId(fields.guestId)) return invalid()
      const registered = await db.prepare(`WITH auth AS (${authorizedSession})
        INSERT INTO gift_contributions(id, gift_id, invitation_id, guest_id, sender_name, declared_at)
        SELECT ?5, g.id, a.id, p.id, p.display_name, ?3 FROM auth a JOIN gifts g ON g.event_id = a.event_id
        JOIN events e ON e.id = g.event_id JOIN guests p ON p.invitation_id = a.id
        WHERE g.id = ?4 AND p.id = ?6 AND ${validGuest} AND ${switchedGift} ${replay}`)
        .bind(session.context, session.hash, now, name, fields.operationId as string, fields.guestId).first()
      return registered ? json({ status: 'DECLARED' }, 201) : unavailable()
    }
    const visitor = guestName(fields.name)
    if (!visitor) return invalid()
    const inserted = await db.prepare(`INSERT INTO gift_contributions(id, gift_id, sender_name, declared_at)
      SELECT ?3, g.id, ?4, ?1 FROM gifts g JOIN events e ON e.id = g.event_id
      WHERE g.id = ?2 AND ${publicGift} ${replay}`).bind(now, name, fields.operationId as string, visitor).first()
    return inserted ? json({ status: 'DECLARED' }, 201) : problem(409, 'declaration_unavailable')
  } catch { return problem(503, 'temporarily_unavailable') }
}
