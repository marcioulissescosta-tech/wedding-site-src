import { mkdirSync, mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { localAdmin, migrateLocal } from '../../scripts/admin-local'
import { createFixtureRuntime, fixtureGiftBucket, HOUR, seedGroup } from '../../scripts/rsvp-fixtures'
import { seedGift, seedGiftMessage } from '../../scripts/gifts-fixtures'
import { seedGallery } from '../../scripts/gallery-fixtures'

export default async function setup() {
  const root = resolve('.wrangler')
  mkdirSync(root, { recursive: true })
  const state = mkdtempSync(join(root, 'admin-test-'))
  migrateLocal(state)
  process.env.ADMIN_TEST_STATE = state
  const fixtureRuntime = createFixtureRuntime(state)
  try {
    const db = await fixtureRuntime.getD1Database('DB')
    const fixtures = {
      wide: await seedGroup(db, 'lista completa de participantes', { guests: Array.from({ length: 51 }, (_, index) => ({
        type: 'REGISTERED', name: `Pessoa fictícia ${String(index + 1).padStart(2, '0')}`,
      })) }),
      closed: await seedGroup(db, 'Administrativo encerrado', { deadline: Date.now() - HOUR, maxAttendees: 1,
        guests: [{ name: 'Pessoa síntese A', type: 'REGISTERED' }, { name: 'Pessoa síntese B', type: 'REGISTERED' }] }),
      read: await seedGroup(db, 'Relatório ação', { guests: [{ type: 'REGISTERED', name: '="Ação"' }] }),
      deadline: await seedGroup(db, 'Editar prazo'),
      giftCatalogue: await seedGroup(db, 'Catálogo sintético'),
      giftPix: await seedGroup(db, 'Pix sintético'),
      giftFailure: await seedGroup(db, 'Falha sintética de mídia'),
      messages: await seedGroup(db, 'Moderação sintética'),
      gallery: await seedGroup(db, 'Galeria administrativa sintética'),
      content: await seedGroup(db, 'Conteúdo sintético'),
      contentOther: await seedGroup(db, 'Outra configuração editorial sintética'),
      'admin-chromium': await seedGroup(db, 'Chromium admin'),
      'admin-edge': await seedGroup(db, 'Edge admin'),
      'admin-firefox': await seedGroup(db, 'Firefox admin'),
      'admin-webkit': await seedGroup(db, 'WebKit admin'),
      'admin-android': await seedGroup(db, 'Android admin'),
      'admin-ios': await seedGroup(db, 'iOS admin'),
    }
    process.env.ADMIN_TEST_FIXTURES = JSON.stringify(fixtures)
    const messageGift = await seedGift(db, fixtures.messages.eventId, 'Presente fictício para moderação')
    const browserMessages: Record<string, string> = {}
    const galleryBucket = await fixtureGiftBucket(fixtureRuntime, 'GALLERY_MEDIA')
    for (const [name, group] of Object.entries(fixtures).filter(([name]) => name.startsWith('admin-'))) {
      browserMessages[name] = `Votos sintéticos para ${name}.`
      await seedGiftMessage(db, messageGift.id, browserMessages[name], true)
      await seedGallery(db, galleryBucket, group.eventId)
    }
    const privateBody = 'Mensagem privada de teste administrativo.'
    await seedGiftMessage(db, messageGift.id, privateBody, false)
    process.env.ADMIN_MESSAGE_FIXTURES = JSON.stringify({ gift: messageGift, privateBody, browserMessages })
  } finally { await fixtureRuntime.dispose() }

  const admin = await localAdmin(state, undefined, 4173)
  try {
    const now = Math.floor(Date.now() / 1000)
    const credentials = {
      valid: await admin.issue(),
      second: await admin.issue({ sub: 'operador-sintetico-B', email: admin.accounts[1].toUpperCase() }),
      sameAccount: await admin.issue({ sub: 'operador-sintetico-A-novo', email: admin.accounts[0].toUpperCase() }),
      staleSecond: await admin.issue({ sub: 'operador-sintetico-B', email: admin.accounts[1], iat: now - 601 }),
      outside: await admin.issue({ email: 'terceiro@example.invalid' }),
      badSignature: await admin.issue({}, 'wrong-key'),
      missingKey: await admin.issue({}, 'key-not-in-jwks'),
      wrongAlgorithm: await admin.issue({}, 'wrong-algorithm'),
      issuer: await admin.issue({ iss: 'https://outra-equipe.example.invalid' }),
      audience: await admin.issue({ aud: 'b'.repeat(64) }),
      multipleAudiences: await admin.issue({ aud: ['a'.repeat(64), 'b'.repeat(64)] }),
      expired: await admin.issue({ exp: now - 1 }),
      future: await admin.issue({ nbf: now + 3600 }),
      unverified: await admin.issue({ email_verified: false }),
      service: await admin.issue({ type: 'service' }),
    }
    process.env.ADMIN_TEST_RUNTIME = JSON.stringify({ origin: admin.origin, bindings: admin.bindings, credentials })
    return () => admin.stop()
  } catch (error) { await admin.stop(); throw error }
}
