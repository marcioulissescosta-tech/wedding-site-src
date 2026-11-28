import { isMuralLayout, type MuralPresentation } from '../../shared/messages'
import { eventId, integer } from '../admin/inputs'
import { json, problem, sensitiveHeaders } from '../public/responses'
import { exactFields, readJson } from '../public/rsvp/validation'
import { eligibleMural, messageRelations, muralProjection } from './messages'
import { activeEvent, type GiftDatabase } from './storage'

export async function adminMuralPresentation(request: Request, url: URL, db: GiftDatabase, actor: string, path: string) {
  const [, , event, action, ...extra] = path.split('/')
  const missing = () => problem(404, 'not_found')
  const invalid = () => problem(400, 'invalid_input')
  if (!eventId(event) || extra.length || (action !== undefined && action !== 'preview' && action !== 'publish')) return missing()
  const method = action === 'preview' ? 'GET' : action === 'publish' ? 'POST' : undefined
  if (method ? request.method !== method : !['GET', 'PATCH'].includes(request.method))
    return problem(405, 'method_not_allowed', { Allow: method ?? 'GET, PATCH' })
  if (request.method !== 'GET' && request.headers.get('origin') !== url.origin) return problem(403, 'request_denied')
  if (url.search) return invalid()
  const now = Date.now()
  if (request.method === 'GET') {
    const current = db.prepare(`SELECT coalesce(s.draft_layout, 'CARDS') AS draftLayout,
      coalesce(s.published_layout, 'CARDS') AS publishedLayout, coalesce(s.version, 0) AS version, s.published_at AS publishedAt
      FROM events e LEFT JOIN mural_presentation s ON s.event_id = e.id WHERE e.id = ?2 AND ${activeEvent}`).bind(now, event)
    if (action !== 'preview') {
      const settings = await current.first<MuralPresentation>()
      return settings ? json(settings) : missing()
    }
    const [settings, items] = await db.batch([
      current,
      db.prepare(`SELECT ${muralProjection} ${messageRelations} WHERE g.event_id = ?2 AND ${eligibleMural}
        ORDER BY m.published_at DESC, m.id LIMIT 6`).bind(now, event),
    ])
    return settings.results.length ? json({ settings: settings.results[0], items: items.results }) : missing()
  }
  const body = await readJson(request, 1024)
  const publishing = action === 'publish'
  if (!body || !integer(body.version, publishing ? 1 : 0)
    || !(publishing ? exactFields(body, ['version']) : exactFields(body, ['version', 'layout']) && isMuralLayout(body.layout))) return invalid()
  const statement = publishing
    ? db.prepare(`UPDATE mural_presentation SET published_layout = draft_layout, published_at = ?1,
      updated_at = ?1, updated_by = ?4, version = version + 1
      WHERE event_id = ?2 AND version = ?3 AND EXISTS (SELECT 1 FROM events e WHERE e.id = ?2 AND ${activeEvent}) RETURNING version`)
      .bind(now, event, body.version, actor)
    : db.prepare(`INSERT INTO mural_presentation(event_id,draft_layout,version,updated_by,updated_at)
      SELECT e.id,?5,1,?4,?1 FROM events e LEFT JOIN mural_presentation s ON s.event_id = e.id
      WHERE e.id = ?2 AND ${activeEvent} AND coalesce(s.version,0) = ?3
      ON CONFLICT(event_id) DO UPDATE SET draft_layout = excluded.draft_layout, updated_by = excluded.updated_by,
        updated_at = excluded.updated_at, version = mural_presentation.version + 1 RETURNING version`)
      .bind(now, event, body.version, actor, body.layout as string)
  const audit = db.prepare(`INSERT INTO mural_presentation_audit(event_id,actor_ref,action,layout,version,occurred_at)
    SELECT event_id, ?3, ?4, draft_layout, version, ?1 FROM mural_presentation WHERE event_id = ?2 AND changes() = 1`)
    .bind(now, event, actor, publishing ? 'PUBLISH' : 'SAVE_DRAFT')
  const [updated] = await db.batch([statement, audit])
  return updated.results.length ? new Response(null, { status: 204, headers: sensitiveHeaders }) : problem(409, 'mutation_conflict')
}
