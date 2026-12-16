import { ADMIN_GAMES_API, defaultGames, games, visibleGames, type GameId, type GameSetting } from '../shared/games'
import { eventId, integer } from './admin/inputs'
import { activeEvent, type GiftDatabase } from './gifts/storage'
import { json, problem } from './public/responses'
import { readSession } from './public/rsvp/api'
import { authorizedSession } from './public/rsvp/repository'
import { exactFields, readJson } from './public/rsvp/validation'

const missing = () => problem(404, 'not_found')

function readItems(value: unknown): GameSetting[] | undefined {
  if (!Array.isArray(value) || value.length !== Object.keys(games).length) return
  const seen = new Set<GameId>()
  const items: GameSetting[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object' || !exactFields(item, ['id', 'visible'])
      || typeof item.id !== 'string' || !Object.hasOwn(games, item.id) || seen.has(item.id) || typeof item.visible !== 'boolean') return
    seen.add(item.id)
    items.push({ id: item.id, visible: item.visible })
  }
  return items
}

function storedItems(value: string | null) {
  if (value === null) return defaultGames()
  const items = readItems(JSON.parse(value))
  if (!items) throw new Error('Invalid games configuration')
  return items
}

export async function publicGames(request: Request, url: URL, db: GiftDatabase) {
  if (request.method !== 'GET') return problem(405, 'method_not_allowed', { Allow: 'GET' })
  if (url.search) return problem(400, 'invalid_input')
  try {
    const session = await readSession(request, url)
    if (!session) return problem(404, 'invitation_unavailable')
    const row = await db.prepare(`WITH auth AS (${authorizedSession})
      SELECT g.published_json AS published FROM auth a
      JOIN site_content_selection s ON s.id = 1 AND s.event_id = a.event_id
      LEFT JOIN event_games_configuration g ON g.event_id = a.event_id`)
      .bind(session.context, session.hash, Date.now()).first<{ published: string | null }>()
    if (!row) return problem(404, 'invitation_unavailable')
    return json({ items: visibleGames(storedItems(row.published)) })
  } catch { return problem(503, 'temporarily_unavailable') }
}

export async function adminGames(request: Request, url: URL, db: GiftDatabase, actor: string) {
  const id = url.pathname.slice(ADMIN_GAMES_API.length + 1)
  if (!eventId(id) || url.search) return missing()
  if (request.method !== 'GET' && request.method !== 'POST') return problem(405, 'method_not_allowed', { Allow: 'GET, POST' })
  if (request.method === 'POST' && request.headers.get('origin') !== url.origin) return problem(403, 'request_denied')
  const now = Date.now()
  try {
    if (request.method === 'GET') {
      const row = await db.prepare(`SELECT coalesce(g.version, 0) AS version, g.published_json AS published
        FROM events e LEFT JOIN event_games_configuration g ON g.event_id = e.id WHERE e.id = ?2 AND ${activeEvent}`)
        .bind(now, id).first<{ version: number; published: string | null }>()
      return row ? json({ version: row.version, items: storedItems(row.published) }) : missing()
    }
    const body = await readJson(request, 4096)
    if (!body || !exactFields(body, ['version', 'items', 'approve']) || !integer(body.version) || body.approve !== true)
      return problem(400, 'invalid_input')
    const items = readItems(body.items)
    if (!items) return problem(400, 'invalid_input')
    const saved = await db.prepare(`INSERT INTO event_games_configuration(event_id, published_json, version, published_at, actor_ref)
      SELECT e.id, ?4, ?3 + 1, ?1, ?5 FROM events e LEFT JOIN event_games_configuration g ON g.event_id = e.id
      WHERE e.id = ?2 AND ${activeEvent} AND coalesce(g.version, 0) = ?3
      ON CONFLICT(event_id) DO UPDATE SET published_json = excluded.published_json, version = excluded.version,
        published_at = excluded.published_at, actor_ref = excluded.actor_ref RETURNING version`)
      .bind(now, id, body.version, JSON.stringify(items), actor).first<{ version: number }>()
    return saved ? json({ version: saved.version, items }) : problem(409, 'mutation_conflict')
  } catch { return problem(503, 'temporarily_unavailable') }
}
