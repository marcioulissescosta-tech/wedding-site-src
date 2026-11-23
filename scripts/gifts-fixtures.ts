import type { createFixtureRuntime } from './rsvp-fixtures.ts'

type Database = Awaited<ReturnType<ReturnType<typeof createFixtureRuntime>['getD1Database']>>

export async function seedGift(db: Database, eventId: string, title: string, options: { pix?: boolean; published?: boolean } = {}) {
  if (!eventId.startsWith('fixture-')) throw new Error('O seed de presentes exige um evento fictício.')
  const id = crypto.randomUUID()
  const now = Date.now()
  const statements = [db.prepare(`INSERT INTO gifts(id, event_id, title, description, suggested_cents, sort_order,
    published, created_at, updated_at) VALUES (?, ?, ?, ?, 12345, 0, ?, ?, ?)`)
    .bind(id, eventId, title, 'Item simbólico fictício para testes locais.', options.published === false ? 0 : 1, now, now)]
  if (options.pix) {
    statements.push(db.prepare(`INSERT INTO gift_pix(event_id, key_uuid, receiver, city, published, test_only, version, updated_at)
      VALUES (?, ?, 'RECEBEDOR FICTICIO', 'CIDADE TESTE', 1, 1, 1, ?)`)
      .bind(eventId, crypto.randomUUID(), now))
  }
  await db.batch(statements)
  return { id, title }
}

export async function seedGiftMessage(db: Database, giftId: string, body: string, consent: boolean) {
  const gift = await db.prepare("SELECT id FROM gifts WHERE id = ? AND event_id GLOB 'fixture-*'").bind(giftId).first()
  if (!gift) throw new Error('O seed de mensagens exige um presente fictício.')
  const contribution = crypto.randomUUID()
  const id = crypto.randomUUID()
  const now = Date.now()
  await db.batch([
    db.prepare('INSERT INTO gift_contributions(id, gift_id, sender_name, declared_at) VALUES (?, ?, ?, ?)').bind(contribution, giftId, 'Pessoa fictícia', now),
    db.prepare(`INSERT INTO gift_messages(id, gift_contribution_id, body, creation_mode, publication_consent_at,
      moderation_status, created_at, updated_at) VALUES (?, ?, ?, 'MANUAL', ?, ?, ?, ?)`)
      .bind(id, contribution, body, consent ? now : null, consent ? 'PENDING_REVIEW' : 'PRIVATE', now, now),
  ])
  return id
}
