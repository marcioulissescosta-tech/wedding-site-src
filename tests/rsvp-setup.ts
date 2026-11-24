import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { createFixtureRuntime, fixtureGiftBucket, HOUR, seedGroup } from '../scripts/rsvp-fixtures'
import { seedGift } from '../scripts/gifts-fixtures'
import { seedGallery } from '../scripts/gallery-fixtures'
import { seedSiteContent, syntheticStory } from '../scripts/site-content-fixtures'

export default async function setup() {
  const state = process.env.RSVP_TEST_STATE
  if (!state) throw new Error('Missing isolated D1 test state.')
  execFileSync(process.execPath, [resolve('node_modules/wrangler/bin/wrangler.js'),
    'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', state], { stdio: 'pipe' })

  const runtime = createFixtureRuntime(state)
  try {
    const db = await runtime.getD1Database('DB')
    const now = Date.now()
    const gallery = await seedGroup(db, 'galeria após o RSVP', { deadline: now - HOUR })
    const fixtures = {
      gallery,
      gallerySecond: await seedGroup(db, 'galeria segundo grupo', { eventId: gallery.eventId }),
      galleryExpired: await seedGroup(db, 'galeria expirado', { eventId: gallery.eventId, expiry: now - HOUR }),
      galleryRevoked: await seedGroup(db, 'galeria revogado', { eventId: gallery.eventId, state: 'REVOKED' }),
      active: await seedGroup(db, 'ativo', { maxAttendees: 4 }),
      other: await seedGroup(db, 'independente', { guests: [{ type: 'REGISTERED', name: 'Pessoa fictícia C' }] }),
      expired: await seedGroup(db, 'expirado', { deadline: now - HOUR, expiry: now - HOUR }),
      revoked: await seedGroup(db, 'revogado', { deadline: now - HOUR, state: 'REVOKED' }),
      closed: await seedGroup(db, 'somente leitura', {
        deadline: now - HOUR, maxAdditional: 2,
        guests: [{ type: 'REGISTERED', name: 'Pessoa fictícia A' }, { type: 'ADDITIONAL', name: 'Acompanhante fictício' }],
      }),
      race: await seedGroup(db, 'concorrência', { maxAttendees: 1 }),
      giftClosed: await seedGroup(db, 'somente leitura para presentes', {
        deadline: now - HOUR, maxAdditional: 2,
        guests: [{ type: 'REGISTERED', name: 'Pessoa fictícia A' }, { type: 'ADDITIONAL', name: 'Acompanhante fictício' }],
      }),
      lifecycle: await seedGroup(db, 'ciclo de acompanhante', { maxAdditional: 2 }),
      unnamed: await seedGroup(db, 'sem nome', { guests: [{ type: 'ADDITIONAL', name: null }] }),
      nominal: await seedGroup(db, 'nominal', { maxAdditional: 0 }),
      revocable: await seedGroup(db, 'revogável'),
      expiring: await seedGroup(db, 'expiração'),
      rotating: await seedGroup(db, 'rotação'),
      boundary: await seedGroup(db, 'fronteira', { deadline: now + HOUR }),
      chromium: await seedGroup(db, 'Chromium'),
      edge: await seedGroup(db, 'Edge'),
      firefox: await seedGroup(db, 'Firefox'),
      webkit: await seedGroup(db, 'WebKit'),
      android: await seedGroup(db, 'Android'),
      ios: await seedGroup(db, 'iOS'),
    }
    process.env.RSVP_TEST_FIXTURES = JSON.stringify(fixtures)
    const gifts = {
      active: await seedGift(db, fixtures.active.eventId, 'Presente fictício com Pix', { pix: true }),
      closed: await seedGift(db, fixtures.giftClosed.eventId, 'Presente fictício após prazo'),
      hidden: await seedGift(db, fixtures.active.eventId, 'Presente fictício oculto', { published: false }),
    }
    process.env.GIFT_TEST_FIXTURES = JSON.stringify(gifts)
    process.env.GALLERY_TEST_FIXTURES = JSON.stringify(await seedGallery(db, await fixtureGiftBucket(runtime, 'GALLERY_MEDIA'), gallery.eventId))
    await seedSiteContent(db, fixtures.active.eventId, 'story', syntheticStory, true)
  } finally {
    await runtime.dispose()
  }
}
