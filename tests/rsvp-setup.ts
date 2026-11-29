import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { createFixtureRuntime, fixtureGiftBucket, HOUR, seedGroup } from '../scripts/rsvp-fixtures'
import { seedGift, seedGiftMessage } from '../scripts/gifts-fixtures'
import { seedGallery } from '../scripts/gallery-fixtures'
import { seedSiteContent, syntheticEventExtras, syntheticStory } from '../scripts/site-content-fixtures'

export default async function setup() {
  const state = process.env.RSVP_TEST_STATE
  if (!state) throw new Error('Missing isolated D1 test state.')
  execFileSync(process.execPath, [resolve('node_modules/wrangler/bin/wrangler.js'),
    'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', state], { stdio: 'pipe' })

  const runtime = createFixtureRuntime(state)
  try {
    const db = await runtime.getD1Database('DB')
    const now = Date.now()
    const browserGroup = (name: string) => seedGroup(db, name, { maxAttendees: 4, maxAdditional: 2, guests: [
      { name: 'Pessoa fictícia A', type: 'REGISTERED', status: 'PENDING' },
      { name: 'Pessoa fictícia B', type: 'REGISTERED', status: 'CONFIRMED' },
      { name: 'Pessoa fictícia C', type: 'REGISTERED', status: 'DECLINED' },
    ] })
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
      race: await seedGroup(db, 'concorrência', { maxAttendees: 1, maxAdditional: 2 }),
      raceAdd: await seedGroup(db, 'concorrência ao confirmar acompanhantes', { maxAttendees: 1, maxAdditional: 2 }),
      slotRace: await seedGroup(db, 'duas abas', { maxAttendees: 4, maxAdditional: 2 }),
      giftClosed: await seedGroup(db, 'somente leitura para presentes', {
        deadline: now - HOUR, maxAdditional: 2,
        guests: [{ type: 'REGISTERED', name: 'Pessoa fictícia A' }, { type: 'ADDITIONAL', name: 'Acompanhante fictício' }],
      }),
      lifecycle: await seedGroup(db, 'ciclo de acompanhante', { maxAdditional: 2 }),
      unnamed: await seedGroup(db, 'registros legados', { maxAdditional: 2, guests: [
        { type: 'ADDITIONAL', name: null, status: 'PENDING' }, { type: 'ADDITIONAL', name: 'Pessoa fictícia recusada', status: 'DECLINED' },
      ] }),
      nominal: await seedGroup(db, 'nominal', { maxAdditional: 0 }),
      stationeryEmpty: await seedGroup(db, 'Família fictícia sem nominais', { guests: [] }),
      stationeryDeclined: await seedGroup(db, 'Família fictícia com recusas', { maxAdditional: 2, guests: [
        { type: 'REGISTERED', name: 'Pessoa fictícia D', status: 'DECLINED' },
      ] }),
      revocable: await seedGroup(db, 'revogável'),
      expiring: await seedGroup(db, 'expiração'),
      rotating: await seedGroup(db, 'rotação'),
      boundary: await seedGroup(db, 'fronteira', { deadline: now + HOUR }),
      chromium: await browserGroup('Chromium'),
      edge: await browserGroup('Edge'),
      firefox: await browserGroup('Firefox'),
      webkit: await browserGroup('WebKit'),
      android: await browserGroup('Android'),
      ios: await browserGroup('iOS'),
      muralPages: await seedGroup(db, 'Paginação do Mural para navegadores'),
    }
    const muralGroups: Record<string, Awaited<ReturnType<typeof seedGroup>>> = {}
    const muralEvent = await seedGroup(db, 'Mural para navegadores')
    const muralGift = await seedGift(db, muralEvent.eventId, 'Presente fictício para mural')
    const message = await seedGiftMessage(db, muralGift.id, 'Recado fictício <b>em texto</b>.', true)
    const publishedAt = Date.now()
    await db.prepare("UPDATE gift_messages SET moderation_status='APPROVED', moderated_at=?, published_at=?, moderated_by=? WHERE id=?")
      .bind(publishedAt, publishedAt, 'a'.repeat(64), message).run()
    for (const browser of ['chromium', 'edge', 'firefox', 'webkit', 'android', 'ios'])
      muralGroups['mural-' + browser] = await seedGroup(db, 'Mural ' + browser, { eventId: muralEvent.eventId })
    const pageGift = await seedGift(db, fixtures.muralPages.eventId, 'Presente fictício para páginas do mural')
    const pageTime = Date.now()
    const messages = []
    for (let n = 1; n <= 26; n++) {
      const time = pageTime - n
      messages.push(await seedGiftMessage(db, pageGift.id, 'Recado da página ' + n, true, time))
    }
    await db.batch(messages.map((id, index) => db.prepare(`UPDATE gift_messages SET moderation_status='APPROVED',
      moderated_at=?1, published_at=?1, moderated_by=?2 WHERE id=?3`).bind(pageTime - index - 1, 'a'.repeat(64), id)))
    process.env.RSVP_TEST_FIXTURES = JSON.stringify({ ...fixtures, ...muralGroups })
    const gifts = {
      active: await seedGift(db, fixtures.active.eventId, 'Presente fictício com Pix', { pix: true }),
      closed: await seedGift(db, fixtures.giftClosed.eventId, 'Presente fictício após prazo'),
      hidden: await seedGift(db, fixtures.active.eventId, 'Presente fictício oculto', { published: false }),
    }
    process.env.GIFT_TEST_FIXTURES = JSON.stringify(gifts)
    process.env.GALLERY_TEST_FIXTURES = JSON.stringify(await seedGallery(db, await fixtureGiftBucket(runtime, 'GALLERY_MEDIA'), gallery.eventId))
    await seedSiteContent(db, fixtures.active.eventId, 'story', syntheticStory, true)
    const extras = syntheticEventExtras()
    await seedSiteContent(db, fixtures.active.eventId, 'playlist', extras.playlist, true, false)
    await seedSiteContent(db, fixtures.active.eventId, 'dress-code', extras['dress-code'], true, false)
  } finally {
    await runtime.dispose()
  }
}
