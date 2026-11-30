import { toString as qrSvg } from 'qrcode/lib/browser.js'
import { ADMIN_GIFTS_API } from '../../shared/gifts'
import { isOpaqueId } from '../../shared/rsvp'
import type { AccessIdentity } from '../admin/access'
import { eventId, integer, pagination } from '../admin/inputs'
import { json, problem, sensitiveHeaders } from '../public/responses'
import { exactFields, guestName, readJson } from '../public/rsvp/validation'
import { GiftAdminRepository, type GiftFields } from './admin-repository'
import { attachGiftImage, cleanupGiftMedia } from './media'
import { normalizedPng } from './png'
import { ItemPixRepository } from './item-pix'
import type { PixBindings } from './pix'
import { imageHeaders, loopback, type GiftBucket, type GiftDatabase } from './storage'

export interface GiftAdminEnv extends PixBindings {
  DB: GiftDatabase
  GIFT_MEDIA?: GiftBucket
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
  const pix = new ItemPixRepository(env.DB, identity, now)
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
      if (parts.length === 1 && id === 'catalog') {
        const query = pagination(url.searchParams, ['q', 'published'])
        const raw = url.searchParams.get('q')
        const search = raw === null ? null : text(raw, 120)
        const published = url.searchParams.get('published')
        if (!query || search === undefined || (published !== null && published !== '0' && published !== '1')) return invalid()
        return json(await repo.catalogView(search, published === null ? null : Number(published), query.limit, query.offset))
      }
      if (!url.search && parts.length === 2 && id === 'catalog' && action === 'metrics') return json(await repo.catalogMetrics())
      if (parts.length === 1 && id === 'positions') {
        const event = url.searchParams.get('eventId')
        return url.searchParams.size === 1 && eventId(event) ? json(await repo.positions(event)) : invalid()
      }
      if (!url.search && parts.length === 1 && isOpaqueId(id)) {
        const gift = await repo.gift(id)
        return gift?.deletedAt === null ? json(gift) : missing()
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
      if (!url.search && parts.length === 2 && isOpaqueId(id) && action === 'pix') {
        const gift = await repo.gift(id)
        return gift && gift.deletedAt === null ? json(await pix.state(gift, loopback(url))) : missing()
      }
      if (parts.length === 3 && isOpaqueId(id) && action === 'pix' && step === 'qr') {
        const version = url.searchParams.get('version')
        if (url.searchParams.size !== 1 || !version || !/^[1-9]\d*$/.test(version) || !integer(Number(version), 1)) return invalid()
        const gift = await repo.gift(id)
        const payload = gift?.deletedAt === null && await pix.previewPayload(gift, Number(version), url, env)
        return payload ? new Response(await qrSvg(payload, { type: 'svg', margin: 4 }), {
          headers: { ...sensitiveHeaders, 'Content-Type': 'image/svg+xml' },
        }) : missing()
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
    if (parts.length === 3 && isOpaqueId(id) && action === 'pix' && method === 'POST'
      && (step === 'proposal' || step === 'approval' || step === 'revoke')) {
      const gift = await repo.gift(id)
      return gift && gift.deletedAt === null ? await pix.mutate(gift, step, fields, url, env) : missing()
    }
    if (!id || !isOpaqueId(id) || parts.length > 2 || !integer(fields.version, 1)) return invalid()
    const gift = await repo.gift(id)
    if (!gift || gift.deletedAt !== null) return missing()
    if (parts.length === 1 && method === 'PATCH') {
      const data = catalogInput(fields)
      if (!data || !exactFields(fields, [...giftKeys, 'version'])) return invalid()
      return editResult(await repo.edit(gift, fields.version, data))
    }
    if (parts.length === 2 && action === 'position' && method === 'PATCH') {
      const { referenceId, referenceVersion, position } = fields
      if (!exactFields(fields, ['version', 'referenceId', 'referenceVersion', 'position'])
        || typeof referenceId !== 'string' || !isOpaqueId(referenceId) || referenceId === gift.id || !integer(referenceVersion, 1)
        || (position !== 'before' && position !== 'after')) return invalid()
      return editResult(await repo.reposition(gift, fields.version, referenceId, referenceVersion, position === 'before' ? -1 : 1))
    }
    if (parts.length === 2 && action === 'publication' && method === 'POST') {
      if (!exactFields(fields, ['version', 'published']) || typeof fields.published !== 'boolean') return invalid()
      return editResult(await repo.publish(gift, fields.version, fields.published))
    }
    if (parts.length === 2 && action === 'image' && method === 'PATCH') {
      const alt = text(fields.alt, 160)
      if (!alt || !exactFields(fields, ['version', 'alt'])) return invalid()
      return editResult(await repo.editImageAlt(gift, fields.version, alt))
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
