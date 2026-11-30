import { ADMIN_MESSAGES_API, messageStates, type AdminMessage, type AdminMessagePage, type MessageState } from '../../shared/messages'
import { isOpaqueId } from '../../shared/rsvp'
import { integer, pagination } from '../admin/inputs'
import { json, problem, sensitiveHeaders } from '../public/responses'
import { exactFields, readJson } from '../public/rsvp/validation'
import { messageRelations } from './messages'
import { adminMuralPresentation } from './mural-presentation'
import { publicGift, retainedEvent, type GiftDatabase } from './storage'

const transitions = {
  APPROVE: { to: 'APPROVED', from: "m.moderation_status = 'PENDING_REVIEW'" },
  REJECT: { to: 'REJECTED', from: "m.moderation_status IN ('PENDING_REVIEW', 'APPROVED')" },
  UNPUBLISH: { to: 'UNPUBLISHED', from: "m.moderation_status = 'APPROVED'" },
} as const
const queueEligible = `m.moderation_status = 'PENDING_REVIEW' AND m.publication_consent_at IS NOT NULL
  AND m.consent_revoked_at IS NULL AND ${publicGift}`
const matchText = (param: string) => `(${param} IS NULL OR instr(lower(m.body), lower(${param})) > 0
  OR instr(lower(c.sender_name), lower(${param})) > 0 OR instr(lower(g.title), lower(${param})) > 0)`

export async function adminMessages(request: Request, url: URL, db: GiftDatabase, actor: string) {
  const path = url.pathname.slice(ADMIN_MESSAGES_API.length)
  const now = Date.now()
  const notFound = () => problem(404, 'not_found')
  const invalid = () => problem(400, 'invalid_input')
  try {
    if (path.startsWith('/presentation/')) return await adminMuralPresentation(request, url, db, actor, path)
    if (request.method === 'GET') {
      if (path !== '' && path !== '/audit') return notFound()
      const page = pagination(url.searchParams, path === '' ? ['status', 'queue', 'q', 'view'] : [])
      if (!page) return invalid()
      if (path === '/audit') {
        const { results } = await db.prepare(`SELECT a.message_id AS messageId, a.action, a.actor_ref AS actor, a.occurred_at AS occurredAt, a.result
          FROM gift_message_audit a WHERE a.message_id IN (SELECT m.id ${messageRelations} WHERE ${retainedEvent})
          ORDER BY a.occurred_at DESC, a.id DESC LIMIT ?2 OFFSET ?3`).bind(now, page.limit + 1, page.offset).all()
        return json({ items: results.slice(0, page.limit), hasMore: results.length > page.limit })
      }
      const state = url.searchParams.get('status')
      const queue = url.searchParams.get('queue')
      const search = url.searchParams.get('q')?.trim().normalize('NFC') ?? null
      const view = url.searchParams.get('view')
      if (view !== null && view !== 'reports' && view !== 'mural' && view !== 'metrics') return invalid()
      if (search !== null && (!search || search.length > 120 || /[\p{Cc}\p{Cf}]/u.test(search))) return invalid()
      if ((state !== null && !messageStates.includes(state as MessageState)) || (queue !== null && (queue !== '1' || state !== null))) return invalid()
      const scope = `${messageRelations} WHERE ${retainedEvent}`
      const filters = `AND (?2 IS NULL OR m.moderation_status = ?2) AND (?3 IS NULL OR (${queueEligible}))`
      const totals = db.prepare(`SELECT count(*) AS "all", coalesce(sum(${queueEligible}), 0) AS queue,
        ${messageStates.map(status => `coalesce(sum(m.moderation_status = '${status}'), 0) AS ${status}`).join(', ')}
        ${scope} AND ${matchText('?2')}`).bind(now, view === 'reports' ? search : null)
      if (view === 'metrics') {
        if (url.searchParams.size !== 1) return invalid()
        return json(await totals.first<AdminMessagePage['counts']>())
      }
      const listing = db.prepare(`SELECT m.id, m.body, m.creation_mode AS mode, m.publication_consent_at IS NOT NULL AS consent,
        m.consent_revoked_at AS revokedAt, m.moderation_status AS status, m.created_at AS createdAt, m.version, c.sender_name AS sender, g.title
        ${view === 'mural' ? `, (${queueEligible}) AS canApprove` : ''}
        ${scope} ${filters} AND ${matchText('?6')}
        ORDER BY m.created_at DESC, m.id LIMIT ?4 OFFSET ?5`).bind(now, state, queue, page.limit + 1, page.offset, search)
      const matching = db.prepare(`SELECT count(*) AS total ${scope} ${filters} AND ${matchText('?4')}`).bind(now, state, queue, search)
      type Row = Omit<AdminMessage, 'consent'> & { consent: number; canApprove?: number }
      const [listed, counted, matched] = view === 'mural' ? await db.batch([listing, totals, matching])
        : view === 'reports' ? await db.batch([listing, totals]) : [await listing.all<Row>()]
      const results = listed.results as Row[]
      return json({ items: results.slice(0, page.limit).map(({ canApprove, ...row }) => ({
        ...row, consent: Boolean(row.consent), ...(canApprove !== undefined && { canApprove: Boolean(canApprove) }),
      })), hasMore: results.length > page.limit, ...(counted && { counts: counted.results[0] }), ...(matched && matched.results[0] as { total: number }) })
    }
    const [, id, step, ...rest] = path.split('/')
    if (!id || !isOpaqueId(id) || step !== 'moderation' || rest.length) return notFound()
    if (request.method !== 'POST') return problem(405, 'method_not_allowed', { Allow: 'POST' })
    if (url.search || request.headers.get('origin') !== url.origin) return problem(403, 'request_denied')
    const input = await readJson(request)
    if (!input || !exactFields(input, ['action', 'version']) || !integer(input.version, 1)
      || typeof input.action !== 'string' || !Object.hasOwn(transitions, input.action)) return invalid()
    const action = input.action as keyof typeof transitions
    const { to, from } = transitions[action]
    const update = db.prepare(`UPDATE gift_messages SET moderation_status = ?4, moderated_by = ?5, moderated_at = max(updated_at, ?1),
      updated_at = max(updated_at, ?1), version = version + 1,
      published_at = CASE WHEN ?4 = 'APPROVED' THEN max(updated_at, ?1) ELSE NULL END
      WHERE id = (SELECT m.id ${messageRelations} WHERE m.id = ?2 AND m.version = ?3 AND ${from}
        AND m.publication_consent_at IS NOT NULL AND m.consent_revoked_at IS NULL AND ${action === 'APPROVE' ? publicGift : retainedEvent}) RETURNING id`)
      .bind(now, id, input.version, to, actor)
    const audit = db.prepare(`INSERT INTO gift_message_audit(message_id, action, actor_ref, occurred_at, result)
      SELECT m.id, ?3, ?4, ?1, CASE WHEN changes() = 1 THEN 'SUCCESS' ELSE 'REJECTED' END
      ${messageRelations} WHERE m.id = ?2 AND ${retainedEvent} RETURNING result`).bind(now, id, action, actor)
    const [mutation, logged] = await db.batch([update, audit])
    if (mutation.results.length) return new Response(null, { status: 204, headers: sensitiveHeaders })
    return logged.results.length ? problem(409, 'mutation_conflict') : notFound()
  } catch { return problem(503, 'temporarily_unavailable') }
}
