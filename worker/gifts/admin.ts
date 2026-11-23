import { ADMIN_GIFTS_API, PIX_CONFIRMATION } from '../../shared/gifts'
import { isOpaqueId } from '../../shared/rsvp'
import type { AccessIdentity } from '../admin/access'
import { eventId, integer, pagination } from '../admin/inputs'
import { json, problem, sensitiveHeaders } from '../public/responses'
import { tokenHash } from '../public/rsvp/security'
import { exactFields, guestName, readJson } from '../public/rsvp/validation'
import { GiftAdminRepository, type GiftFields } from './admin-repository'
import { attachGiftImage, cleanupGiftMedia } from './media'
import { normalizedPng } from './png'
import { pixKey, pixLabel } from './pix'
import { imageHeaders, loopback, type GiftBucket, type GiftDatabase } from './storage'

export interface GiftAdminEnv {
  DB: GiftDatabase
  GIFT_MEDIA?: GiftBucket
  GIFTS_PIX_LIVE_ENABLED?: string
}

const missing = () => problem(404, 'not_found')
const invalid = () => problem(400, 'invalid_input')
const unavailable = () => problem(503, 'temporarily_unavailable')
const conflict = () => problem(409, 'mutation_conflict')
const editResult = (saved: boolean) => saved ? new Response(null, { status: 204, headers: sensitiveHeaders }) : conflict()
const giftKeys = ['title', 'description', 'suggestedCents', 'sortOrder']

function text(value: unknown, maximum: number, multiline = false): string | undefined {
  if (typeof value !== 'string') return
  const clean = value.trim().replace(/\r\n?/g, '\n').normalize('NFC')
  if (clean && Array.from(clean).length <= maximum && !/[\p{Cc}\p{Cf}]/u.test(multiline ? clean.replaceAll('\n', '') : clean)) return clean
}

function catalogInput(fields: Record<string, unknown>): GiftFields | undefined {
  const title = guestName(fields.title)
  const description = text(fields.description, 1000, true)
  if (title && description && integer(fields.suggestedCents, 1) && fields.suggestedCents <= 9999999999
    && integer(fields.sortOrder) && fields.sortOrder <= 999999) return { title, description, suggestedCents: fields.suggestedCents, sortOrder: fields.sortOrder }
}

export async function adminGiftApi(request: Request, url: URL, env: GiftAdminEnv, identity: AccessIdentity): Promise<Response> {
  const parts = url.pathname === ADMIN_GIFTS_API ? [] : url.pathname.slice(ADMIN_GIFTS_API.length + 1).split('/')
  const [id, action, step] = parts
  const method = request.method
  const now = Date.now()
  const repo = new GiftAdminRepository(env.DB, identity.actor, now)
  if (method !== 'GET' && request.headers.get('origin') !== url.origin) return problem(403, 'request_denied')
  if (method !== 'GET' && url.search) return invalid()
  try {
    if (method === 'GET') {
      if (parts.length === 0) {
        const query = pagination(url.searchParams, ['eventId'])
        const event = url.searchParams.get('eventId')
        if (!query || (event !== null && !eventId(event))) return invalid()
        return json(await repo.catalog(event, query.limit, query.offset))
      }
      if (parts.length === 1 && id === 'contributions') {
        const query = pagination(url.searchParams, ['giftId', 'mode'])
        const gift = url.searchParams.get('giftId')
        const mode = url.searchParams.get('mode')
        if (!query || (gift !== null && !isOpaqueId(gift)) || (mode !== null && mode !== 'FREE' && mode !== 'INVITED')) return invalid()
        return json(await repo.contributions(gift, mode, query.limit, query.offset))
      }
      if (parts.length === 1 && id === 'audit') {
        const query = pagination(url.searchParams, [])
        return query ? json(await repo.history(query.limit, query.offset)) : invalid()
      }
      if (!url.search && parts.length === 2 && id === 'pix' && eventId(action)) {
        const settings = await repo.pix(action, identity.account)
        return settings ? json(settings) : missing()
      }
      if (!url.search && parts.length === 2 && isOpaqueId(id) && action === 'image') {
        const gift = await repo.gift(id)
        const image = gift && await repo.image(gift)
        if (!image) return missing()
        if (!env.GIFT_MEDIA) return unavailable()
        const object = await env.GIFT_MEDIA.get(image.key)
        return object ? new Response(object.body, { headers: imageHeaders }) : missing()
      }
      return missing()
    }

    if (method === 'PUT' && parts.length === 2 && isOpaqueId(id) && action === 'image') {
      if (!env.GIFT_MEDIA) return unavailable()
      const raw = request.headers.get('if-match') ?? ''
      const version = Number(raw)
      let alt: string | undefined
      try { alt = text(decodeURIComponent(request.headers.get('X-Gift-Alt') ?? ''), 160) } catch { return invalid() }
      if (!/^\d+$/.test(raw) || !integer(version, 1) || !alt) return invalid()
      const gift = await repo.gift(id)
      if (!gift || gift.deletedAt !== null) return missing()
      if (gift.version !== version) return conflict()
      const image = await normalizedPng(request)
      if (!image) return problem(400, 'invalid_image')
      return editResult(await attachGiftImage(repo, env.GIFT_MEDIA, gift, version, image, alt))
    }
    if (!['POST', 'PATCH', 'DELETE'].includes(method)) return problem(405, 'method_not_allowed', { Allow: 'GET, POST, PATCH, PUT, DELETE' })
    const fields = await readJson(request, 8192)
    if (!fields) return invalid()

    if (!parts.length && method === 'POST') {
      const data = catalogInput(fields)
      if (!data || !exactFields(fields, [...giftKeys, 'eventId']) || !eventId(fields.eventId)) return invalid()
      const gift = crypto.randomUUID()
      return await repo.create(gift, fields.eventId, data) ? json({ id: gift }, 201) : conflict()
    }
    if (parts.length === 2 && id === 'media' && action === 'cleanup' && method === 'POST') {
      if (!exactFields(fields, [])) return invalid()
      return env.GIFT_MEDIA ? json(await cleanupGiftMedia(repo, env.GIFT_MEDIA)) : unavailable()
    }
    if (parts.length === 3 && id === 'pix' && eventId(action) && method === 'POST' && (step === 'proposal' || step === 'approval')) {
      const local = loopback(url)
      if (!local && env.GIFTS_PIX_LIVE_ENABLED !== 'true') return problem(503, 'pix_production_locked')
      if (now - identity.issuedAt > 600_000) return problem(403, 'pix_session_stale')
      const key = pixKey(fields.key)
      if (!key || fields.confirmation !== PIX_CONFIRMATION) return invalid()
      if (step === 'proposal') {
        const receiver = pixLabel(fields.receiver, 25)
        const city = pixLabel(fields.city, 15)
        if (!exactFields(fields, ['version', 'key', 'receiver', 'city', 'published', 'confirmation']) || !integer(fields.version)
          || !receiver || !city || typeof fields.published !== 'boolean') return invalid()
        return editResult(await repo.propose(action, crypto.randomUUID(), fields.version, identity.account,
          await tokenHash(key), { receiver, city, published: fields.published }))
      }
      const proposal = fields.proposalId
      if (!exactFields(fields, ['proposalId', 'key', 'confirmation']) || typeof proposal !== 'string' || !isOpaqueId(proposal)) return invalid()
      return editResult(await repo.approve(action, proposal, identity.account, key, await tokenHash(key), local))
    }
    if (!id || !isOpaqueId(id) || parts.length > 2 || !integer(fields.version, 1)) return invalid()
    const gift = await repo.gift(id)
    if (!gift || gift.deletedAt !== null) return missing()
    if (parts.length === 1 && method === 'PATCH') {
      const data = catalogInput(fields)
      if (!data || !exactFields(fields, [...giftKeys, 'version'])) return invalid()
      return editResult(await repo.edit(gift, fields.version, data))
    }
    if (parts.length === 2 && action === 'publication' && method === 'POST') {
      if (!exactFields(fields, ['version', 'published']) || typeof fields.published !== 'boolean') return invalid()
      return editResult(await repo.publish(gift, fields.version, fields.published))
    }
    if (parts.length === 2 && ((action === 'archive' && method === 'POST') || (action === 'image' && method === 'DELETE'))) {
      if (!exactFields(fields, ['version'])) return invalid()
      const saved = action === 'archive' ? await repo.archive(gift, fields.version) : await repo.removeImage(gift, fields.version)
      if (saved && env.GIFT_MEDIA) await cleanupGiftMedia(repo, env.GIFT_MEDIA).catch(() => undefined)
      return editResult(saved)
    }
    return missing()
  } catch { return unavailable() }
}
