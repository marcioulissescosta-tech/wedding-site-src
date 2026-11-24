import { isContentSection, type SiteContent } from '../../shared/siteContent'
import { activeEvent, type GiftDatabase } from '../gifts/storage'
import { json, problem } from '../public/responses'
import { tokenHash } from '../public/rsvp/security'
import { eventDetails, readStored } from './validation'

export interface ContentBindings { SITE_EVENT_DETAILS_APPROVED?: string; SITE_DEMO_MAP_ORIGIN?: string }
export const fingerprint = (eventAt: number, timeZone: string) => tokenHash(JSON.stringify([eventAt, timeZone]))

export async function publicContent(request: Request, url: URL, db: GiftDatabase, env: ContentBindings) {
  if (request.method !== 'GET') return problem(405, 'method_not_allowed', { Allow: 'GET' })
  if (url.search) return problem(400, 'invalid_input')
  try {
    const { results } = await db.prepare(`SELECT c.section, c.public_json AS content, c.event_fingerprint AS fingerprint,
      e.id AS eventId, e.event_at AS eventAt, e.time_zone AS timeZone
      FROM site_content_selection s JOIN events e ON e.id = s.event_id
      JOIN site_content c ON c.event_id = e.id WHERE s.id = 1 AND ${activeEvent}
      AND c.removed_at IS NULL AND c.public_json IS NOT NULL AND c.approved_at IS NOT NULL`).bind(Date.now())
      .all<{ section: string; content: string; fingerprint: string | null; eventId: string; eventAt: number | null; timeZone: string }>()
    const output: SiteContent = {}
    for (const row of results) {
      if (!isContentSection(row.section)) continue
      switch (row.section) {
        case 'event': {
          const event = readStored('event', row.content)
          if (!event) break
          const details = row.eventId === env.SITE_EVENT_DETAILS_APPROVED && row.fingerprint
            ? eventDetails(event, row.eventAt, row.timeZone) : undefined
          output.event = {
            notice: event.notice, instructions: event.instructions,
            details: details && row.fingerprint === await fingerprint(details.eventAt, details.timeZone) ? details : null,
          }
          break
        }
        case 'home': output.home = readStored('home', row.content); break
        case 'story': output.story = readStored('story', row.content); break
        case 'lodging': output.lodging = readStored('lodging', row.content); break
        case 'faq': output.faq = readStored('faq', row.content); break
      }
    }
    return json(output)
  } catch { return problem(503, 'temporarily_unavailable') }
}
