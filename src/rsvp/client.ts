import { invitationDestination, invitationEntry, lodgingDestination, type InvitationDestination } from '../../shared/publicRoutes'
import {
  INVITATION_API, INVITATION_PAGE, RSVP_CONTEXT_HEADER, invitationEntryToken, isInvitationToken, isOpaqueId,
  type GuestChange, type InvitationView,
} from '../../shared/rsvp'
import { giftChallenge } from '../gifts/challenge'

const contextKey = 'rsvp-session-context'
const destinationKey = 'rsvp-entry-destination'
export const INVITATION_CONTEXT_CHANGE = 'rsvp-context-change'
export function invitationContext(): string | undefined {
  try {
    const saved = sessionStorage.getItem(contextKey)
    return saved && isOpaqueId(saved) ? saved : undefined
  } catch { return context }
}
let context: string | undefined
let entryToken: string | undefined
let entryVersion = 0
let destination: InvitationDestination | undefined
let exchange: Promise<void> | undefined

export class RsvpError extends Error {
  constructor(readonly code: string) {
    super(code)
  }
}

function rememberContext(value?: string) {
  context = value
  try {
    if (value) sessionStorage.setItem(contextKey, value)
    else sessionStorage.removeItem(contextKey)
  } catch {
    // When storage is blocked, the current document can still use the session.
  }
  window.dispatchEvent(new Event(INVITATION_CONTEXT_CHANGE))
}

export function prepareInvitationEntry() {
  const { pathname, hash, search } = window.location
  const pathToken = invitationEntryToken(pathname)
  const entryPage = pathname === INVITATION_PAGE || pathname === `${INVITATION_PAGE}/`
  const requested = invitationDestination(new URLSearchParams(search).get('destino'))
  // The browser carries this fragment across the Worker's /evento redirect.
  const lodgingAnchor = entryPage && requested === '/evento' && hash === '#hospedagem'
  const hasInvitationFragment = entryPage && Boolean(hash) && hash !== '#conteudo' && !lodgingAnchor
  if (pathToken || entryPage) {
    destination = lodgingAnchor ? lodgingDestination : requested
    try {
      if (!destination && (pathToken || hasInvitationFragment)) destination = invitationDestination(sessionStorage.getItem(destinationKey))
      if (destination) sessionStorage.setItem(destinationKey, destination)
      else sessionStorage.removeItem(destinationKey)
    } catch { /* The URL remains sufficient when storage is blocked. */ }
  }
  if (pathToken || hasInvitationFragment) {
    entryVersion++
    entryToken = pathToken ?? hash.slice(1)
    history.replaceState(null, '', destination ? invitationEntry(destination) : INVITATION_PAGE)
    if (window.opener) rememberContext()
  } else if (entryPage && search) {
    history.replaceState(null, '', (destination ? invitationEntry(destination) : INVITATION_PAGE) + (lodgingAnchor ? '' : hash))
  }
}

export function pendingInvitationDestination() { return destination }

export function continueInvitation() {
  if (!destination) return false
  try {
    // Keep the invitation usable in this document when the browser blocks tab storage.
    const saved = sessionStorage.getItem(contextKey)
    if (!saved || !isOpaqueId(saved)) return false
    sessionStorage.removeItem(destinationKey)
  } catch { return false }
  const next = destination
  destination = undefined
  window.location.replace(next)
  return true
}

export function invitationFetch(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers)
  const current = invitationContext()
  if (current) headers.set(RSVP_CONTEXT_HEADER, current)
  return fetch(path, {
    ...options, headers, mode: 'same-origin', credentials: 'same-origin',
    // Only the origin is sent to our API. Firefox/WebKit null the Origin header
    // on same-origin writes when the request policy is no-referrer.
    cache: 'no-store', redirect: 'error', referrerPolicy: 'origin',
  })
}

async function request(path: string, options: RequestInit = {}): Promise<Response> {
  const sentContext = invitationContext()
  const response = await invitationFetch(`${INVITATION_API}${path}`, options)
  if (!response.ok) {
    const problem = await response.json().catch(() => ({})) as { error?: string }
    if (path === '/current' && problem.error === 'invitation_unavailable' && sentContext === invitationContext()) rememberContext()
    throw new RsvpError(problem.error ?? 'temporarily_unavailable')
  }
  return response
}

function queueExchange(establish: () => Promise<void>) {
  const next = (exchange?.catch(() => {}) ?? Promise.resolve()).then(establish)
    .finally(() => { if (exchange === next) exchange = undefined })
  exchange = next
  return next
}

export async function enterShortCode(code: string, widget: HTMLElement): Promise<InvitationView | null> {
  const version = entryVersion
  const config = await (await request('/code/challenge')).json() as
    { mode: 'demo'; proof: string } | { mode: 'turnstile'; siteKey: string }
  const challenge = config.mode === 'demo' ? config.proof : await giftChallenge(config, widget, 'invite_code')
  if (version !== entryVersion) return null
  await queueExchange(async () => {
    const response = await request('/code/session', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, challenge }),
    })
    rememberContext(((await response.json()) as { context: string }).context)
  })
  return loadInvitation()
}

async function exchangeToken(token: string): Promise<void> {
  if (!isInvitationToken(token)) throw new RsvpError('invitation_unavailable')
  const response = await request('/session', {
    method: 'POST', headers: { Authorization: `Bearer ${token}` },
  })
  const result = await response.json() as { context: string }
  rememberContext(result.context)
}

export async function loadInvitation(): Promise<InvitationView | null> {
  if (entryToken !== undefined) {
    const token = entryToken
    entryToken = undefined
    await queueExchange(() => exchangeToken(token).catch(error => {
      rememberContext()
      throw error
    }))
  }
  await exchange
  if (!invitationContext()) return null
  return (await request('/current')).json() as Promise<InvitationView>
}

export async function saveGuest(name: string, operationId: string, occupied: number): Promise<void> {
  await request('/guests', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, operationId, occupied }),
  })
}

export async function changeGuest(id: string, change: GuestChange): Promise<void> {
  await request(`/guests/${id}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change),
  })
}

export async function leaveInvitation(): Promise<void> {
  const close = invitationContext() ? request('/session', { method: 'DELETE', keepalive: true }) : undefined
  rememberContext()
  await close
}
