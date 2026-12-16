import { ADMIN_GALLERY_API, GALLERY_IMAGE_BYTES, GALLERY_IMAGE_RATIO, GALLERY_IMAGE_SIDE,
  galleryLayouts, galleryVisibilities, type GalleryLayout, type GalleryPosition, type GalleryVisibility } from '../../shared/gallery'
import { isOpaqueId } from '../../shared/rsvp'
import { eventId, integer, pagination, search } from '../admin/inputs'
import { attachGiftImage, cleanupGiftMedia } from '../gifts/media'
import { normalizedPng } from '../gifts/png'
import { imageHeaders } from '../gifts/storage'
import { json, problem, sensitiveHeaders } from '../public/responses'
import { exactFields, readJson } from '../public/rsvp/validation'
import type { GalleryEnv } from './public'
import { GalleryRepository } from './repository'
import { adminGuestPhotos } from './guest-moderation'

const missing = () => problem(404, 'not_found')
const invalid = () => problem(400, 'invalid_input')
const unavailable = () => problem(503, 'temporarily_unavailable')
const conflict = () => problem(409, 'mutation_conflict')
const changed = (ok: boolean) => ok ? new Response(null, { status: 204, headers: sensitiveHeaders }) : conflict()
const albumFields = ['title', 'description', 'sortOrder']
const itemFields = ['title', 'label', 'caption', 'alt', 'sortOrder']

function text(value: unknown, max: number, multi = false) {
  if (typeof value !== 'string') return
  const trimmed = value.replace(/\r\n?/g, '\n').trim().normalize('NFC')
  if (Array.from(trimmed).length <= max && !/[\p{Cc}\p{Cf}]/u.test(multi ? trimmed.replaceAll('\n', '') : trimmed)) return trimmed
}

function metadata(fields: Record<string, unknown>) {
  const title = text(fields.title, 120)
  if (title && integer(fields.sortOrder) && fields.sortOrder <= 999999) return { title, sortOrder: fields.sortOrder }
}

function albumInput(fields: Record<string, unknown>) {
  const base = metadata(fields)
  const description = text(fields.description, 800, true)
  if (base && description !== undefined) return { ...base, description }
}

function itemInput(fields: Record<string, unknown>) {
  const base = metadata(fields)
  const label = text(fields.label, 120)
  const caption = text(fields.caption, 500, true)
  const alt = text(fields.alt, 160)
  if (base && label !== undefined && caption !== undefined && alt !== undefined) return { ...base, label, caption, alt: alt || base.title }
}

function positionInput(value: unknown): GalleryPosition | null | undefined {
  if (value === null) return null
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const fields = value as Record<string, unknown>
  const { reference, side } = fields
  if (exactFields(fields, ['reference', 'side']) && typeof reference === 'string' && isOpaqueId(reference)
    && (side === 'before' || side === 'after')) return { reference, side }
}

function uploadName(header: string | null) {
  if (!header || header.length > 2048) return
  try { return text(decodeURIComponent(header), 120) } catch { return undefined }
}

export async function adminGallery(request: Request, url: URL, env: GalleryEnv, actor: string) {
  const parts = url.pathname.slice(ADMIN_GALLERY_API.length + 1).split('/')
  const [group, id, action] = parts
  if (parts.length > 3) return missing()
  if (group === 'submissions') return adminGuestPhotos(request, url, env, actor, parts)
  const method = request.method
  const repo = new GalleryRepository(env.DB, actor, Date.now())
  try {
    if (method === 'GET') {
      if (group === 'settings' && eventId(id) && action === 'preview' && !url.search) {
        return await repo.settings(id) ? json(await repo.presentationPreview(id)) : missing()
      }
      if (group === 'summary' && parts.length === 1) {
        const event = url.searchParams.get('eventId')
        return url.searchParams.size === 1 && eventId(event) ? json(await repo.summary(event)) : invalid()
      }
      if (group === 'settings' && eventId(id) && parts.length === 2 && !url.search) {
        const settings = await repo.settings(id)
        return settings ? json({ ...settings, displayLabels: Boolean(settings.displayLabels) }) : missing()
      }
      if ((group === 'media' || group === 'preview-media') && isOpaqueId(id ?? '') && parts.length === 2) {
        const event = url.searchParams.get('eventId')
        const record = group === 'media' && !url.search ? await repo.preview(id)
          : group === 'preview-media' && url.searchParams.size === 1 && eventId(event) ? await repo.eligibleMedia(event, id) : null
        if (!record) return missing()
        if (!env.GALLERY_MEDIA) return unavailable()
        const object = await env.GALLERY_MEDIA.get(record.key)
        return object ? new Response(object.body, { headers: imageHeaders }) : missing()
      }
      if (group === 'items' && isOpaqueId(id ?? '') && parts.length === 2 && !url.search) {
        const photo = await repo.photo(id)
        return photo && !await repo.isGuestItem(id) ? json({ ...photo, ...await repo.ordering('item', photo) }) : missing()
      }
      const page = pagination(url.searchParams, group === 'albums' && !id ? ['eventId', 'view', 'q', 'published']
        : action === 'items' && group === 'albums' ? ['view','q','published','privacy']
          : group === 'albums' && !action ? ['view'] : [])
      if (!page) return invalid()
      if (group === 'audit' && parts.length === 1) return json(await repo.history(page.limit, page.offset))
      if (group !== 'albums') return missing()
      if (parts.length === 1) {
        const event = url.searchParams.get('eventId')
        if (event !== null && !eventId(event)) return invalid()
        const view = url.searchParams.get('view')
        if (view === 'editorial') {
          const q = url.searchParams.get('q')
          const term = q === null ? null : search(q)
          const published = url.searchParams.get('published')
          if (!event || term === undefined || (published !== null && published !== '0' && published !== '1')) return invalid()
          return json(await repo.editorialAlbums(event, page.limit, page.offset, term, published === null ? null : Number(published)))
        }
        if (view !== null || url.searchParams.has('q') || url.searchParams.has('published')) return invalid()
        return json(await repo.albums(event, page.limit, page.offset))
      }
      if (!isOpaqueId(id)) return missing()
      const album = await repo.album(id)
      if (!album) return missing()
      if (action === 'items') {
        if (url.searchParams.get('view') === 'editorial') {
          const q = url.searchParams.get('q')
          const term = q === null ? null : search(q)
          const published = url.searchParams.get('published')
          const privacy = url.searchParams.get('privacy')
          if (term === undefined || [published, privacy].some(value => value !== null && value !== '0' && value !== '1')) return invalid()
          return json(await repo.editorialPhotos(id, page.limit, page.offset, term, published === null ? null : Number(published),
            privacy === null ? null : Number(privacy)))
        }
        if (['view','q','published','privacy'].some(key => url.searchParams.has(key))) return invalid()
        return json(await repo.photos(id, page.limit, page.offset))
      }
      if (parts.length === 2 && url.searchParams.size === 1 && url.searchParams.get('view') === 'editorial') {
        return json({ ...album, ...await repo.ordering('album', album), ...await repo.albumPhotoCounts(album) })
      }
      return parts.length === 2 && !url.search ? json(album) : missing()
    }

    if (request.headers.get('origin') !== url.origin || url.search) return problem(403, 'request_denied')
    if (method === 'PUT' && group === 'albums' && isOpaqueId(id ?? '') && action === 'upload') {
      const operation = request.headers.get('X-Upload-Id')
      const title = uploadName(request.headers.get('X-Photo-Name'))
      if (!operation || !isOpaqueId(operation) || !title) return invalid()
      const reference = request.headers.get('X-Photo-Reference')
      const side = request.headers.get('X-Photo-Side')
      const position = positionInput(reference || side ? { reference, side } : null)
      if (position === undefined) return invalid()
      const album = await repo.album(id)
      if (!album) return missing()
      if (album.system) return conflict()
      if (await repo.uploadReceipt(album, operation)) return json({ id: operation })
      if (Number(request.headers.get('content-length')) > GALLERY_IMAGE_BYTES) return problem(413, 'invalid_gallery_image')
      if (!env.GALLERY_MEDIA) return unavailable()
      const image = await normalizedPng(request, { bytes: GALLERY_IMAGE_BYTES, side: GALLERY_IMAGE_SIDE, ratio: GALLERY_IMAGE_RATIO })
      if (!image) return problem(400, 'invalid_image')
      const asset = await repo.stageUpload(album, image)
      if (!asset) return conflict()
      try {
        await env.GALLERY_MEDIA.put(asset.key, image.data, { httpMetadata: { contentType: 'image/png' } })
        if (await repo.finishUpload(album, operation, title, asset, position)) return json({ id: operation }, 201)
        return await repo.uploadReceipt(album, operation) ? json({ id: operation }) : conflict()
      } finally {
        await repo.abandon(asset).catch(() => undefined)
        await cleanupGiftMedia(repo, env.GALLERY_MEDIA).catch(() => undefined)
      }
    }
    if (method === 'PUT' && group === 'items' && isOpaqueId(id ?? '') && action === 'image') {
      if (Number(request.headers.get('content-length')) > GALLERY_IMAGE_BYTES) return problem(413, 'invalid_gallery_image')
      const raw = request.headers.get('if-match') ?? ''
      const version = Number(raw)
      if (!/^\d+$/.test(raw) || !integer(version, 1)) return invalid()
      const item = await repo.photo(id)
      if (!item) return missing()
      if (await repo.isGuestItem(id)) return conflict()
      if (item.version !== version) { await repo.imageConflict(item); return conflict() }
      if (!env.GALLERY_MEDIA) return unavailable()
      const image = await normalizedPng(request, { bytes: GALLERY_IMAGE_BYTES, side: GALLERY_IMAGE_SIDE, ratio: GALLERY_IMAGE_RATIO })
      if (!image) return problem(400, 'invalid_image')
      return changed(await attachGiftImage(repo, env.GALLERY_MEDIA, item, version, image, item.alt))
    }
    if (!['POST', 'PATCH', 'DELETE'].includes(method)) return problem(405, 'method_not_allowed', { Allow: 'GET, POST, PATCH, PUT, DELETE' })
    const fields = await readJson(request, 8192)
    if (!fields) return invalid()

    if (group === 'media' && id === 'cleanup' && parts.length === 2 && method === 'POST') {
      if (!exactFields(fields, [])) return invalid()
      return env.GALLERY_MEDIA ? json(await cleanupGiftMedia(repo, env.GALLERY_MEDIA)) : unavailable()
    }
    if (group === 'settings' && eventId(id) && parts.length === 2 && method === 'PATCH') {
      if (!exactFields(fields, ['version', 'layout', 'displayLabels']) || !integer(fields.version)
        || !galleryLayouts.includes(fields.layout as GalleryLayout) || typeof fields.displayLabels !== 'boolean') return invalid()
      return changed(await repo.setSettings(id, fields.version, fields.layout as GalleryLayout, fields.displayLabels))
    }
    if (group === 'albums' && parts.length === 1 && method === 'POST') {
      const relative = Object.hasOwn(fields, 'position')
      const position = relative ? positionInput(fields.position) : undefined
      const input = albumInput(relative ? { ...fields, sortOrder: 0 } : fields)
      if (!input || !eventId(fields.eventId) || (relative && position === undefined)
        || !exactFields(fields, ['eventId', ...(relative ? ['title','description','position'] : albumFields)])) return invalid()
      if (input.title.toLowerCase() === 'fotos enviadas') return conflict()
      const record = crypto.randomUUID()
      return await repo.createAlbum(record, fields.eventId, input, position) ? json({ id: record }, 201) : conflict()
    }
    if ((group !== 'albums' && group !== 'items') || !isOpaqueId(id ?? '')) return missing()
    const type = group === 'albums' ? 'album' : 'item'
    const target = type === 'album' ? await repo.album(id) : await repo.photo(id)
    if (!target) return missing()
    if (type === 'item' && await repo.isGuestItem(id)) return conflict()
    if ('system' in target && target.system && (method === 'DELETE' || action === 'items' || !action
      || action === 'position' || (action === 'visibility' && fields.visibility === 'PUBLIC')
      || (action === 'visibility' && fields.visibility === 'PRIVATE' && target.published)
      || (action === 'publication' && (Object.hasOwn(fields, 'audience')
        || (fields.published === true && target.visibility !== 'INVITED'))))) return conflict()
    if (action === 'items' && method === 'POST' && 'description' in target) {
      const input = itemInput(fields)
      if (!input || !exactFields(fields, itemFields)) return invalid()
      const record = crypto.randomUUID()
      return await repo.createItem(record, target, input) ? json({ id: record }, 201) : conflict()
    }
    if (!integer(fields.version, 1)) return invalid()
    const version = fields.version
    if (action === 'position' && method === 'POST') {
      const photo = 'albumId' in target
      const position = positionInput(fields.position)
      const confirmUnpublish = Object.hasOwn(fields, 'confirmUnpublish')
      if (position === undefined || position?.reference === target.id
        || (confirmUnpublish && (!photo || fields.confirmUnpublish !== true || fields.albumId === target.albumId))
        || !exactFields(fields, ['version', 'position', ...(photo ? ['albumId'] : []), ...(confirmUnpublish ? ['confirmUnpublish'] : [])])
        || (photo && (typeof fields.albumId !== 'string' || !isOpaqueId(fields.albumId)))) return invalid()
      return changed(await repo.position(type, target, version, photo ? fields.albumId as string : target.eventId, position, confirmUnpublish))
    }
    if (parts.length === 2 && method === 'PATCH') {
      if (Object.hasOwn(fields, 'privacy')) {
        const photo = 'albumId' in target
        const privacy = galleryVisibilities.indexOf(fields.privacy as GalleryVisibility)
        const hasPosition = Object.hasOwn(fields, 'position')
        const confirmUnpublish = Object.hasOwn(fields, 'confirmUnpublish')
        const position = hasPosition ? positionInput(fields.position) : undefined
        if (privacy < 0 || (fields.privacy === 'PUBLIC' && target.visibility !== 'PUBLIC')
          || (hasPosition && position === undefined) || position?.reference === target.id
          || (confirmUnpublish && (!photo || fields.confirmUnpublish !== true || fields.albumId === target.albumId))
          || !exactFields(fields, ['title','version','privacy', ...(photo ? ['label','caption','alt','albumId'] : ['description']),
            ...(hasPosition ? ['position'] : []), ...(confirmUnpublish ? ['confirmUnpublish'] : [])])) return invalid()
        const input = photo ? itemInput({ ...fields, sortOrder: 0 }) : albumInput({ ...fields, sortOrder: 0 })
        if (!input || (photo && (!('label' in input) || !input.label))) return invalid()
        if (!photo && input.title.toLowerCase() === 'fotos enviadas') return conflict()
        const destination = photo ? fields.albumId : target.eventId
        if (typeof destination !== 'string' || (photo && !isOpaqueId(destination))) return invalid()
        const placement = hasPosition || (photo && destination !== target.albumId)
          ? { destination, position: position ?? null, confirmUnpublish } : undefined
        return changed(await repo.editPlacement(type,target,version,input,privacy,placement))
      }
      if ('description' in target) {
        const input = albumInput(fields)
        if (input?.title.toLowerCase() === 'fotos enviadas' && input.title !== target.title) return conflict()
        return input && exactFields(fields, ['version', ...albumFields]) ? changed(await repo.editAlbum(target, version, input)) : invalid()
      }
      const input = itemInput(fields)
      return input && exactFields(fields, ['version', ...itemFields]) ? changed(await repo.editItem(target, version, input)) : invalid()
    }
    if (action === 'visibility' && method === 'POST') {
      const level = galleryVisibilities.indexOf(fields.visibility as GalleryVisibility)
      return level >= 0 && exactFields(fields, ['version', 'visibility']) ? changed(await repo.setVisibility(type, target, version, level)) : invalid()
    }
    if (action === 'publication' && method === 'POST') {
      const withAudience = Object.hasOwn(fields, 'audience')
      if (!exactFields(fields, withAudience ? ['version', 'published', 'audience'] : ['version', 'published'])
        || typeof fields.published !== 'boolean'
        || (withAudience && (fields.published !== true || fields.audience !== 'INVITED'))) return invalid()
      return changed(await repo.publish(type, target, version, fields.published, withAudience))
    }
    if (action === 'move' && method === 'POST')
      return exactFields(fields, ['version', 'direction']) && (fields.direction === 'up' || fields.direction === 'down')
        ? changed(await repo.move(type, target, version, fields.direction === 'up' ? -1 : 1)) : invalid()
    if (method === 'DELETE' && (!action || (action === 'image' && 'albumId' in target))) {
      if (!exactFields(fields, ['version'])) return invalid()
      const saved = action === 'image' && 'albumId' in target ? await repo.removeImage(target, version) : await repo.archive(type, target, version)
      if (saved && env.GALLERY_MEDIA) await cleanupGiftMedia(repo, env.GALLERY_MEDIA).catch(() => undefined)
      return changed(saved)
    }
    return missing()
  } catch { return unavailable() }
}
