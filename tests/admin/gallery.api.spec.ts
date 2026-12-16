import { expect, test } from '@playwright/test'
import { ACCESS_ASSERTION_HEADER } from '../../shared/admin'
import { ADMIN_GALLERY_API, GALLERY_API, type AlbumAdmin, type GalleryView, type PhotoAdmin } from '../../shared/gallery'
import { createFixtureRuntime, fixtureGiftBucket, seedGroup } from '../../scripts/rsvp-fixtures'
import { seedGallery } from '../../scripts/gallery-fixtures'
import { testPng } from '../../scripts/png-fixture'
import { adminGallery } from '../../worker/gallery/admin'
import { invitationApi } from '../../worker/public/rsvp/api'
import { sessionHeaders } from '../rsvp-fixtures'
import { publicGallery } from '../../worker/gallery/public'
import adminWorker from '../../worker/admin/index'
import type { GiftBucket, GiftDatabase } from '../../worker/gifts/storage'
import { call, fixture, runtime } from './helpers'
import type { GuestPhotoReview } from '../../shared/guestPhotos'

const albumInfo = { title: 'Álbum administrativo fictício', description: 'Descrição de teste', sortOrder: 0 }
const photoInfo = { title: 'Foto administrativa fictícia', label: 'Rótulo de teste', caption: 'Legenda fictícia', alt: 'Pixels fictícios', sortOrder: 5 }
const post = (path: string, body: object) => call('/gallery/' + path, { method: 'POST', body })
const patch = (path: string, body: object) => call('/gallery/' + path, { method: 'PATCH', body })
const list = async (album: string) => (await (await call(`/gallery/albums/${album}/items`)).json() as { items: PhotoAdmin[] }).items

function uploadRequest(id: string, version: number, body: Uint8Array<ArrayBuffer>, headers?: Record<string, string>) {
  const { origin, credentials } = runtime()
  return new Request(new URL(`${ADMIN_GALLERY_API}/items/${id}/image`, origin), {
    method: 'PUT', body, headers: { Origin: origin, 'If-Match': String(version), 'Content-Type': 'image/png',
      [ACCESS_ASSERTION_HEADER]: credentials.valid, ...headers },
  })
}

test('moderates guest submissions explicitly and protects the reserved album and legacy writes', async () => {
  const state = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await state.getD1Database('DB')
    const bucket = await fixtureGiftBucket(state, 'GALLERY_MEDIA')
    const { eventId, invitationId, token } = fixture('gallery')
    const [album, photo, media, batch, op] = Array.from({ length: 5 }, () => crypto.randomUUID())
    const image = Uint8Array.from(testPng()).buffer
    const key = `gallery/${media}.png`
    const now = Date.now()
    await bucket.put(key, image)
    await db.batch([
      db.prepare("INSERT INTO gallery_albums(id,event_id,title,description,visibility,published,created_at,updated_at,system_kind) VALUES (?,?,'Fotos Enviadas','',1,1,?,?,'guest_uploads')")
        .bind(album, eventId, now, now),
      db.prepare("INSERT INTO gallery_media(id,event_id,object_key,bytes,width,height,created_at) VALUES (?,?,?,?,1,1,?)").bind(media,eventId,key,image.byteLength,now),
      db.prepare("INSERT INTO gallery_items(id,event_id,album_id,title,label,caption,alt,created_at,updated_at) VALUES (?,?,?,'Foto enviada','','','Foto enviada por convidado',?,?)")
        .bind(photo,eventId,album,now,now),
      db.prepare('UPDATE gallery_items SET media_id=? WHERE id=?').bind(media,photo),
      db.prepare(`INSERT INTO guest_photo_submissions(id,event_id,invitation_id,album_id,media_id,batch_id,operation_id,receipt_hash,
        consent_version,consent_at,source_bytes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,lower(hex(randomblob(32))),'gallery-v1',?,1,?,?)`)
        .bind(photo,eventId,invitationId,album,media,batch,op,now,now,now),
    ])
    const route = '/gallery/submissions/' + photo
    const { credentials } = runtime()
    const guestOrigin = 'http://127.0.0.1'
    const session = await sessionHeaders(token, guestOrigin, req => invitationApi(req, new URL(req.url), db))
    const read = () => {
      const url = new URL(GALLERY_API + '/media/' + media, guestOrigin)
      return publicGallery(new Request(url, { headers: session }), url, { DB: db, GALLERY_MEDIA: bucket })
    }
    expect((await read()).status).toBe(404)
    expect((await call('/gallery/media/' + media, { jwt: null })).status).toBe(403)
    expect((await call('/gallery/media/' + media)).status).toBe(200)
    expect((await call('/gallery/submissions', { jwt: null })).status).toBe(403)
    const editorial = '/gallery/submissions?view=editorial&eventId=' + eventId + '&q=' + encodeURIComponent('Foto enviada')
    expect((await call(editorial, { jwt: null })).status).toBe(403)
    expect(await (await call(editorial)).json()).toMatchObject({ total: 1, items: [{ id: photo, status: 'PENDING_REVIEW' }] })
    expect((await post(`items/${photo}/position`, { version: 1, albumId: album, position: null })).status).toBe(409)
    expect((await post(`albums/${album}/position`, { version: 1, position: null })).status).toBe(409)
    const summary = '/gallery/summary?eventId=' + eventId
    expect((await call(summary, { jwt: null })).status).toBe(403)
    expect(await (await call(summary)).json()).toMatchObject({ submissions: { PENDING_REVIEW: 1 }, publicSubmissions: 0 })
    const waiting = await (await call('/gallery/submissions?status=PENDING_REVIEW&eventId=' + eventId + '&limit=1')).json() as { items: GuestPhotoReview[] }
    expect(waiting.items[0]).toMatchObject({ id: photo, published: false, albumPublished: true, status: 'PENDING_REVIEW', version: 1 })
    expect(waiting.items[0]).not.toHaveProperty('invitationId')
    expect((await post(`items/${photo}/publication`, { version: 1, published: true })).status).toBe(409)
    expect((await patch('albums/' + album, { ...albumInfo, version: 1 })).status).toBe(409)
    expect((await call('/gallery/albums/' + album, { method: 'DELETE', body: { version: 1 } })).status).toBe(409)
    const approve = { version: 1, action: 'APPROVE', title: 'Figura fictícia', alt: 'Pixels de teste', caption: 'Legenda de ensaio', visibility: 'INVITED' }
    expect((await call(route, { method: 'PATCH', jwt: null, body: approve })).status).toBe(403)
    const race = await Promise.all([credentials.valid, credentials.second].map(jwt => call(route, { method: 'PATCH', jwt, body: approve })))
    expect(race.map(response => response.status).sort()).toEqual([204, 409])
    expect((await read()).status).toBe(200)
    expect((await patch('submissions/' + photo, { version: 2, action: 'UNPUBLISH' })).status).toBe(204)
    expect((await read()).status).toBe(404)
    expect((await patch('submissions/' + photo, { ...approve, version: 3, visibility: 'PRIVATE' })).status).toBe(204)
    expect((await read()).status).toBe(404)
    expect((await patch('submissions/' + photo, { version: 4, action: 'DELETE' })).status).toBe(204)
    expect(await bucket.head(key)).toBeNull()
    expect((await read()).status).toBe(404)
    expect((await patch('submissions/' + photo, { ...approve, version: 5 })).status).toBe(409)
    const audit = await (await call('/gallery/submissions/audit?eventId=' + eventId)).json() as { items: { action: string; result: string; actor: string }[] }
    expect(audit.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: 'APPROVE', result: 'SUCCESS' }),
      expect.objectContaining({ action: 'APPROVE', result: 'REJECTED' }),
      expect.objectContaining({ action: 'DELETE', result: 'SUCCESS' }),
    ]))
    expect(new Set(audit.items.map(row => row.actor)).size).toBe(2)
  } finally { await state.dispose() }
})

test('creates a photo only with valid media, deduplicates retries and preserves media and privacy when moving', async () => {
  const eventId = fixture('contentOther').eventId
  const createAlbum = async (eventId: string, title: string, position: object | null = null) => {
    const response = await post('albums', { eventId, title, description: '', position })
    expect(response.status).toBe(201)
    return (await response.json() as { id: string }).id
  }
  const source = await createAlbum(eventId, 'Origem')
  const target = await createAlbum(eventId, 'Destino', { reference: source, side: 'before' })
  const foreign = await createAlbum(fixture('content').eventId, 'Outro evento')
  const albums = await (await call('/gallery/albums?eventId=' + eventId)).json() as { items: AlbumAdmin[] }
  expect(albums.items.map(album => album.id)).toEqual([target, source])
  const { origin, credentials } = runtime()
  const upload = (album: string, id: string, valid = true, jwt = credentials.valid, position?: { reference: string; side: string }) =>
    fetch(new URL(`${ADMIN_GALLERY_API}/albums/${album}/upload`, origin), {
      method: 'PUT', body: valid ? Uint8Array.from(testPng()) : Uint8Array.of(0, 1, 2),
      headers: { Origin: origin, 'Content-Type': 'image/png', 'X-Upload-Id': id,
        'X-Photo-Name': encodeURIComponent('Mídia fictícia'), [ACCESS_ASSERTION_HEADER]: jwt,
        ...(position && { 'X-Photo-Reference': position.reference, 'X-Photo-Side': position.side }) },
    })
  const first = crypto.randomUUID()
  expect((await upload(source, first, true, '')).status).toBe(403)
  expect((await upload(source, first, false)).status).toBe(400)
  expect(await list(source)).toEqual([])
  const duplicate = await Promise.all([upload(source, first), upload(source, first)])
  expect(duplicate.map(response => response.status).sort()).toEqual([200,201])
  const second = crypto.randomUUID()
  expect((await upload(source, second, true, credentials.valid, { reference: first, side: 'before' })).status).toBe(201)
  const find = async (id: string) => (await (await call('/gallery/items/' + id)).json()) as PhotoAdmin
  const initial = await find(first)
  expect((await list(source)).map(photo => photo.id)).toEqual([second, first])
  expect(initial).toMatchObject({ title: 'Mídia fictícia', label: 'Mídia fictícia', published: false, visibility: 'PRIVATE' })
  expect((await post(`items/${first}/publication`, { version: initial.version, published: true })).status).toBe(204)
  const version = (await find(first)).version
  const move = (albumId: string, position: object | null) => post(`items/${first}/position`, { version, albumId, position })
  expect((await move(foreign, null)).status).toBe(409)
  expect((await move(target, { reference: second, side: 'before' })).status).toBe(409)
  expect((await move(target, null)).status).toBe(204)
  expect((await move(source, null)).status).toBe(409)
  expect((await upload(source, first)).status).toBe(200)
  expect((await list(source)).map(photo => photo.id)).toEqual([second])
  const stored = (await list(target))[0]
  expect(stored).toMatchObject({ id: first, title: initial.title, label: initial.label, alt: initial.alt, caption: initial.caption,
    mediaId: initial.mediaId, albumId: target, published: true, visibility: 'PRIVATE' })
  const image = await call('/gallery/media/' + initial.mediaId)
  expect(image.status).toBe(200)
  expect(Buffer.from(await image.arrayBuffer()).length).toBeGreaterThan(0)
  expect(await (await call(`/gallery/albums/${target}/items?view=editorial&privacy=0&published=1&q=M%C3%ADdia`)).json())
    .toMatchObject({ total: 1, items: [{ id: first }] })
  expect(await (await call(`/gallery/albums/${target}/items?view=editorial&privacy=1`)).json()).toMatchObject({ total: 0 })
})

test('requires confirmation and unpublishes atomically when a move would expand the guest audience', async () => {
  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    const bucket = await fixtureGiftBucket(local, 'GALLERY_MEDIA')
    const group = await seedGroup(db, 'Movimentação de fotos fictícias')
    const albums = await seedGallery(db, bucket, group.eventId)
    const origin = 'http://127.0.0.1'
    const auth = (token: string) => sessionHeaders(token, origin, req => invitationApi(req, new URL(req.url), db))
    const guest = await auth(group.token)
    const other = await auth(fixture('contentOther').token)
    const read = async (id: string) => (await (await call('/gallery/items/' + id)).json()) as PhotoAdmin
    const publicRead = (path: string, headers?: Record<string, string>) => {
      const url = new URL(GALLERY_API + path, origin)
      return publicGallery(new Request(url, { headers }), url, { DB: db, GALLERY_MEDIA: bucket })
    }
    const moving = albums.private.items[1]
    const original = await read(moving.id)
    const move = (albumId: string, photo: PhotoAdmin, confirmed = false) => post(`items/${photo.id}/position`, {
      albumId, version: photo.version, position: null, ...(confirmed && { confirmUnpublish: true }),
    })
    const media = '/media/' + moving.mediaId
    expect((await publicRead(media, guest)).status).toBe(404)
    expect((await move(albums.public.id, original)).status).toBe(409)
    expect(await read(moving.id)).toEqual(original)
    expect((await move(albums.public.id, original, true)).status).toBe(204)
    const unpublished = await read(moving.id)
    expect(unpublished).toMatchObject({ albumId: albums.public.id, published: false, visibility: 'INVITED' })
    expect((await publicRead(media, guest)).status).toBe(404)
    const listing = await publicRead('/albums/' + albums.public.id, guest)
    expect(listing.status).toBe(200)
    expect((await listing.json() as GalleryView).items.map(item => item.id)).not.toContain(moving.id)
    expect((await post(`items/${moving.id}/publication`, { version: unpublished.version, published: true })).status).toBe(204)
    expect((await publicRead(media, guest)).status).toBe(200)
    expect((await publicRead(media)).status).toBe(404)
    expect((await publicRead(media, other)).status).toBe(404)

    // Legacy PUBLIC and INVITED have the same audience. Private and unpublished albums restrict it.
    expect((await move(albums.invited.id, await read(moving.id))).status).toBe(204)
    expect((await read(moving.id)).published).toBe(true)
    expect((await publicRead(media, guest)).status).toBe(200)
    expect((await move(albums.draft.id, await read(moving.id))).status).toBe(204)
    expect((await read(moving.id)).published).toBe(true)
    expect((await publicRead(media, guest)).status).toBe(404)
    expect((await move(albums.invited.id, await read(moving.id))).status).toBe(409)
    expect((await move(albums.private.id, await read(moving.id))).status).toBe(204)
    expect((await read(moving.id)).published).toBe(true)
    expect((await publicRead(media, guest)).status).toBe(404)

    const draft = await read(albums.private.items[3].id)
    expect((await move(albums.invited.id, draft)).status).toBe(204)
    expect((await read(draft.id)).published).toBe(false)
    expect((await publicRead('/media/' + draft.mediaId, guest)).status).toBe(404)

    const privatePhoto = await read(albums.private.items[0].id)
    const edit = { version: privatePhoto.version, albumId: albums.invited.id, privacy: 'INVITED',
      title: 'Foto atualizada', label: privatePhoto.label, caption: privatePhoto.caption, alt: privatePhoto.alt }
    expect((await call('/gallery/items/' + privatePhoto.id, {
      method: 'PATCH', body: { ...edit, confirmUnpublish: true }, jwt: null,
    })).status).toBe(403)
    expect((await patch('items/' + privatePhoto.id, edit)).status).toBe(409)
    expect(await read(privatePhoto.id)).toEqual(privatePhoto)
    expect((await patch('items/' + privatePhoto.id, { ...edit, confirmUnpublish: true })).status).toBe(204)
    expect(await read(privatePhoto.id)).toMatchObject({ albumId: albums.invited.id, title: edit.title,
      visibility: 'INVITED', published: false, mediaId: privatePhoto.mediaId })
    expect((await publicRead('/media/' + privatePhoto.mediaId, guest)).status).toBe(404)
  } finally { await local.dispose() }
})

test('manages gallery metadata, ordering, layouts and protected media without a rebuild', async () => {
  const eventId = fixture('gallery').eventId
  const input = { eventId, ...albumInfo }
  expect((await call('/gallery/albums', { jwt: null })).status).toBe(403)
  expect((await call('/gallery/albums', { jwt: 'invalid' })).status).toBe(403)
  const alternate = await adminWorker.fetch(new Request('http://localhost:4173/api/admin/gallery/albums',
    { headers: { [ACCESS_ASSERTION_HEADER]: runtime().credentials.valid } }), runtime().bindings as Parameters<typeof adminWorker.fetch>[1])
  expect(alternate.status).toBe(403)
  expect((await call('/gallery/albums', { method: 'POST', body: input, origin: 'https://other.example.invalid' })).status).toBe(403)
  expect((await post('albums', { ...input, visibility: 'PUBLIC' })).status).toBe(400)
  const create = await post('albums', input)
  expect(create.status).toBe(201)
  const { id: album } = await create.json() as { id: string }
  const albumPath = `albums/${album}`
  const albumRecord = await (await call('/gallery/' + albumPath)).json() as AlbumAdmin
  expect(albumRecord).toMatchObject({ visibility: 'PRIVATE', published: false, version: 1 })
  const inventory = '/gallery/albums?view=editorial&eventId=' + eventId + '&q=' + encodeURIComponent(albumInfo.title)
  expect((await call(inventory, { jwt: null })).status).toBe(403)
  expect(await (await call(inventory + '&published=0')).json()).toMatchObject({ total: 1, items: [{ id: album, photoCount: 0 }] })
  expect(await (await call(inventory + '&published=1')).json()).toMatchObject({ total: 0, items: [] })
  expect((await post(albumPath + '/visibility', { version: 1, visibility: 'PUBLIC' })).status).toBe(204)
  expect((await post(albumPath + '/publication', { version: 2, published: true })).status).toBe(204)
  expect((await patch(albumPath, { ...albumInfo, title: 'Álbum renomeado', version: 3 })).status).toBe(204)

  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    const bucket = await fixtureGiftBucket(local, 'GALLERY_MEDIA')
    const guestOrigin = 'http://127.0.0.1'
    const headers = await sessionHeaders(fixture('gallery').token, guestOrigin, req => invitationApi(req, new URL(req.url), db))
    const publicRequest = (path: string, authorized = true) => {
      const url = new URL(GALLERY_API + path, guestOrigin)
      return publicGallery(new Request(url, { headers: authorized ? headers : undefined }), url, { DB: db, GALLERY_MEDIA: bucket })
    }
    const makeItem = async (title: string) => {
      const created = await post(albumPath + '/items', { ...photoInfo, title })
      expect(created.status).toBe(201)
      const { id } = await created.json() as { id: string }
      const path = `items/${id}`
      expect((await list(album)).find(item => item.id === id)).toMatchObject({ visibility: 'PRIVATE', published: false, mediaId: null })
      expect((await post(path + '/publication', { version: 1, published: true })).status).toBe(409)
      expect((await fetch(uploadRequest(id, 1, new Uint8Array(testPng()), { [ACCESS_ASSERTION_HEADER]: '' }))).status).toBe(403)
      expect((await fetch(uploadRequest(id, 1, new TextEncoder().encode('<svg/>')))).status).toBe(400)
      const oversized = uploadRequest(id, 1, new Uint8Array(4 * 1024 * 1024 + 1))
      expect((await adminGallery(oversized, new URL(oversized.url), { DB: db, GALLERY_MEDIA: bucket }, 'a'.repeat(64))).status).toBe(400)
      const oversizedHeader = uploadRequest(id, 1, new Uint8Array(testPng()), { 'Content-Length': String(4 * 1024 * 1024 + 1) })
      expect((await adminGallery(oversizedHeader, new URL(oversizedHeader.url), { DB: db, GALLERY_MEDIA: bucket }, 'a'.repeat(64))).status).toBe(413)
      expect((await fetch(uploadRequest(id, 1, new Uint8Array(testPng())))).status).toBe(204)
      const { mediaId } = (await list(album)).find(item => item.id === id)!
      expect((await publicRequest(`/media/${mediaId}`)).status).toBe(404)
      const guestPreview = '/gallery/preview-media/' + mediaId + '?eventId=' + eventId
      expect((await call(guestPreview, { jwt: null })).status).toBe(403)
      expect((await call(guestPreview)).status).toBe(404)
      expect((await call(`/gallery/media/${mediaId}`, { jwt: null })).status).toBe(403)
      const preview = await call(`/gallery/media/${mediaId}`)
      expect(preview.status).toBe(200)
      expect(new TextDecoder().decode(await preview.arrayBuffer())).not.toContain('Synthetic metadata')
      expect((await post(path + '/visibility', { version: 2, visibility: 'PUBLIC' })).status).toBe(204)
      expect((await post(path + '/publication', { version: 3, published: true })).status).toBe(204)
      expect((await publicRequest(`/media/${mediaId}`)).status).toBe(200)
      const eligible = await call(guestPreview)
      expect(eligible.status).toBe(200)
      expect(eligible.headers.get('cache-control')).toBe('private, no-store')
      await eligible.arrayBuffer()
      expect((await call('/gallery/preview-media/' + mediaId + '?eventId=' + fixture('contentOther').eventId)).status).toBe(404)
      expect((await publicRequest(`/media/${mediaId}`, false)).status).toBe(404)
      return { id, mediaId, path }
    }
    const first = await makeItem(photoInfo.title)
    const second = await makeItem('Outra fotografia sintética')
    const previewPath = '/gallery/settings/' + eventId + '/preview'
    expect((await call(previewPath, { jwt: null })).status).toBe(403)
    expect(await (await call(previewPath)).json()).toMatchObject({
      album: { id: album }, items: expect.arrayContaining([expect.objectContaining({ id: first.id }), expect.objectContaining({ id: second.id })]),
    })
    expect((await post(second.path + '/publication', { version: 4, published: false })).status).toBe(204)
    expect((await publicRequest(`/media/${second.mediaId}`)).status).toBe(404)
    expect((await post(second.path + '/publication', { version: 5, published: true })).status).toBe(204)
    const items = await list(album)
    const last = items[1]
    expect((await post(`items/${last.id}/move`, { version: last.version, direction: 'up' })).status).toBe(204)
    const order = (await list(album)).map(item => item.id)
    expect(order).toEqual([items[1].id, items[0].id])
    const version = (await list(album)).find(item => item.id === first.id)!.version
    expect((await patch(first.path, { ...photoInfo, sortOrder: order.indexOf(first.id), caption: 'Legenda atualizada', alt: 'Descrição atualizada', version })).status).toBe(204)
    expect((await patch(`settings/${eventId}`, { version: 0, layout: 'MOSAIC', displayLabels: false })).status).toBe(204)
    expect((await patch(`settings/${eventId}`, { version: 0, layout: 'GRID', displayLabels: true })).status).toBe(409)
    const presentation = await (await publicRequest('/albums/' + album)).json() as GalleryView
    expect(presentation).toMatchObject({ album: { title: 'Álbum renomeado' }, layout: 'MOSAIC', displayLabels: false })
    expect(presentation.items.map(photo => photo.id)).toEqual(order)
    expect(presentation.items.find(photo => photo.id === first.id)).toMatchObject({ label: '', caption: 'Legenda atualizada', alt: 'Descrição atualizada' })
    const uploads = await Promise.all([
      fetch(uploadRequest(first.id, version + 1, new Uint8Array(testPng()))),
      fetch(uploadRequest(first.id, version + 1, new Uint8Array(testPng()))),
    ])
    expect(uploads.map(response => response.status).sort()).toEqual([204, 409])
    expect((await publicRequest(`/media/${first.mediaId}`)).status).toBe(404)
    expect(await bucket.head(`gallery/${first.mediaId}.png`)).toBeNull()
    expect((await call('/gallery/media/' + first.mediaId)).status).toBe(404)
    const replacement = (await list(album)).find(item => item.id === first.id)!
    expect(replacement.published).toBe(false)
    expect((await publicRequest(`/media/${replacement.mediaId}`)).status).toBe(404)
    expect((await post(first.path + '/publication', { version: replacement.version, published: true })).status).toBe(204)
    expect((await post(albumPath + '/publication', { version: 4, published: false })).status).toBe(204)
    expect((await list(album)).find(item => item.id === first.id)?.published).toBe(true)
    expect((await publicRequest(`/media/${replacement.mediaId}`)).status).toBe(404)
    expect(await (await call(previewPath)).json()).toBeNull()
    expect((await post(albumPath + '/publication', { version: 5, published: true })).status).toBe(204)
    expect((await publicRequest(`/media/${replacement.mediaId}`)).status).toBe(200)
    expect((await post(albumPath + '/visibility', { version: 6, visibility: 'PRIVATE' })).status).toBe(204)
    expect(await (await call('/gallery/' + albumPath + '?view=editorial')).json()).toMatchObject({ photoCount: 2, visiblePhotoCount: 0 })
    expect((await publicRequest(`/media/${replacement.mediaId}`)).status).toBe(404)
    expect((await call('/gallery/preview-media/' + replacement.mediaId + '?eventId=' + eventId)).status).toBe(404)
    expect(await (await call(previewPath)).json()).toBeNull()
    const expose = { version: 7, published: true, audience: 'INVITED' }
    expect((await call('/gallery/' + albumPath + '/publication', { method: 'POST', body: expose, jwt: null })).status).toBe(403)
    expect((await post(albumPath + '/publication', { ...expose, audience: 'PUBLIC' })).status).toBe(400)
    const attempts = await Promise.all([post(albumPath + '/publication', expose), post(albumPath + '/publication', expose)])
    expect(attempts.map(response => response.status).sort()).toEqual([204, 409])
    expect(await (await call('/gallery/' + albumPath)).json()).toMatchObject({ visibility: 'INVITED', published: true, version: 8 })
    expect(await (await call('/gallery/' + albumPath + '?view=editorial')).json()).toMatchObject({ photoCount: 2, visiblePhotoCount: 2 })
    expect(await (await publicRequest('/albums')).json()).toMatchObject({ items: expect.arrayContaining([expect.objectContaining({ id: album })]) })
    expect((await publicRequest(`/media/${replacement.mediaId}`)).status).toBe(200)
    expect((await publicRequest(`/media/${replacement.mediaId}`, false)).status).toBe(404)
    expect((await call('/gallery/' + albumPath, { method: 'DELETE', body: { version: 8 } })).status).toBe(204)
    expect(await bucket.head(`gallery/${second.mediaId}.png`)).toBeNull()
    expect((await call(`/gallery/media/${replacement.mediaId}`)).status).toBe(404)
    const audit = await (await call('/gallery/audit?limit=50')).json() as { items: { action: string; result: string }[] }
    expect(audit.items).toEqual(expect.arrayContaining([expect.objectContaining({ action: 'ALBUM_ARCHIVE', result: 'SUCCESS' }),
      expect.objectContaining({ action: 'MEDIA_ATTACH', result: 'REJECTED' }), expect.objectContaining({ action: 'SETTINGS', result: 'SUCCESS' })]))
    const prefix = 'Coleção fictícia para paginação'
    for (let order = 0; order < 9; order++) {
      expect((await post('albums', { ...input, title: prefix + ' ' + order, sortOrder: order })).status).toBe(201)
    }
    const drafts = '/gallery/albums?view=editorial&eventId=' + eventId + '&published=0&limit=8&q=' + encodeURIComponent(prefix)
    const firstPage = await (await call(drafts)).json() as { total: number; hasMore: boolean; items: AlbumAdmin[] }
    expect(firstPage).toMatchObject({ total: 9, hasMore: true })
    expect(firstPage.items.map(item => item.title)).toEqual(Array.from({ length: 8 }, (_, index) => prefix + ' ' + index))
    expect(await (await call(drafts + '&offset=8')).json()).toMatchObject({ total: 9, hasMore: false, items: [{ title: prefix + ' 8' }] })
  } finally { await local.dispose() }
})

test('recovers safely from R2 failure, lost D1 acknowledgement and retried cleanup', async () => {
  const create = await post('albums', { ...albumInfo, eventId: fixture('gallery').eventId })
  const { id: album } = await create.json()
  const created = await post(`albums/${album}/items`, photoInfo)
  const { id } = await created.json()
  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    const bucket = await fixtureGiftBucket(local, 'GALLERY_MEDIA')
    const actor = 'a'.repeat(64)
    const app = async (env: { DB: GiftDatabase; GALLERY_MEDIA: GiftBucket }) => {
      const request = uploadRequest(id, 1, new Uint8Array(testPng()))
      return adminGallery(request, new URL(request.url), env, actor)
    }
    const faultyBucket: GiftBucket = {
      get: key => bucket.get(key), delete: key => bucket.delete(key),
      async put(key, image, meta) { await bucket.put(key, image, meta); throw new Error('Synthetic R2 failure') },
    }
    expect((await app({ DB: db, GALLERY_MEDIA: faultyBucket })).status).toBe(503)
    expect((await list(album))[0].mediaId).toBeNull()
    const missedBatch: GiftDatabase = {
      prepare: sql => db.prepare(sql),
      async batch(statements) { await db.batch(statements); throw new Error('Synthetic lost D1 acknowledgement') },
    }
    expect((await app({ DB: missedBatch, GALLERY_MEDIA: bucket })).status).toBe(503)
    const active = (await list(album))[0]
    expect(active).toMatchObject({ version: 2, published: false })
    expect(await bucket.head(`gallery/${active.mediaId}.png`)).not.toBeNull()
    for (let i = 0; i < 2; i++) expect(await (await post('media/cleanup', {})).json()).toMatchObject({ pending: 0 })
    const { results } = await db.prepare("SELECT object_key AS key FROM gallery_media WHERE state = 'PURGED'").all<{ key: string }>()
    expect(results.length).toBeGreaterThan(0)
    for (const result of results) expect(await bucket.head(result.key)).toBeNull()
  } finally { await local.dispose() }
})
