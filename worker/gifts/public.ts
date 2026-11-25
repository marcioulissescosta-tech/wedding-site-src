import { GIFTS_API, INVITED_GIFTS_API, type Gift, type GiftDetail, type Sender } from '../../shared/gifts'
import { isOpaqueId } from '../../shared/rsvp'
import { json, problem } from '../public/responses'
import { readSession } from '../public/rsvp/api'
import { authorizedSession } from '../public/rsvp/repository'
import { exactFields, guestName, readJson } from '../public/rsvp/validation'
import { checkGiftAbuse, type GiftAbuseBindings } from './abuse'
import { attachDeclarationMessage, recordDeclaration, switchedGift, validGuest } from './declarations'
import { submissionIntent } from './message-input'
import { pixFingerprint, verifyPix, type PixBindings, type PixMaterial } from './pix'
import { giftFields, giftIdentity, imageHeaders, loopback, publicGift, type GiftBucket, type GiftDatabase } from './storage'

export interface GiftPublicEnv extends GiftAbuseBindings, PixBindings {
  DB: GiftDatabase
  GIFT_MEDIA?: GiftBucket
  GIFT_MURAL_LIVE_ENABLED?: string
}

const missing = () => problem(404, 'not_found')
const invalid = () => problem(400, 'invalid_input')
const unavailable = () => problem(404, 'invitation_unavailable')

export async function publicGiftApi(request: Request, url: URL, env: GiftPublicEnv, eventId: string): Promise<Response> {
  const invited = url.pathname.startsWith(`${INVITED_GIFTS_API}/`)
  const [name, subpath, ...rest] = url.pathname.slice((invited ? INVITED_GIFTS_API : GIFTS_API).length + 1).split('/')
  const db = env.DB
  const now = Date.now()
  if (rest.length || !name) return missing()
  const isSubmission = isOpaqueId(name) && (subpath === 'contributions' || subpath === 'message' || (invited && subpath === 'senders'))
  if (isSubmission && request.method !== 'POST') return problem(405, 'method_not_allowed', { Allow: 'POST' })
  try {
    if (request.method === 'GET' && !invited) {
      if (name === 'catalog' && subpath === undefined) {
        const skip = url.searchParams.get('offset') ?? '0'
        if (!/^\d{1,5}$/.test(skip) || Number(skip) > 10000 || url.searchParams.size !== Number(url.searchParams.has('offset'))) return invalid()
        const { results } = await db.prepare(`SELECT ${giftFields} ${giftIdentity} WHERE ${publicGift} AND g.event_id = ?3
          ORDER BY g.sort_order, g.id LIMIT 25 OFFSET ?2`).bind(now, Number(skip), eventId).all<Gift>()
        return json({ items: results.slice(0, 24), hasMore: results.length > 24 })
      }
      if (url.search) return invalid()
      if (name === 'media' && subpath && isOpaqueId(subpath)) {
        const image = await db.prepare(`SELECT m.object_key AS key ${giftIdentity} WHERE ${publicGift} AND m.id = ?2 AND g.event_id = ?3`)
          .bind(now, subpath, eventId).first<{ key: string }>()
        if (!image) return missing()
        if (!env.GIFT_MEDIA) return problem(503, 'temporarily_unavailable')
        const object = await env.GIFT_MEDIA.get(image.key)
        return object ? new Response(object.body, { headers: imageHeaders }) : missing()
      }
      if (isOpaqueId(name) && subpath === undefined) {
        const row = await db.prepare(`SELECT ${giftFields}, x.kind, x.receiver, x.payload, x.bank_url AS bankUrl,
          x.fingerprint, x.test_only AS testOnly ${giftIdentity}
          LEFT JOIN gift_item_pix x ON x.gift_id = g.id AND x.event_id = g.event_id
            AND x.state = 'PUBLISHED' AND x.cents = g.suggested_cents AND x.currency = 'BRL' AND x.test_only = ?3
          WHERE ${publicGift} AND g.id = ?2 AND g.event_id = ?4`).bind(now, name, Number(loopback(url)), eventId)
          .first<Gift & (PixMaterial | { kind: null; receiver: null; payload: null; bankUrl: null }) & { fingerprint: string | null; testOnly: number }>()
        if (!row) return missing()
        const { kind, receiver, payload, bankUrl, fingerprint, testOnly, ...gift } = row
        const result: GiftDetail = { ...gift, pix: null }
        if (kind && receiver && payload && (loopback(url) || url.origin === env.GIFT_PUBLIC_ORIGIN)) {
          const material = { kind, receiver, payload, bankUrl }
          if (fingerprint === await pixFingerprint(material, eventId, gift.id, gift.suggestedCents)
            && await verifyPix(material, gift.id, gift.suggestedCents, url, env))
            result.pix = { kind, receiver, cents: gift.suggestedCents, copyCode: payload, testOnly: Boolean(testOnly) }
        }
        return json(result)
      }
      return missing()
    }
    if (!isSubmission) return missing()
    if (url.search || request.headers.get('origin') !== url.origin) return problem(403, 'request_denied')
    const fields = await readJson(request, 8192)
    if (!fields) return invalid()
    const senders = subpath === 'senders'
    const attach = subpath === 'message'
    const enhanced = attach || Object.hasOwn(fields, 'message') || Object.hasOwn(fields, 'receipt')
    const keys = senders ? ['challenge'] : ['challenge', 'operationId', ...(invited ? ['guestId'] : attach ? [] : ['name']),
      ...(enhanced ? ['receipt', 'message'] : [])]
    if (!exactFields(fields, keys)) return invalid()
    const operation = fields.operationId
    if (!senders && (typeof operation !== 'string' || !isOpaqueId(operation))) return invalid()
    const intent = enhanced ? await submissionIntent(fields.receipt, fields.message, attach) : undefined
    if (enhanced && !intent) return invalid()
    const abuse = await checkGiftAbuse(request, url, db, env, senders ? 'gift_sender' : 'gift_submit', fields.challenge, now)
    if (abuse) return problem(abuse, abuse === 429 ? 'rate_limited' : abuse === 403 ? 'challenge_denied' : 'protection_unavailable')
    const session = await readSession(request, url)
    if (!session) return unavailable()
    if (invited) {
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
      const sender = { ...session, guestId: fields.guestId }
      const registered = attach
        ? await attachDeclarationMessage(db, name, operation as string, now, intent!, sender)
        : await recordDeclaration(db, name, operation as string, sender, now, intent)
      return registered ? declared(Boolean(intent?.input)) : unavailable()
    }
    if (attach) return await attachDeclarationMessage(db, name, operation as string, now, intent!, session)
      ? declared(true) : problem(409, 'declaration_unavailable')
    const visitor = guestName(fields.name)
    if (!visitor) return invalid()
    const inserted = await recordDeclaration(db, name, operation as string, { ...session, name: visitor }, now, intent)
    return inserted ? declared(Boolean(intent?.input)) : problem(409, 'declaration_unavailable')
  } catch { return problem(503, 'temporarily_unavailable') }
}

const declared = (message: boolean) => json(message ? { status: 'DECLARED', messageSaved: true } : { status: 'DECLARED' }, 201)
