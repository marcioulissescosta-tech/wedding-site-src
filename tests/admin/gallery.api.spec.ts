import { expect, test } from '@playwright/test'
import { ACCESS_ASSERTION_HEADER } from '../../shared/admin'
import { ADMIN_GALLERY_API, GALLERY_API, type AlbumAdmin, type GalleryView, type PhotoAdmin } from '../../shared/gallery'
import { createFixtureRuntime, fixtureGiftBucket } from '../../scripts/rsvp-fixtures'
import { testPng } from '../../scripts/png-fixture'
import { adminGallery } from '../../worker/gallery/admin'
import { invitationApi } from '../../worker/public/rsvp/api'
import { sessionHeaders } from '../rsvp-fixtures'
import { publicGallery } from '../../worker/gallery/public'
import adminWorker from '../../worker/admin/index'
import type { GiftBucket, GiftDatabase } from '../../worker/gifts/storage'
import { call, fixture, runtime } from './helpers'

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
      expect((await call(`/gallery/media/${mediaId}`, { jwt: null })).status).toBe(403)
      const preview = await call(`/gallery/media/${mediaId}`)
      expect(preview.status).toBe(200)
      expect(new TextDecoder().decode(await preview.arrayBuffer())).not.toContain('Synthetic metadata')
      expect((await post(path + '/visibility', { version: 2, visibility: 'PUBLIC' })).status).toBe(204)
      expect((await post(path + '/publication', { version: 3, published: true })).status).toBe(204)
      expect((await publicRequest(`/media/${mediaId}`)).status).toBe(200)
      expect((await publicRequest(`/media/${mediaId}`, false)).status).toBe(404)
      return { id, mediaId, path }
    }
    const first = await makeItem(photoInfo.title)
    const second = await makeItem('Outra fotografia sintética')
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
    const replacement = (await list(album)).find(item => item.id === first.id)!
    expect(replacement.published).toBe(false)
    expect((await publicRequest(`/media/${replacement.mediaId}`)).status).toBe(404)
    expect((await post(first.path + '/publication', { version: replacement.version, published: true })).status).toBe(204)
    expect((await post(albumPath + '/visibility', { version: 4, visibility: 'PRIVATE' })).status).toBe(204)
    expect((await publicRequest(`/media/${replacement.mediaId}`)).status).toBe(404)
    expect((await call('/gallery/' + albumPath, { method: 'DELETE', body: { version: 5 } })).status).toBe(204)
    expect(await bucket.head(`gallery/${second.mediaId}.png`)).toBeNull()
    expect((await call(`/gallery/media/${replacement.mediaId}`)).status).toBe(404)
    const audit = await (await call('/gallery/audit?limit=50')).json() as { items: { action: string; result: string }[] }
    expect(audit.items).toEqual(expect.arrayContaining([expect.objectContaining({ action: 'ALBUM_ARCHIVE', result: 'SUCCESS' }),
      expect.objectContaining({ action: 'MEDIA_ATTACH', result: 'REJECTED' }), expect.objectContaining({ action: 'SETTINGS', result: 'SUCCESS' })]))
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
