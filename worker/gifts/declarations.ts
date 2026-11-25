import { authorizedSession } from '../public/rsvp/repository'
import type { SubmissionIntent } from './message-input'
import { publicGift, type GiftDatabase, type GiftStatement } from './storage'
import type { Session } from '../public/rsvp/repository'

export const switchedGift = publicGift.replaceAll('?1', '?3')
export const validGuest = 'p.removed_at IS NULL AND p.admin_removed = 0 AND p.display_name IS NOT NULL'

type Sender = Session & ({ name: string } | { guestId: string })
const linked = `WITH auth AS (${authorizedSession})`
const namedFrom = `FROM auth a JOIN gifts g ON g.event_id = a.event_id
  JOIN events e ON e.id = g.event_id WHERE g.id = ?4 AND ${switchedGift}`
const linkedFrom = `FROM auth a JOIN gifts g ON g.event_id = a.event_id
  JOIN events e ON e.id = g.event_id JOIN guests p ON p.invitation_id = a.id
  WHERE g.id = ?4 AND p.id = ?6 AND ${validGuest} AND ${switchedGift}`
const match = `ON CONFLICT(id) DO UPDATE SET id = excluded.id WHERE gift_contributions.gift_id = excluded.gift_id
  AND gift_contributions.invitation_id IS excluded.invitation_id AND gift_contributions.guest_id IS excluded.guest_id
  AND (excluded.guest_id IS NOT NULL OR gift_contributions.sender_name = excluded.sender_name)
  AND (gift_contributions.receipt_hash IS excluded.receipt_hash OR
    (excluded.receipt_hash IS NULL AND gift_contributions.message_intent_hash IS NULL))
  AND gift_contributions.message_intent_hash IS excluded.message_intent_hash RETURNING id`

async function store(db: GiftDatabase, mutation: GiftStatement, operationId: string, now: number, intent?: SubmissionIntent) {
  if (!intent?.input) return Boolean(await mutation.first())
  const { body, mode, consent } = intent.input
  const append = db.prepare(`INSERT INTO gift_messages(id, gift_contribution_id, body, creation_mode, publication_consent_at,
    moderation_status, created_at, updated_at)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7 WHERE changes() = 1
    ON CONFLICT(gift_contribution_id) DO NOTHING`)
    .bind(crypto.randomUUID(), operationId, body, mode, consent ? now : null, consent ? 'PENDING_REVIEW' : 'PRIVATE', now)
  const results = await db.batch([mutation, append])
  return results[0].results.length === 1
}

export function recordDeclaration(db: GiftDatabase, gift: string, operation: string, sender: Sender, now: number, intent?: SubmissionIntent) {
  const values = [intent?.receiptHash ?? null, intent?.hash ?? null] as const
  const mutation = 'guestId' in sender
    ? db.prepare(`${linked}
      INSERT INTO gift_contributions(id, gift_id, invitation_id, guest_id, sender_name, declared_at, receipt_hash, message_intent_hash)
      SELECT ?5, g.id, a.id, p.id, p.display_name, ?3, ?7, ?8 ${linkedFrom} ${match}`)
      .bind(sender.context, sender.hash, now, gift, operation, sender.guestId, ...values)
    : db.prepare(`${linked} INSERT INTO gift_contributions(id, gift_id, sender_name, declared_at, receipt_hash, message_intent_hash)
      SELECT ?5, g.id, ?6, ?3, ?7, ?8 ${namedFrom} ${match}`)
      .bind(sender.context, sender.hash, now, gift, operation, sender.name, ...values)
  return store(db, mutation, operation, now, intent)
}

const sameMessage = (body: string, mode: string, consent: string) => `NOT EXISTS (SELECT 1 FROM gift_messages m
  WHERE m.gift_contribution_id = gift_contributions.id AND (m.body <> ${body} OR m.creation_mode <> ${mode}
    OR (m.publication_consent_at IS NOT NULL) <> ${consent}))`

export function attachDeclarationMessage(db: GiftDatabase, gift: string, operation: string, now: number, intent: SubmissionIntent,
  session: Session & { guestId?: string }) {
  const { body, mode, consent } = intent.input!
  const values = [intent.receiptHash, body, mode, Number(consent)] as const
  const mutation = session.guestId
    ? db.prepare(`${linked} UPDATE gift_contributions SET receipt_hash = ?7 WHERE id = ?5
      AND (receipt_hash IS NULL OR receipt_hash = ?7) AND ${sameMessage('?8', '?9', '?10')}
      AND EXISTS (SELECT 1 ${linkedFrom} AND gift_contributions.gift_id = g.id
        AND gift_contributions.invitation_id = a.id AND gift_contributions.guest_id = p.id) RETURNING id`)
      .bind(session.context, session.hash, now, gift, operation, session.guestId, ...values)
    : db.prepare(`${linked} UPDATE gift_contributions SET receipt_hash = ?6 WHERE id = ?5 AND gift_id = ?4
      AND invitation_id IS NULL AND receipt_hash = ?6 AND ${sameMessage('?7', '?8', '?9')}
      AND EXISTS (SELECT 1 ${namedFrom}) RETURNING id`)
      .bind(session.context, session.hash, now, gift, operation, ...values)
  return store(db, mutation, operation, now, intent)
}
