import { ADMIN_API, INVITE_CHANNELS, type DispatchStatus, type InviteChannel } from '../../shared/admin'
import { INVITATION_PAGE, isOpaqueId } from '../../shared/rsvp'
import { json, problem, sensitiveHeaders } from '../public/responses'
import { createShortCode, createToken, inviteHmac, invitePepper, normalizeShortCode, tokenHash } from '../public/rsvp/security'
import { exactFields, guestName, readJson } from '../public/rsvp/validation'
import { rsvpCsv } from './csv'
import { rsvpTable } from './rsvp-table'
import { CSV_LIMIT, eventId, exportFilters, instant, integer, inviteFields, inviteState, pagination, registeredNames, search, status, type Fields } from './inputs'
import { AdminRepository, isShortCodeCollision, type AdminDatabase } from './repository'
import { invitationShareKey, openInvitation, sealInvitation } from './invite-credentials'
import { approvedDetails, type ContentBindings } from '../content/public'
import { readStored } from '../content/validation'

interface InviteBindings extends ContentBindings { INVITE_CODE_PEPPER?: string; INVITE_SHARE_KEY?: string }

const invitationKeys = ['groupName', 'expiresAt', 'maxAttendees', 'maxAdditionalGuests']
const invalid = () => problem(400, 'invalid_input')
const missing = () => problem(404, 'not_found')
const conflict = () => problem(409, 'mutation_conflict')
const editResult = (saved: boolean) => saved ? new Response(null, { status: 204, headers: sensitiveHeaders }) : conflict()

async function issue(id: string, origin: string, bindings: InviteBindings, statusCode: number,
  save: (hash: string, codeHash: string, sealed: string) => Promise<boolean>) {
  const pepper = invitePepper(bindings.INVITE_CODE_PEPPER)
  if (!pepper) return problem(503, 'code_unavailable')
  const key = await invitationShareKey(bindings.INVITE_SHARE_KEY)
  if (!key) return problem(503, 'share_key_unavailable')
  const token = createToken()
  const hash = await tokenHash(token)
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = createShortCode()
    try {
      const sealed = await sealInvitation(key, id, hash, token, code)
      if (!await save(hash, await inviteHmac(pepper, 'invite-code', normalizeShortCode(code)!), sealed)) return conflict()
      return json({ id, link: `${origin}${INVITATION_PAGE}#${token}`, code }, statusCode)
    } catch (error) { if (!isShortCodeCollision(error)) throw error }
  }
  return problem(503, 'temporarily_unavailable')
}

async function listInvitations(repo: AdminRepository, query: URLSearchParams, codeHash: string | null = null) {
  const page = pagination(query, ['q', 'state', 'dispatch'])
  const q = search(query.get('q'))
  const state = query.get('state')
  const dispatch = query.get('dispatch')
  if (!page || q === undefined || (state !== null && !inviteState(state))
    || (dispatch !== null && dispatch !== 'SENT' && dispatch !== 'UNSENT')) return invalid()
  return json(await repo.invitations(q, state, page, dispatch as DispatchStatus | null, codeHash))
}

async function read(repo: AdminRepository, parts: string[], query: URLSearchParams, origin: string, bindings: InviteBindings): Promise<Response> {
  const [collection, id, child] = parts
  if (parts.length === 1 && !query.size) {
    if (collection === 'summary') return json(await repo.summary())
    if (collection === 'events') return json((await repo.events()).results)
    if (collection === 'session') return json({ authenticated: true })
  }
  if (parts.length === 1 && collection === 'invitations') return listInvitations(repo, query)
  if (parts.length === 1 && collection === 'participants') {
    const page = pagination(query, ['q', 'status'], Number.MAX_SAFE_INTEGER)
    const q = search(query.get('q'))
    const selected = query.get('status')
    if (!page || q === undefined || (selected !== null && !status(selected))) return invalid()
    return json(await repo.participants(q, selected, page))
  }
  if (parts.length === 1 && collection === 'audit') {
    const page = pagination(query, ['invitationId', 'before', 'source'])
    const target = query.get('invitationId')
    const cursor = query.get('before')
    const source = query.get('source')
    const match = cursor && /^(\d{1,16})\.(ADMIN|RSVP)\.([1-9]\d{0,15})$/.exec(cursor)
    if (!page || (target !== null && !isOpaqueId(target)) || (source !== null && source !== 'ADMIN' && source !== 'RSVP')
      || (cursor !== null && (!match || page.offset !== 0 || !integer(Number(match[1])) || !integer(Number(match[3]), 1)))) return invalid()
    const before = match ? { occurredAt: Number(match[1]), source: match[2] === 'ADMIN' ? 'ADMIN' as const : 'RSVP' as const, id: Number(match[3]) } : null
    return json(await repo.history(target, page, before, source))
  }
  if (collection === 'invitations' && id && isOpaqueId(id)) {
    if (parts.length === 3 && child === 'dispatches') {
      const page = pagination(query, [])
      if (!page) return invalid()
      return await repo.invitation(id) ? json(await repo.dispatches(id, page)) : missing()
    }
    if (parts.length === 3 && child === 'share' && !query.size) {
      const row = await repo.sharing(id)
      if (!row) return missing()
      const invitation = await repo.invitation(id)
      if (!invitation || invitation.version !== row.version) return conflict()
      let credentials = null
      if (row.sealed) {
        const key = await invitationShareKey(bindings.INVITE_SHARE_KEY)
        if (!key) return problem(503, 'share_key_unavailable')
        try {
          const { token, code } = await openInvitation(key, id, row.tokenHash, row.sealed)
          credentials = { id, link: `${origin}${INVITATION_PAGE}#${token}`, code }
        } catch { return problem(503, 'share_key_unavailable') }
      }
      const published = readStored('event', row.content)
      const details = published ? await approvedDetails(published, row, bindings) : null
      return json({ invitation, credentials, details, deadline: row.deadline })
    }
    if (parts.length === 2 && !query.size) {
      const invitation = await repo.invitation(id)
      return invitation ? json(invitation) : missing()
    }
    if (parts.length === 3 && child === 'guests') {
      const page = pagination(query, ['status'], Number.MAX_SAFE_INTEGER)
      const selected = query.get('status')
      if (!page || (selected !== null && !status(selected))) return invalid()
      return json(await repo.guests(id, selected, page))
    }
  }
  return missing()
}

async function create(repo: AdminRepository, parts: string[], fields: Fields, now: number, origin: string, bindings: InviteBindings): Promise<Response> {
  const [collection, id, child] = parts
  if (collection === 'invitations' && id === 'search' && parts.length === 2) {
    const allowed = ['q', 'state', 'dispatch', 'limit', 'offset']
    if (Object.keys(fields).some(key => !allowed.includes(key)) || Object.values(fields).some(value => typeof value !== 'string')) return invalid()
    const query = new URLSearchParams(fields as Record<string, string>)
    const code = normalizeShortCode(fields.q)
    const pepper = invitePepper(bindings.INVITE_CODE_PEPPER)
    return listInvitations(repo, query, code && pepper ? await inviteHmac(pepper, 'invite-code', code) : null)
  }
  if (parts.length === 1 && collection === 'invitations') {
    const settings = inviteFields(fields)
    const names = registeredNames(fields.registered)
    if (!settings || settings.expiresAt <= now || !names || !eventId(fields.eventId)
      || !exactFields(fields, [...invitationKeys, 'registered', 'eventId'])) return invalid()
    if (!(await repo.mayCreate(fields.eventId))) return missing()
    const invitationId = crypto.randomUUID()
    return issue(invitationId, origin, bindings, 201, (hash, code, sealed) =>
      repo.create(invitationId, fields.eventId as string, settings, names, hash, code, sealed))
  }
  if (parts.length === 1 && collection === 'export') {
    const filters = exportFilters(fields)
    if (!filters) return invalid()
    const rows = await repo.export(filters, CSV_LIMIT)
    if (!rows) return problem(409, 'export_too_large')
    return new Response(rsvpCsv(rows), { headers: { ...sensitiveHeaders, 'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="rsvp.csv"' } })
  }
  if (parts.length === 1 && collection === 'export-table') {
    if (!exactFields(fields, [])) return invalid()
    const rows = await repo.export({ q: '', invitationId: null, status: null }, null)
    if (!rows) return problem(409, 'export_too_large')
    return new Response(rsvpTable(rows), { headers: { ...sensitiveHeaders, 'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': 'attachment; filename="respostas-rsvp.html"' } })
  }
  if (collection !== 'invitations' || parts.length !== 3 || !id || !isOpaqueId(id)) return missing()
  if (child === 'dispatches') {
    const { version, channel, operation } = fields
    if (!exactFields(fields, ['version', 'channel', 'operation', 'confirmed']) || fields.confirmed !== true
      || !integer(version, 1) || typeof operation !== 'string' || !isOpaqueId(operation)
      || !INVITE_CHANNELS.includes(channel as InviteChannel)) return invalid()
    const row = await repo.sharing(id)
    if (!row?.sealed || row.version !== version) return conflict()
    const key = await invitationShareKey(bindings.INVITE_SHARE_KEY)
    if (!key) return problem(503, 'share_key_unavailable')
    try { await openInvitation(key, id, row.tokenHash, row.sealed) }
    catch { return problem(503, 'share_key_unavailable') }
    return editResult(await repo.confirmDispatch(id, version, channel as InviteChannel, operation))
  }
  if (child === 'guests') {
    const name = guestName(fields.name)
    const { type } = fields
    if (!name || (type !== 'REGISTERED' && type !== 'ADDITIONAL') || !exactFields(fields, ['name', 'type'])) return invalid()
    return (await repo.addGuest(id, name, type)) ? json({ saved: true }, 201) : conflict()
  }
  if (child === 'revoke') {
    if (!exactFields(fields, ['version']) || !integer(fields.version, 1)) return invalid()
    return editResult(await repo.revoke(id, fields.version))
  }
  if (child === 'rotate') {
    const expiresAt = fields.expiresAt === null ? null : instant(fields.expiresAt)
    if (!exactFields(fields, ['version', 'expiresAt']) || !integer(fields.version, 1) || expiresAt === undefined
      || (expiresAt !== null && expiresAt <= now)) return invalid()
    const version = fields.version
    return issue(id, origin, bindings, 200, (hash, code, sealed) => repo.rotate(id, version, hash, expiresAt, code, sealed))
  }
  return missing()
}

async function edit(repo: AdminRepository, parts: string[], fields: Fields): Promise<Response> {
  const [collection, id, child, guest] = parts
  if (collection === 'events' && parts.length === 3 && id && eventId(id) && child === 'deadline') {
    const deadline = instant(fields.deadline)
    if (!exactFields(fields, ['version', 'deadline']) || !integer(fields.version, 1) || deadline === undefined) return invalid()
    return editResult(await repo.deadline(id, fields.version, deadline))
  }
  if (collection !== 'invitations' || !id || !isOpaqueId(id)) return missing()
  if (parts.length === 2) {
    const settings = inviteFields(fields)
    if (!settings || !exactFields(fields, [...invitationKeys, 'version']) || !integer(fields.version, 1)) return invalid()
    return editResult(await repo.update(id, fields.version, settings))
  }
  if (parts.length !== 4 || child !== 'guests' || !guest || !isOpaqueId(guest)) return missing()
  if (!integer(fields.version, 1)) return invalid()
  if (fields.action === 'remove') {
    if (!exactFields(fields, ['version', 'action'])) return invalid()
    return editResult(await repo.removeGuest(id, guest, fields.version))
  }
  const name = fields.name === null ? null : guestName(fields.name)
  const replace = fields.action === 'replace'
  if ((fields.action !== 'update' && !replace) || !exactFields(fields, ['version', 'action', 'name', 'status'])
    || name === undefined || !status(fields.status) || (name === null && fields.status === 'CONFIRMED')
    || (replace && (!name || fields.status !== 'PENDING'))) return invalid()
  return editResult(await repo.updateGuest(id, guest, fields.version, name, fields.status, replace))
}

export async function adminApi(request: Request, url: URL, db: AdminDatabase, actor: string, publicOrigin: string, bindings: InviteBindings) {
  const parts = url.pathname.slice(ADMIN_API.length + 1).split('/')
  const now = Date.now()
  const repo = new AdminRepository(db, actor, now)
  try {
    if (request.method === 'GET') return await read(repo, parts, url.searchParams, publicOrigin, bindings)
    if (request.method !== 'POST' && request.method !== 'PATCH') return problem(405, 'method_not_allowed', { Allow: 'GET, POST, PATCH' })
    if (request.headers.get('origin') !== url.origin) return problem(403, 'request_denied')
    if (url.search) return invalid()
    const fields = await readJson(request, 32 * 1024)
    if (!fields) return invalid()
    return request.method === 'POST' ? await create(repo, parts, fields, now, publicOrigin, bindings) : await edit(repo, parts, fields)
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message.includes('rsvp_additional_limit')) return problem(409, 'additional_limit')
    if (message.includes('rsvp_confirmed_limit')) return problem(409, 'attendee_limit')
    return problem(503, 'temporarily_unavailable')
  }
}
