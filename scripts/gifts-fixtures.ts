import type { createFixtureRuntime } from './rsvp-fixtures.ts'
import { pixFingerprint, simulationCode, simulationReceiver } from '../worker/gifts/pix.ts'

type Database = Awaited<ReturnType<ReturnType<typeof createFixtureRuntime>['getD1Database']>>

export async function simulationFixtures(db: Database, event: string, gift: string, cents: number, sample: string,
  now: number, published: boolean) {
  if (!event.startsWith('fixture-') || !/^DEMO-[A-Z0-9-]{1,40}$/.test(sample)) throw new Error('Cenário Pix local inválido.')
  const id = crypto.randomUUID()
  const payload = simulationCode(gift, cents, sample)
  const fingerprint = await pixFingerprint({ kind: 'SIMULATION', receiver: simulationReceiver, payload, bankUrl: null }, event, gift, cents)
  const proposer = '0'.repeat(64)
  const approver = '1'.repeat(64)
  return [
    db.prepare(`INSERT INTO gift_item_pix (id,event_id,gift_id,version,cents,kind,test_only,receiver,payload,fingerprint,
      proposer,proposer_actor,created_at,expires_at,updated_at)
      SELECT ?1,?2,?3,1,?4,'SIMULATION',1,?5,?6,?7,?8,?8,?9,?10,?9
      WHERE EXISTS (SELECT 1 FROM gifts WHERE id = ?3 AND event_id = ?2 AND suggested_cents = ?4
        AND version = 1 AND deleted_at IS NULL AND published = 1)
        AND NOT EXISTS (SELECT 1 FROM gift_item_pix WHERE gift_id = ?3)`)
      .bind(id, event, gift, cents, simulationReceiver, payload, fingerprint, proposer, now, now + 900_000),
    ...(published ? [db.prepare(`UPDATE gift_item_pix SET state = 'PUBLISHED', approver = ?2,
      approver_actor = ?2, approved_at = ?3 WHERE id = ?1`).bind(id, approver, now)] : []),
  ]
}

export async function seedGift(db: Database, eventId: string, title: string, options: { pix?: boolean; published?: boolean } = {}) {
  if (!eventId.startsWith('fixture-')) throw new Error('O seed de presentes exige um evento fictício.')
  const id = crypto.randomUUID()
  const now = Date.now()
  const statements = [db.prepare(`INSERT INTO gifts(id, event_id, title, description, suggested_cents, sort_order,
    published, created_at, updated_at) VALUES (?, ?, ?, ?, 12345, 0, ?, ?, ?)`)
    .bind(id, eventId, title, 'Item simbólico fictício para testes locais.', options.published === false ? 0 : 1, now, now)]
  if (options.pix) {
    statements.push(...await simulationFixtures(db, eventId, id, 12345, 'DEMO-FIXTURE', now, true))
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
