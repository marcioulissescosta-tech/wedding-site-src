import type { createFixtureRuntime } from './rsvp-fixtures.ts'
import type { GiftBucket } from '../worker/gifts/storage.ts'
import { testPng } from './png-fixture.ts'

type Database = Awaited<ReturnType<ReturnType<typeof createFixtureRuntime>['getD1Database']>>

export async function seedGallery(db: Database, bucket: GiftBucket, eventId: string) {
  if (!eventId.startsWith('fixture-')) throw new Error('A galeria de teste exige um evento fictício.')
  const now = Date.now()
  const image = Uint8Array.from(testPng()).buffer
  const create = async (rank: number, title: string, published: boolean) => {
    const id = crypto.randomUUID()
    await db.prepare(`INSERT INTO gallery_albums(id,event_id,title,description,sort_order,visibility,published,created_at,updated_at)
      VALUES (?,?,?,'Álbum fictício',?,?,?,?,?)`).bind(id, eventId, title, 2 - rank, rank, Number(published), now, now).run()
    const items = []
    for (const level of [0, 1, 2, 3]) {
      const photo = { id: crypto.randomUUID(), mediaId: crypto.randomUUID(), title: `Foto sintética ${rank}-${level}`, alt: `Pixels sintéticos ${rank}-${level}` }
      const key = `gallery/${photo.mediaId}.png`
      await bucket.put(key, image, { httpMetadata: { contentType: 'image/png' } })
      await db.batch([
        db.prepare('INSERT INTO gallery_media(id,event_id,object_key,bytes,width,height,created_at) VALUES (?,?,?,?,2,1,?)')
          .bind(photo.mediaId, eventId, key, image.byteLength, now),
        db.prepare(`INSERT INTO gallery_items(id,event_id,album_id,title,label,caption,alt,sort_order,visibility,created_at,updated_at)
          VALUES (?,?,?,?,'Rótulo fictício','Legenda fictícia',?,?,?,?,?)`).bind(
          photo.id, eventId, id, photo.title, photo.alt, level, Math.min(level, 2), now, now),
        db.prepare('UPDATE gallery_items SET media_id = ?, published = ? WHERE id = ?').bind(photo.mediaId, Number(level !== 3), photo.id),
      ])
      items.push(photo)
    }
    return { id, title, items }
  }
  return {
    private: await create(0, 'Álbum fictício privado', true),
    invited: await create(1, 'Álbum fictício de convidados', true),
    public: await create(2, 'Álbum fictício público', true),
    draft: await create(2, 'Álbum fictício despublicado', false),
  }
}
