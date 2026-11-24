import { createFixtureRuntime, fixtureGiftBucket, HOUR, seedGroup } from './rsvp-fixtures.ts'
import { seedGift, seedGiftMessage } from './gifts-fixtures.ts'
import { seedGallery } from './gallery-fixtures.ts'
import { seedSiteContent, syntheticStory } from './site-content-fixtures.ts'

async function main() {
  const command = process.argv[2]
  if (!['seed', 'reset'].includes(command)) throw new Error('Comando local inválido.')
  const runtime = createFixtureRuntime()
  try {
    const db = await runtime.getD1Database('DB')
    if (command === 'reset') {
      const bucket = await fixtureGiftBucket(runtime)
      const assets = await db.prepare("SELECT object_key AS key FROM gift_media WHERE event_id GLOB 'fixture-*'").all()
      // Delete private fixture objects before deleting their tracked keys in D1.
      for (const asset of assets.results as { key: string }[]) await bucket.delete(asset.key)
      const gallery = await fixtureGiftBucket(runtime, 'GALLERY_MEDIA')
      const photos = await db.prepare("SELECT object_key AS key FROM gallery_media WHERE event_id GLOB 'fixture-*'").all()
      for (const photo of photos.results as { key: string }[]) await gallery.delete(photo.key)
      await db.prepare("DELETE FROM events WHERE id GLOB 'fixture-*'").run()
      console.log('Registros fictícios locais removidos.')
      return
    }
    const now = Date.now()
    const fixtures = await Promise.all([
      seedGroup(db, 'aberto', { now }),
      seedGroup(db, 'somente leitura', { now, deadline: now - HOUR }),
      seedGroup(db, 'revogado', { now, state: 'REVOKED' }),
      seedGroup(db, 'expirado', { now, expiry: now - HOUR }),
      seedGroup(db, 'independente', { now, guests: [{ name: 'Pessoa fictícia C', type: 'REGISTERED' }] }),
    ])
    const gift = await seedGift(db, fixtures[0].eventId, 'Presente fictício da lista', { pix: true })
    await seedGiftMessage(db, gift.id, 'Votos fictícios enviados em privado.', false)
    await seedGiftMessage(db, gift.id, 'Votos fictícios para revisão no mural.', true)
    await seedGift(db, fixtures[1].eventId, 'Presente fictício com RSVP encerrado')
    await seedGallery(db, await fixtureGiftBucket(runtime, 'GALLERY_MEDIA'), fixtures[0].eventId)
    await seedSiteContent(db, fixtures[0].eventId, 'story', syntheticStory)
    console.log('Links fictícios apenas para uso neste terminal local.')
    for (const { groupName, token } of fixtures) console.log(`${groupName}  http://127.0.0.1:5173/convite#${token}`)
  } finally {
    await runtime.dispose()
  }
}

void main().catch(() => {
  console.error('Não foi possível preparar as fixtures locais. Execute npm run db:migrate e confira a configuração local.')
  process.exitCode = 1
})
