import { eventCountdown, type EventTiming } from '../../shared/eventCountdown'
import { isContentSection, type EventContent, type EventExtraSection, type SiteContent } from '../../shared/siteContent'
import { activeEvent, type GiftDatabase } from '../gifts/storage'
import { json, problem } from '../public/responses'
import { tokenHash } from '../public/rsvp/security'
import { eventDetails, readStored } from './validation'
import { readSession } from '../public/rsvp/api'
import { authorizedSession } from '../public/rsvp/repository'
import { heroForHome } from './home-media'

export interface ContentBindings { SITE_EVENT_DETAILS_APPROVED?: string; SITE_DEMO_MAP_ORIGIN?: string }
export const fingerprint = (eventAt: number, timeZone: string) => tokenHash(JSON.stringify([eventAt, timeZone]))

interface EventPublication {
  content: string | null
  fingerprint: string | null
  eventId: string
  eventAt: number | null
  timeZone: string
}

export async function approvedDetails(event: EventContent, row: EventPublication, env: ContentBindings) {
  if (row.eventId !== env.SITE_EVENT_DETAILS_APPROVED || !row.fingerprint) return null
  const details = eventDetails(event, row.eventAt, row.timeZone)
  return details && row.fingerprint === await fingerprint(details.eventAt, details.timeZone) ? details : null
}

export async function publicCountdown(request: Request, url: URL, db: GiftDatabase, env: ContentBindings) {
  if (request.method !== 'GET') return problem(405, 'method_not_allowed', { Allow: 'GET' })
  if (url.search) return problem(400, 'invalid_input')
  const denied = () => problem(404, 'invitation_unavailable')
  try {
    const session = await readSession(request, url)
    if (!session) return denied()
    const now = Date.now()
    const row = await db.prepare(`WITH auth AS (${authorizedSession})
      SELECT c.public_json AS content, c.event_fingerprint AS fingerprint, e.id AS eventId, e.event_at AS eventAt, e.time_zone AS timeZone
      FROM auth a JOIN site_content_selection s ON s.id = 1 AND s.event_id = a.event_id
      JOIN events e ON e.id = a.event_id
      LEFT JOIN site_content c ON c.event_id = e.id AND c.section = 'event' AND c.removed_at IS NULL
        AND c.approved_at IS NOT NULL AND c.public_revision IS NOT NULL`)
      .bind(session.context, session.hash, now).first<EventPublication>()
    if (!row) return denied()
    const event = readStored('event', row.content)
    const details = event && await approvedDetails(event, row, env)
    if (!details || eventCountdown(details.eventAt, details.timeZone)(now).kind === 'hidden') return new Response(null, { status: 204 })
    return json({ eventAt: details.eventAt, timeZone: details.timeZone } satisfies EventTiming)
  } catch { return problem(503, 'temporarily_unavailable') }
}

export async function publicEventExtra(request: Request, url: URL, db: GiftDatabase, section: EventExtraSection) {
  const headers = { 'X-Frame-Options': 'DENY' }
  if (request.method !== 'GET') return problem(405, 'method_not_allowed', { ...headers, Allow: 'GET' })
  if (url.search) return problem(400, 'invalid_input', headers)
  const denied = () => problem(404, 'invitation_unavailable', headers)
  try {
    const session = await readSession(request, url)
    if (!session) return denied()
    const row = await db.prepare(`WITH auth AS (${authorizedSession})
      SELECT c.public_json AS published FROM auth a
      JOIN site_content_selection s ON s.id = 1 AND s.event_id = a.event_id
      LEFT JOIN site_content c ON c.event_id = a.event_id AND c.section = ?4
        AND c.removed_at IS NULL AND c.approved_at IS NOT NULL AND c.public_revision IS NOT NULL`)
      .bind(session.context, session.hash, Date.now(), section).first<{ published: string | null }>()
    if (!row) return denied()
    const published = readStored(section, row.published)
    return published ? json(published, 200, headers) : new Response(null, { status: 204, headers })
  } catch { return problem(503, 'temporarily_unavailable', headers) }
}

export async function publicContent(request: Request, url: URL, db: GiftDatabase, env: ContentBindings, invited = false) {
  if (request.method !== 'GET') return problem(405, 'method_not_allowed', { Allow: 'GET' })
  if (url.search) return problem(400, 'invalid_input')
  try {
    const now = Date.now()
    const session = invited ? await readSession(request, url) : undefined
    if (invited && !session) return problem(404, 'invitation_unavailable')
    const { results } = await db.prepare(`${session ? `WITH auth AS (${authorizedSession})` : ''}
      SELECT c.section, c.public_json AS content, c.event_fingerprint AS fingerprint,
      e.id AS eventId, e.event_at AS eventAt, e.time_zone AS timeZone
      FROM site_content_selection s JOIN events e ON e.id = s.event_id
      ${session ? 'JOIN auth a ON a.event_id = s.event_id' : ''}
      LEFT JOIN site_content c ON c.event_id = e.id AND ${session ? "c.section IN ('story', 'event', 'lodging', 'faq')" : "c.section = 'home'"}
        AND c.removed_at IS NULL AND c.public_json IS NOT NULL AND c.approved_at IS NOT NULL AND c.public_revision IS NOT NULL
      WHERE s.id = 1 ${session ? '' : `AND ${activeEvent}`}`)
      .bind(...(session ? [session.context, session.hash, now] : [now]))
      .all<EventPublication & { section: string | null }>()
    if (invited && !results.length) return problem(404, 'invitation_unavailable')
    const output: SiteContent = {}
    for (const row of results) {
      if (!row.section || !isContentSection(row.section)) continue
      switch (row.section) {
        case 'event': {
          const event = readStored('event', row.content)
          if (!event) break
          output.event = {
            notice: event.notice, instructions: event.instructions,
            details: await approvedDetails(event, row, env),
          }
          break
        }
        case 'home': {
          const home = readStored('home', row.content)
          if (!home) break
          const { hero, ...copy } = home
          output.home = copy
          if (hero?.approvedForPublicUse && hero.alt) {
            const dimensions = await heroForHome(db, now, row.eventId, hero.id)
            if (dimensions) output.home.hero = { id: hero.id, alt: hero.alt, ...dimensions }
          }
          break
        }
        case 'story': output.story = readStored('story', row.content); break
        case 'lodging': output.lodging = readStored('lodging', row.content); break
        case 'faq': output.faq = readStored('faq', row.content); break
      }
    }
    return json(output)
  } catch { return problem(503, 'temporarily_unavailable') }
}
