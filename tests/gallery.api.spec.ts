import { expect, test } from '@playwright/test'
import { GALLERY_API, INVITED_GALLERY_API, type GalleryAlbum, type GalleryView } from '../shared/gallery'
import { INVITATION_API, RSVP_CONTEXT_HEADER } from '../shared/rsvp'
import { galleryFixture } from './gallery-fixtures'
import { databaseRuntime, fixture } from './rsvp-fixtures'

const origin = 'http://127.0.0.1:4173'
const get = (path: string, headers?: Record<string, string>) => fetch(origin + path, { headers })
async function signIn(name: string, usable = true): Promise<Record<string, string>> {
  const response = await fetch(origin + INVITATION_API + '/session', {
    method: 'POST', headers: { Origin: origin, Authorization: `Bearer ${fixture(name).token}` },
  })
  expect(response.status).toBe(usable ? 200 : 404)
  if (!usable) return {}
  const { context } = await response.json() as { context: string }
  return { Cookie: response.headers.get('set-cookie')!.split(';')[0], [RSVP_CONTEXT_HEADER]: context }
}

test('enforces every album and photo visibility combination without disclosing private metadata', async () => {
  const albums = galleryFixture()
  const group = await signIn('gallery')
  const differentGroup = await signIn('gallerySecond')
  const differentEvent = await signIn('other')
  for (const api of [GALLERY_API, INVITED_GALLERY_API]) {
    const anonymous = await get(api + '/albums')
    expect(anonymous.status).toBe(404)
    expect((await get(api + '/albums/' + albums.public.id)).status).toBe(404)
    expect((await get(api + '/albums', differentEvent)).status).toBe(200)
    expect(await (await get(api + '/albums', differentEvent)).json()).toEqual({ items: [], hasMore: false })
    for (const auth of [group, differentGroup]) {
      const response = await get(api + '/albums', auth)
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      const { items } = await response.json() as { items: GalleryAlbum[] }
      expect(items.map(item => item.id)).toEqual([albums.public.id, albums.invited.id])
      for (const [key, album] of Object.entries(albums)) {
        const albumVisible = key === 'public' || key === 'invited'
        const albumResult = await get(`${api}/albums/${album.id}`, auth)
        expect(albumResult.status).toBe(albumVisible ? 200 : 404)
        if (albumVisible) {
          const gallery = await albumResult.json() as GalleryView
          expect(gallery.items.map(item => item.id)).toEqual(album.items.slice(1, 3).map(item => item.id))
          expect(Object.keys(gallery.items[0]).sort()).toEqual(['alt','caption','height','id','label','mediaId','title','width'])
        }
        for (const [level, photo] of album.items.entries()) {
          const photoPath = `${api}/media/${photo.mediaId}`
          const image = await get(photoPath, auth)
          const available = albumVisible && level >= 1 && level < 3
          expect(image.status).toBe(available ? 200 : 404)
          expect(image.headers.get('cache-control')).toBe('private, no-store')
          expect(image.headers.get('vary')).toContain(RSVP_CONTEXT_HEADER)
          expect(image.headers.get('etag')).toBeNull()
          if (available) expect(new Uint8Array(await image.arrayBuffer())[0]).toBe(137)
          expect((await get(photoPath)).status).toBe(404)
          expect((await get(photoPath, differentEvent)).status).toBe(404)
        }
      }
    }
  }
  const restricted = albums.invited.items[2].mediaId
  expect((await get(`${INVITED_GALLERY_API}/media/${restricted}`, { [RSVP_CONTEXT_HEADER]: group[RSVP_CONTEXT_HEADER]! })).status).toBe(404)
  expect((await get(`/gallery/${restricted}.png`)).status).toBe(404)
  expect((await get(`${GALLERY_API}/media/${restricted}?key=gallery`)).status).toBe(404)
  expect((await get('/api/admin/gallery/albums')).status).toBe(404)
  expect((await get(`${GALLERY_API}/albums?limit=1&limit=2`)).status).toBe(400)
})

test('keeps RSVP closed while allowing gallery reads, and rechecks invitation and event lifecycle', async () => {
  const { invited, public: publicAlbum } = galleryFixture()
  const group = await signIn('gallery')
  const other = await signIn('gallerySecond')
  const rsvp = await (await get(INVITATION_API + '/current', group)).json() as { readOnly: boolean; groupName: string; guests: { id: string }[] }
  expect(rsvp.readOnly).toBe(true)
  expect(rsvp.groupName).toBe(fixture('gallery').groupName)
  expect(rsvp.guests.some(guest => guest.id === fixture('gallerySecond').guests[0].id)).toBe(false)
  expect((await get(INVITATION_API + '/current', { ...group, [RSVP_CONTEXT_HEADER]: other[RSVP_CONTEXT_HEADER]! })).status).toBe(404)
  await signIn('galleryExpired', false)
  await signIn('galleryRevoked', false)
  const path = `${INVITED_GALLERY_API}/media/${invited.items[2].mediaId}`
  expect((await get(path, group)).status).toBe(200)
  const document = (headers: Record<string, string>) => fetch(origin + '/galeria', {
    headers: { Cookie: headers.Cookie }, redirect: 'manual',
  })
  expect((await document(group)).status).toBe(200)
  const runtime = databaseRuntime()
  try {
    const db = await runtime.getD1Database('DB')
    const { invitationId, eventId } = fixture('gallery')
    const row = await db.prepare('SELECT token_hash, expires_at FROM invitations WHERE id = ?').bind(invitationId)
      .first<{ token_hash: string; expires_at: number }>()
    for (const statement of [
      db.prepare("UPDATE invitations SET state = 'REVOKED' WHERE id = ?").bind(invitationId),
      db.prepare('UPDATE invitations SET expires_at = ? WHERE id = ?').bind(Date.now() - 1, invitationId),
      db.prepare('UPDATE invitations SET token_hash = ? WHERE id = ?').bind('f'.repeat(64), invitationId),
    ]) {
      await statement.run()
      try {
        expect((await get(path, group)).status).toBe(404)
        expect((await document(group)).status).toBe(302)
        expect((await get(path, other)).status).toBe(200)
      } finally {
        await db.prepare("UPDATE invitations SET state = 'ACTIVE', token_hash = ?, expires_at = ? WHERE id = ?")
          .bind(row!.token_hash, row!.expires_at, invitationId).run()
      }
    }
    const now = Date.now()
    await db.prepare('UPDATE events SET event_at = ?, shutdown_at = ? WHERE id = ?').bind(now - 500, now - 100, eventId).run()
    try {
      expect((await get(path, group)).status).toBe(404)
      expect((await document(group)).status).toBe(302)
      expect((await get(`${GALLERY_API}/media/${publicAlbum.items[2].mediaId}`)).status).toBe(404)
    } finally { await db.prepare('UPDATE events SET event_at = NULL, shutdown_at = NULL WHERE id = ?').bind(eventId).run() }
  } finally { await runtime.dispose() }
})
