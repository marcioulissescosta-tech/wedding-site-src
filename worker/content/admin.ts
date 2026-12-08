import { ADMIN_CONTENT_API, isContentSection, type EventContent } from '../../shared/siteContent'
import { civilTimeInstant } from '../../shared/eventTime'
import { eventId, integer, pagination } from '../admin/inputs'
import type { GiftDatabase } from '../gifts/storage'
import { json, problem, sensitiveHeaders } from '../public/responses'
import { exactFields, readJson } from '../public/rsvp/validation'
import { fingerprint, type ContentBindings } from './public'
import { ContentRepository } from './repository'
import { eventDetails, readStored, validatedContent } from './validation'
import { adminEditorialMedia, type HomeMediaBindings } from './home-media'

const invalid = () => problem(400, 'invalid_content')
const missing = () => problem(404, 'not_found')
const conflict = () => problem(409, 'mutation_conflict')
const saved = (ok: boolean) => ok ? new Response(null, { status: 204, headers: sensitiveHeaders }) : conflict()

function draftEventDetails(draft: EventContent, state: { eventAt: number | null; timeZone: string }) {
  const { schedule } = draft
  return schedule ? eventDetails(draft, Date.parse(civilTimeInstant(schedule.date, schedule.time, schedule.timeZone)), schedule.timeZone)
    : eventDetails(draft, state.eventAt, state.timeZone)
}

export async function adminContent(request: Request, url: URL, db: GiftDatabase, env: ContentBindings & HomeMediaBindings, actor: string) {
  const [event, section, action, ...extra] = url.pathname.slice(ADMIN_CONTENT_API.length + 1).split('/')
  if (eventId(event) && (section === 'home' || section === 'story') && action === 'media' && extra.length <= 1)
    return adminEditorialMedia(request, url, db, env, event, section, extra[0])
  if (extra.length) return missing()
  const method = request.method
  const repo = new ContentRepository(db, actor, Date.now())
  if (method !== 'GET' && (request.headers.get('origin') !== url.origin || url.search)) return problem(403, 'request_denied')
  try {
    if (event === 'selection' && !section) {
      if (method === 'GET' && !url.search) return json(await repo.selection())
      if (method !== 'POST') return problem(405, 'method_not_allowed', { Allow: 'GET, POST' })
      const body = await readJson(request)
      return body && exactFields(body, ['eventId','revision','approve']) && eventId(body.eventId) && integer(body.revision) && body.approve === true
        ? saved(await repo.select(body.eventId, body.revision)) : invalid()
    }
    if (!eventId(event)) return missing()
    if (section === 'audit' && !action && method === 'GET') {
      const page = pagination(url.searchParams, [])
      return page ? json(await repo.history(event, page.limit, page.offset)) : invalid()
    }
    if (!isContentSection(section)) return missing()
    if (method === 'GET') {
      const state = await repo.state(event, section)
      if (!state) return missing()
      const draft = readStored(section, state.draft) ?? null
      const detailsEnabled = event === env.SITE_EVENT_DETAILS_APPROVED
      if (action === 'preview') {
        const revision = url.searchParams.get('revision') ?? ''
        if (url.searchParams.size !== 1 || !/^\d{1,15}$/.test(revision)) return invalid()
        if (Number(revision) !== state.revision) return conflict()
        if (!draft) return missing()
        const input = section === 'event' ? readStored('event', state.draft) : undefined
        const details = input && detailsEnabled ? draftEventDetails(input, state) ?? null : null
        if (details?.mapUrl && url.hostname === '127.0.0.1' && url.protocol === 'http:' && event === 'fixture-demo-main'
          && env.SITE_DEMO_MAP_ORIGIN && /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(env.SITE_DEMO_MAP_ORIGIN)) {
          details.mapUrl = env.SITE_DEMO_MAP_ORIGIN + '/api/demo/mapa'
        }
        const eventPreview = input ? {
          notice: input.notice, instructions: input.instructions,
          details,
        } : null
        return json({ revision: state.revision, draft, eventPreview })
      }
      return !action && !url.search ? json({ ...state, draft, detailsEnabled }) : missing()
    }
    if (method !== 'PATCH' && method !== 'POST' && method !== 'DELETE')
      return problem(405, 'method_not_allowed', { Allow: 'GET, PATCH, POST, DELETE' })
    const body = await readJson(request, (section === 'playlist' && method === 'PATCH' ? 512 : 96) * 1024)
    if (!body || !integer(body.revision)) return invalid()
    const revision = body.revision
    if (method === 'PATCH' && !action) {
      const draft = validatedContent(section, body.draft)
      return exactFields(body, ['revision','draft']) && draft ? saved(await repo.save(event, section, revision, draft)) : invalid()
    }
    if ((action === 'unpublish' && method === 'POST') || (!action && method === 'DELETE'))
      return exactFields(body, ['revision']) ? saved(await repo.withdraw(event, section, revision, method === 'DELETE')) : invalid()
    if (method !== 'POST' || action !== 'publish') return missing()
    const editorialOnly = section === 'event' && body.editorialOnly === true
    if (!exactFields(body, editorialOnly ? ['revision', 'approve', 'editorialOnly'] : ['revision', 'approve'])
      || body.approve !== true || revision < 1) return invalid()
    const state = await repo.state(event, section)
    if (!state) return missing()
    if (state.revision !== revision) { await repo.reject('PUBLISH', { event, section, revision }); return conflict() }
    const draft = readStored(section, state.draft)
    if (!draft) return conflict()
    if (section === 'event') {
      const factsDraft = readStored('event', state.draft)!
      if (editorialOnly) {
        return saved(await repo.publish(event, section, revision, undefined, {
          notice: factsDraft.notice, instructions: factsDraft.instructions, venue: '', address: '', map: false,
        }))
      }
      if (factsDraft.schedule || factsDraft.venue || factsDraft.address || factsDraft.map) {
        const details = draftEventDetails(factsDraft, state)
        if (event !== env.SITE_EVENT_DETAILS_APPROVED || !details) {
          await repo.reject('PUBLISH', { event, section, revision })
          return problem(409, 'event_details_pending')
        }
        return saved(await repo.publish(event, section, revision, {
          eventAt: details.eventAt, timeZone: details.timeZone, fingerprint: await fingerprint(details.eventAt, details.timeZone),
          updateSchedule: Boolean(factsDraft.schedule),
        }))
      }
    }
    return saved(await repo.publish(event, section, revision))
  } catch { return problem(503, 'temporarily_unavailable') }
}
