import { INVITATION_ACCESS_API, INVITATION_API, RSVP_CONTEXT_HEADER, isInvitationToken, isOpaqueId } from '../../../shared/rsvp'
import { json, problem, sensitiveHeaders } from '../responses'
import { authorizedPageSession, authorizedSession, RsvpRepository, type RsvpDatabase, type Session } from './repository'
import { createToken, inviteHmac, normalizeShortCode, tokenHash } from './security'
import { companionName, emptyBody, exactFields, guestChange, readJson } from './validation'
import { allowCodeAttempt, codeChallenge, codeConfig, type InviteCodeBindings } from './code'
import type { GiftDatabase } from '../../gifts/storage'

const SESSION_PATH = `${INVITATION_API}/session`
const CODE_PATH = `${INVITATION_API}/code/session`
const CHALLENGE_PATH = `${INVITATION_API}/code/challenge`
const CURRENT_PATH = `${INVITATION_API}/current`
const GUESTS_PATH = `${INVITATION_API}/guests`
const SESSION_SECONDS = 30 * 60
const unavailable = () => problem(404, 'invitation_unavailable')
const readOnly = () => problem(409, 'rsvp_closed')
const invalid = () => problem(400, 'invalid_input')

type CookieScope = 'page' | 'api' | 'legacy'

function sessionTransport(url: URL) {
  return url.protocol === 'https:' || (url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
}

function cookieName(url: URL, scope: CookieScope) {
  if (scope === 'page') return url.protocol === 'https:' ? '__Host-rsvp_session' : 'rsvp_session_local_page'
  return url.protocol === 'https:' ? '__Secure-rsvp_session' : 'rsvp_session_local'
}

function sessionCookie(url: URL, context: string, value: string, age: number, scope: CookieScope = 'page'): string {
  const secure = url.protocol === 'https:' ? '; Secure' : ''
  const name = cookieName(url, scope) + (scope === 'legacy' ? '' : `_${context}`)
  const path = scope === 'legacy' ? INVITATION_API : scope === 'api' ? '/api/' : '/'
  return `${name}=${value}; Path=${path}; HttpOnly; SameSite=Strict; Max-Age=${age}${secure}`
}

function sessionCredential(request: Request, url: URL) {
  if (!sessionTransport(url)) return
  const context = request.headers.get(RSVP_CONTEXT_HEADER) ?? ''
  if (!isOpaqueId(context)) return
  const cookies = request.headers.get('cookie')?.split(';').map(part => part.trim()) ?? []
  for (const scope of ['page', 'api', 'legacy'] as const) {
    const name = cookieName(url, scope)
    const prefix = scope === 'legacy' ? name + '=' : `${name}_${context}=`
    const credentials = cookies.filter(part => part.startsWith(prefix))
    if (!credentials.length) continue
    const credential = credentials[0].slice(prefix.length)
    if (credentials.length === 1 && isInvitationToken(credential)) return { context, credential, scope }
    return
  }
}

export async function readSession(request: Request, url: URL): Promise<(Session & { scope: CookieScope }) | undefined> {
  const saved = sessionCredential(request, url)
  if (saved) return { context: saved.context, hash: await tokenHash(saved.credential), scope: saved.scope }
}

// Derive a receipt from the unpersisted cookie secret. D1's session hash is deliberately insufficient.
export async function sessionReceipt(request: Request, url: URL, purpose: string, operation: string) {
  const saved = sessionCredential(request, url)
  if (saved) return inviteHmac(saved.credential, purpose, operation)
}

export async function hasPageSession(request: Request, url: URL, db: RsvpDatabase, now: number) {
  const header = request.headers.get('cookie')
  if (!header || header.length > 16_384 || !sessionTransport(url)) return false
  const prefix = cookieName(url, 'page') + '_'
  const candidates = new Map<string, string | null>()
  for (const part of header.split(';')) {
    const cookie = part.trim()
    if (!cookie.startsWith(prefix)) continue
    const separator = cookie.indexOf('=')
    if (separator < 0) continue
    const context = cookie.slice(prefix.length, separator)
    const credential = cookie.slice(separator + 1)
    if (!isOpaqueId(context)) continue
    candidates.set(context, !candidates.has(context) && isInvitationToken(credential ?? '') ? credential : null)
  }
  const credentials = await Promise.all([...candidates].flatMap(([context, token]) =>
    token ? [tokenHash(token).then(hash => [context, hash])] : []))
  return credentials.length > 0 && Boolean(await db.prepare(authorizedPageSession).bind(JSON.stringify(credentials), null, now).first())
}

export async function sessionEvent(request: Request, url: URL, db: RsvpDatabase, now: number) {
  const session = await readSession(request, url)
  if (!session) return
  return (await db.prepare(`SELECT event_id FROM (${authorizedSession})`).bind(session.context, session.hash, now)
    .first<{ event_id: string }>())?.event_id
}

function mutationFailure(error: unknown): Response {
  const message = error instanceof Error ? error.message : ''
  if (message.includes('rsvp_additional_limit')) return problem(409, 'additional_limit')
  if (message.includes('rsvp_confirmed_limit')) return problem(409, 'attendee_limit')
  // Never serialize or log D1 exceptions or request metadata.
  return problem(503, 'temporarily_unavailable')
}

export async function invitationApi(request: Request, url: URL, db: GiftDatabase & RsvpDatabase, env: InviteCodeBindings = {}): Promise<Response> {
  const now = Date.now()
  const { pathname } = url
  const id = pathname.startsWith(`${GUESTS_PATH}/`) ? pathname.slice(GUESTS_PATH.length + 1) : ''
  const methods = pathname === SESSION_PATH ? ['POST', 'DELETE'] : pathname === CODE_PATH ? ['POST'] : [CURRENT_PATH, CHALLENGE_PATH, INVITATION_ACCESS_API].includes(pathname) ? ['GET']
    : pathname === GUESTS_PATH ? ['POST'] : isOpaqueId(id) ? ['PATCH'] : []
  if (!methods.length) return problem(404, 'not_found')
  if (!methods.includes(request.method)) return problem(405, 'method_not_allowed', { Allow: methods.join(', ') })
  const loopback = url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !loopback) return problem(403, 'request_denied')
  if (request.method !== 'GET' && request.headers.get('origin') !== url.origin) return problem(403, 'request_denied')

  const repository = new RsvpRepository(db)
  try {
    if (pathname === CHALLENGE_PATH) return url.search ? unavailable() : await codeChallenge(url, env)
    if ((pathname === SESSION_PATH || pathname === CODE_PATH) && request.method === 'POST') {
      const short = pathname === CODE_PATH
      let lookup: string
      if (short) {
        if (url.search) return unavailable()
        const config = codeConfig(url, env)
        if (!config) return problem(503, 'code_unavailable')
        const input = await readJson(request, 3072)
        if (!(await allowCodeAttempt(request, url, db, env, config, input?.challenge, now))) return unavailable()
        const code = input && exactFields(input, ['code', 'challenge']) ? normalizeShortCode(input.code) : undefined
        lookup = await inviteHmac(config.key, 'invite-code', code ?? 'invalid')
      } else {
        const authorization = request.headers.get('authorization') ?? ''
        const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : ''
        if (!isInvitationToken(token)) return unavailable()
        if (!(await emptyBody(request))) return invalid()
        lookup = await tokenHash(token)
      }
      const credential = createToken()
      const session = { context: crypto.randomUUID(), hash: await tokenHash(credential) }
      const sessionTime = Date.now()
      if (!(await repository.openSession(lookup, session, sessionTime, sessionTime + SESSION_SECONDS * 1000, short))) {
        return unavailable()
      }
      const previous = await readSession(request, url)
      // Expired credentials cannot authorize requests even if housekeeping is delayed.
      await repository.clearExpiredSessions(sessionTime).catch(() => undefined)
      const response = json({ context: session.context }, 200, { 'Set-Cookie': sessionCookie(url, session.context, credential, SESSION_SECONDS) })
      if (previous) {
        await repository.closeSession(previous)
        response.headers.append('Set-Cookie', sessionCookie(url, previous.context, '', 0, previous.scope))
      }
      return response
    }

    const session = await readSession(request, url)
    if (!session) return unavailable()
    if (pathname === SESSION_PATH) {
      await repository.closeSession(session)
      return new Response(null, {
        status: 204, headers: { ...sensitiveHeaders, 'Set-Cookie': sessionCookie(url, session.context, '', 0, session.scope) },
      })
    }
    if (pathname === INVITATION_ACCESS_API) {
      if (url.search || !await db.prepare(authorizedSession).bind(session.context, session.hash, now).first()) return unavailable()
      return json({})
    }
    if (pathname === CURRENT_PATH) {
      const view = await repository.view(session, now)
      if (!view) return unavailable()
      const previous = session.scope !== 'page' ? sessionCredential(request, url) : undefined
      const response = json(view)
      // Promote a valid legacy cookie without extending the stored D1 expiry or replacing other tabs.
      if (previous) {
        response.headers.append('Set-Cookie', sessionCookie(url, session.context, previous.credential, SESSION_SECONDS))
        response.headers.append('Set-Cookie', sessionCookie(url, session.context, '', 0, previous.scope))
      }
      return response
    }

    const fields = await readJson(request)
    if (!fields) return invalid()
    const writeTime = Date.now()
    if (pathname === GUESTS_PATH) {
      const legacy = exactFields(fields, ['name'])
      const { operationId, occupied } = fields
      const guarded = exactFields(fields, ['name', 'operationId', 'occupied']) && typeof operationId === 'string'
        && isOpaqueId(operationId) && typeof occupied === 'number' && Number.isSafeInteger(occupied) && occupied >= 0
      if (!legacy && !guarded) return invalid()
      const name = companionName(fields.name)
      if (!name) return problem(400, 'invalid_full_name')
      if (await repository.addGuest(session, writeTime, name, guarded ? operationId : undefined, guarded ? occupied : null))
        return new Response(null, { status: 201, headers: sensitiveHeaders })
      const view = await repository.view(session, writeTime)
      if (!view) return unavailable()
      if (view.readOnly) return readOnly()
      return problem(409, 'stale_slots')
    }
    const change = guestChange(fields)
    if (!change) return invalid()
    if (await repository.changeGuest(session, writeTime, id, change)) return new Response(null, { status: 204, headers: sensitiveHeaders })
    const view = await repository.view(session, writeTime)
    if (!view) return unavailable()
    if (view.readOnly) return readOnly()
    const guest = view.guests.find(guest => guest.id === id)
    if (!guest || (change.action !== 'respond' && guest.type === 'REGISTERED')) return problem(404, 'participant_unavailable')
    if (guest.type === 'ADDITIONAL' && change.action !== 'remove') return problem(409, 'additional_immutable')
    if (guest.version !== change.version) return problem(409, 'stale_participant')
    return invalid()
  } catch (error) {
    return mutationFailure(error)
  }
}
