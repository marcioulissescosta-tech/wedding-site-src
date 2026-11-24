import { resolve, join } from 'node:path'
import { convertV4MiniflareOptions, Miniflare } from 'miniflare'
import { createToken, tokenHash } from '../worker/public/rsvp/security.ts'
import type { GuestType, RsvpStatus } from '../shared/rsvp.ts'
import type { GiftBucket } from '../worker/gifts/storage.ts'

const localDatabaseId = 'rsvp-local-only'
export const defaultState = resolve('.wrangler/state')
export const HOUR = 60 * 60 * 1000

export function createFixtureRuntime(state = defaultState) {
  return new Miniflare({
    ...convertV4MiniflareOptions({
      modules: true,
      script: 'export default { fetch() { return new Response(null, { status: 404 }) } }',
      d1Databases: { DB: localDatabaseId },
      r2Buckets: { GIFT_MEDIA: 'wedding-gifts-local-only', GALLERY_MEDIA: 'wedding-gallery-local-only' },
      resourcePersistencePath: join(state, 'v3'),
    }),
    logRequests: false,
  })
}

type Database = Awaited<ReturnType<Miniflare['getD1Database']>>

export async function fixtureGiftBucket(runtime: Miniflare, binding: 'GIFT_MEDIA' | 'GALLERY_MEDIA' = 'GIFT_MEDIA'): Promise<GiftBucket & { head(key: string): Promise<unknown> }> {
  // Miniflare v5 beta incorrectly substitutes Request for its R2 proxy type.
  return await runtime.getR2Bucket(binding) as unknown as GiftBucket & { head(key: string): Promise<unknown> }
}

export async function seedGroup(db: Database, key: string, options: {
  now?: number
  deadline?: number
  expiry?: number
  state?: 'ACTIVE' | 'REVOKED'
  maxAttendees?: number
  maxAdditional?: number
  guests?: { name: string | null; type: GuestType; status?: RsvpStatus }[]
  eventId?: string
} = {}) {
  const now = options.now ?? Date.now()
  const groupName = `Grupo fictício ${key}`
  const eventId = options.eventId ?? `fixture-${crypto.randomUUID()}`
  if (!eventId.startsWith('fixture-')) throw new Error('O convite fictício exige um evento fictício.')
  const invitationId = crypto.randomUUID()
  const token = createToken()
  const deadline = options.deadline ?? now + 24 * HOUR
  const guests = (options.guests ?? [
    { name: 'Pessoa fictícia A', type: 'REGISTERED' }, { name: 'Pessoa fictícia B', type: 'REGISTERED' },
  ]).map(guest => ({ ...guest, id: crypto.randomUUID(), status: guest.status ?? 'PENDING' }))

  await db.batch([
    ...options.eventId ? [] : [db.prepare('INSERT INTO events(id, time_zone, rsvp_deadline_at) VALUES (?, ?, ?)')
      .bind(eventId, 'America/Sao_Paulo', deadline)],
    db.prepare(`INSERT INTO invitations(id, event_id, group_name, token_hash, state, expires_at, max_attendees, max_additional_guests)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(invitationId, eventId, groupName, await tokenHash(token), options.state ?? 'ACTIVE',
        options.expiry ?? now + 48 * HOUR, options.maxAttendees ?? 3, options.maxAdditional ?? 1),
    ...guests.map(guest => db.prepare(`INSERT INTO guests(id, invitation_id, display_name, guest_type, rsvp_status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(guest.id, invitationId, guest.name, guest.type, guest.status, now, now)),
  ])
  return { token, eventId, invitationId, groupName, guests }
}
