import { INVITATION_API, RSVP_CONTEXT_HEADER, isInvitationToken, isOpaqueId } from '../../../shared/rsvp'
import { json, problem, sensitiveHeaders } from '../responses'
import { RsvpRepository, type RsvpDatabase, type Session } from './repository'
import { createToken, tokenHash } from './security'
import { emptyBody, exactFields, guestChange, guestName, readJson } from './validation'

const SESSION_PATH = `${INVITATION_API}/session`
const CURRENT_PATH = `${INVITATION_API}/current`
const GUESTS_PATH = `${INVITATION_API}/guests`
const SESSION_SECONDS = 30 * 60
const unavailable = () => problem(404, 'invitation_unavailable')
const readOnly = () => problem(409, 'rsvp_closed')
const invalid = () => problem(400, 'invalid_input')

function cookieName(url: URL) {
  return url.protocol === 'https:' ? '__Secure-rsvp_session' : 'rsvp_session_local'
}

function sessionCookie(url: URL, value: string, age: number): string {
  const secure = url.protocol === 'https:' ? '; Secure' : ''
  return `${cookieName(url)}=${value}; Path=${INVITATION_API}; HttpOnly; SameSite=Strict; Max-Age=${age}${secure}`
}

export async function readSession(request: Request, url: URL): Promise<Session | undefined> {
  const context = request.headers.get(RSVP_CONTEXT_HEADER) ?? ''
  if (!isOpaqueId(context)) return
  const prefix = `${cookieName(url)}=`
  const credentials = request.headers.get('cookie')?.split(';').map(part => part.trim())
    .filter(part => part.startsWith(prefix)) ?? []
  if (credentials.length !== 1) return
  const credential = credentials[0].slice(prefix.length)
  if (isInvitationToken(credential)) return { context, hash: await tokenHash(credential) }
}

function mutationFailure(error: unknown): Response {
  const message = error instanceof Error ? error.message : ''
  if (message.includes('rsvp_additional_limit')) return problem(409, 'additional_limit')
  if (message.includes('rsvp_confirmed_limit')) return problem(409, 'attendee_limit')
  // Never serialize or log D1 exceptions or request metadata.
  return problem(503, 'temporarily_unavailable')
}

export async function invitationApi(request: Request, url: URL, db: RsvpDatabase): Promise<Response> {
  const now = Date.now()
  const { pathname } = url
  const id = pathname.startsWith(`${GUESTS_PATH}/`) ? pathname.slice(GUESTS_PATH.length + 1) : ''
  const methods = pathname === SESSION_PATH ? ['POST', 'DELETE'] : pathname === CURRENT_PATH ? ['GET']
    : pathname === GUESTS_PATH ? ['POST'] : isOpaqueId(id) ? ['PATCH'] : []
  if (!methods.length) return problem(404, 'not_found')
  if (!methods.includes(request.method)) return problem(405, 'method_not_allowed', { Allow: methods.join(', ') })
  const loopback = url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !loopback) return problem(403, 'request_denied')
  if (request.method !== 'GET' && request.headers.get('origin') !== url.origin) return problem(403, 'request_denied')

  const repository = new RsvpRepository(db)
  try {
    if (pathname === SESSION_PATH && request.method === 'POST') {
      const authorization = request.headers.get('authorization') ?? ''
      const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : ''
      if (!isInvitationToken(token)) return unavailable()
      if (!(await emptyBody(request))) return invalid()
      const credential = createToken()
      const session = { context: crypto.randomUUID(), hash: await tokenHash(credential) }
      if (!(await repository.openSession(await tokenHash(token), session, now, now + SESSION_SECONDS * 1000))) {
        return unavailable()
      }
      // Expired credentials cannot authorize requests even if housekeeping is delayed.
      await repository.clearExpiredSessions(now).catch(() => undefined)
      return json({ context: session.context }, 200, { 'Set-Cookie': sessionCookie(url, credential, SESSION_SECONDS) })
    }

    const session = await readSession(request, url)
    if (!session) return unavailable()
    if (pathname === SESSION_PATH) {
      await repository.closeSession(session)
      return new Response(null, {
        status: 204, headers: { ...sensitiveHeaders, 'Set-Cookie': sessionCookie(url, '', 0) },
      })
    }
    if (pathname === CURRENT_PATH) {
      const view = await repository.view(session, now)
      return view ? json(view) : unavailable()
    }

    const fields = await readJson(request)
    if (!fields) return invalid()
    if (pathname === GUESTS_PATH) {
      const name = guestName(fields.name)
      if (!name || !exactFields(fields, ['name'])) return invalid()
      if (await repository.addGuest(session, now, name)) return new Response(null, { status: 201, headers: sensitiveHeaders })
    } else {
      const change = guestChange(fields)
      if (!change) return invalid()
      if (await repository.changeGuest(session, now, id, change)) return new Response(null, { status: 204, headers: sensitiveHeaders })
      const view = await repository.view(session, now)
      if (!view) return unavailable()
      if (view.readOnly) return readOnly()
      const guest = view.guests.find(guest => guest.id === id)
      if (!guest || (change.action !== 'respond' && guest.type !== 'ADDITIONAL')) return problem(404, 'participant_unavailable')
      if (guest.version !== change.version) return problem(409, 'stale_participant')
      return invalid()
    }

    const view = await repository.view(session, now)
    return view?.readOnly ? readOnly() : unavailable()
  } catch (error) {
    return mutationFailure(error)
  }
}
