import { HEALTH_PATH, healthResponse } from '../../shared/health'
import { invitationEntry, legacyDestination, publicPath, restrictedPath } from '../../shared/publicRoutes'
import { INVITATION_API, INVITATION_PAGE, invitationEntryToken } from '../../shared/rsvp'
import { json, problem, sensitiveHeaders } from './responses'
import { hasPageSession, invitationApi, sessionEvent } from './rsvp/api'
import type { InviteCodeBindings } from './rsvp/code'
import type { RsvpDatabase } from './rsvp/repository'
import { GIFTS_API, INVITED_GIFTS_API } from '../../shared/gifts'
import { publicGiftApi, type GiftPublicEnv } from '../gifts/public'
import { GIFT_AI_API, MURAL_API, REVOKE_API, REVOKE_PROTECTION_API } from '../../shared/messages'
import { giftProtection } from '../gifts/abuse'
import { mural, reactToMural, revokeMessage } from '../gifts/messages'
import { protectionResponse, suggestGiftMessage, type GiftAiBindings } from '../gifts/ai'
import type { MessageGenerationService } from '../gifts/message-generation'
import { GALLERY_API, INVITED_GALLERY_API } from '../../shared/gallery'
import { GUEST_UPLOADS, GUEST_WITHDRAW } from '../../shared/guestPhotos'
import { guestGalleryUpload, type GuestGalleryEnv } from '../gallery/guest-upload'
import { withdrawGuestPhoto } from '../gallery/guest-moderation'
import { publicGallery, type GalleryEnv } from '../gallery/public'
import { CONTENT_API, HOME_MEDIA_API, INVITED_CONTENT_API, STORY_MEDIA_API, eventExtraPath, eventExtraSections } from '../../shared/siteContent'
import { publicContent, publicCountdown, publicEventExtra, type ContentBindings } from '../content/public'
import { approvedHomeImageId, publicHomeMedia, publicStoryMedia } from '../content/home-media'
import { EVENT_COUNTDOWN_API } from '../../shared/eventCountdown'
import { GAMES_API } from '../../shared/games'
import { publicGames } from '../games'

interface PublicWorkerEnv extends GiftPublicEnv, GiftAiBindings, GalleryEnv, ContentBindings, InviteCodeBindings, GuestGalleryEnv {
  ASSETS: { fetch(request: Request): Promise<Response> }
  DB: GiftPublicEnv['DB'] & RsvpDatabase
}

export function createPublicWorker(fake?: MessageGenerationService) { return {
  async fetch(request: Request, env: PublicWorkerEnv): Promise<Response> {
    const url = new URL(request.url)
    const { pathname } = url

    if (pathname === HEALTH_PATH) {
      return request.method === 'GET' ? json(healthResponse) : problem(405, 'method_not_allowed', { Allow: 'GET' })
    }
    if (pathname === EVENT_COUNTDOWN_API) {
      const response = await publicCountdown(request, url, env.DB, env)
      response.headers.set('X-Frame-Options', 'DENY')
      return privateResponse(response)
    }
    if (pathname === GAMES_API) return privateResponse(await publicGames(request, url, env.DB))
    if (pathname === CONTENT_API || pathname === INVITED_CONTENT_API) {
      const invited = pathname === INVITED_CONTENT_API
      const response = await publicContent(request, url, env.DB, env, invited)
      return invited ? privateResponse(response) : response
    }
    if (pathname.startsWith(HOME_MEDIA_API + '/')) return publicHomeMedia(request, url, env.DB, env, pathname.slice(HOME_MEDIA_API.length + 1))
    if (pathname.startsWith(STORY_MEDIA_API + '/'))
      return privateResponse(await publicStoryMedia(request, url, env.DB, env, pathname.slice(STORY_MEDIA_API.length + 1)))
    const extra = eventExtraSections.find(section => pathname === eventExtraPath(section))
    if (extra) return privateResponse(await publicEventExtra(request, url, env.DB, extra))
    if (pathname === GUEST_UPLOADS || pathname.startsWith(GUEST_UPLOADS + '/')) return privateResponse(await guestGalleryUpload(request, url, env))
    if (pathname === GUEST_WITHDRAW) return privateResponse(await withdrawGuestPhoto(request, url, env))
    if (pathname === GUEST_WITHDRAW + '/protection' && request.method === 'GET' && !url.search)
      return privateResponse(json(giftProtection(url, env)))
    if (pathname.startsWith(`${GALLERY_API}/`) || pathname.startsWith(`${INVITED_GALLERY_API}/`)) return privateResponse(await publicGallery(request, url, env))
    if (pathname === REVOKE_API) return revokeMessage(request, url, env)
    if (pathname === REVOKE_PROTECTION_API && request.method === 'GET' && !url.search) return json(giftProtection(url, env))
    if (pathname === MURAL_API) return privateResponse(await mural(request, url, env))
    if (pathname.startsWith(MURAL_API + '/')) return privateResponse(await reactToMural(request, url, env))
    if (pathname === GIFT_AI_API || pathname.startsWith(`${GIFTS_API}/`) || pathname.startsWith(`${INVITED_GIFTS_API}/`)) {
      try {
        const eventId = await sessionEvent(request, url, env.DB, Date.now())
        if (!eventId) return privateResponse(problem(404, 'invitation_unavailable'))
        if (pathname === GIFT_AI_API) return privateResponse(await suggestGiftMessage(request, url, env, eventId, fake))
        if (pathname === `${GIFTS_API}/protection` && request.method === 'GET' && !url.search) return privateResponse(protectionResponse(request, url, env, fake))
        return privateResponse(await publicGiftApi(request, url, env, eventId))
      } catch { return privateResponse(problem(503, 'temporarily_unavailable')) }
    }
    if (pathname.startsWith(`${INVITATION_API}/`)) return privateResponse(await invitationApi(request, url, env.DB, env))

    if (request.method !== 'GET' && request.method !== 'HEAD') return problem(404, 'not_found')

    const legacy = legacyDestination(pathname)
    if (legacy) {
      try {
        const location = await hasPageSession(request, url, env.DB, Date.now()) ? legacy : invitationEntry(legacy)
        return privateResponse(new Response(null, { status: 302, headers: { Location: location } }))
      } catch { return privateResponse(problem(503, 'temporarily_unavailable')) }
    }

    const page = publicPath(pathname)
    const invitation = page === INVITATION_PAGE || invitationEntryToken(pathname) !== undefined
    if (page || invitation) {
      const restricted = page && restrictedPath(page)
      if (restricted) {
        try {
          if (!await hasPageSession(request, url, env.DB, Date.now())) {
            return privateResponse(new Response(null, { status: 302, headers: { Location: invitationEntry(page) } }))
          }
        } catch { return privateResponse(problem(503, 'temporarily_unavailable')) }
      }
      const [asset, homeImage] = await Promise.all([
        env.ASSETS.fetch(new Request(new URL('/', url), { method: request.method })),
        page === '/' && request.method === 'GET' ? approvedHomeImageId(env.DB).catch(() => undefined) : undefined,
      ])
      if (page === '/') {
        if (!asset.ok || !homeImage) return asset
        const headers = new Headers(asset.headers)
        headers.append('Link', `<${HOME_MEDIA_API}/${homeImage}>; rel=preload; as=image; fetchpriority=high`)
        return new Response(asset.body, { status: asset.status, headers })
      }
      const headers = new Headers(asset.headers)
      headers.set('X-Frame-Options', 'DENY')
      if (url.protocol === 'https:') {
        const policy = "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
        const challenge = "script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com"
        headers.set('Content-Security-Policy', page === '/presentes' ? `${policy}; ${challenge}; img-src 'self' blob:`
          : invitation || page === '/privacidade' ? `${policy}; ${challenge}` : page === '/enviar-fotos' ? `${policy}; ${challenge}; img-src 'self' blob:`
            : page === '/galeria' || page === '/historia' ? `${policy}; img-src 'self' blob:` : policy)
      }
      return privateResponse(new Response(asset.body, { status: asset.status, headers }))
    }
    // Vite serves source modules only in its loopback development server.
    const dev = (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV
    if (dev && url.protocol === 'http:' && url.hostname === '127.0.0.1'
      && (pathname === '/node_modules/vite/dist/client/env.mjs'
        || /^\/(?:@vite\/|@react-refresh$|@id\/|src\/|shared\/|node_modules\/\.vite\/)/.test(pathname))) {
      return env.ASSETS.fetch(new Request(url, { method: request.method }))
    }
    if (/^\/visual\/games-(?:melvin|quiz|bouquet|tie)\.webp$/.test(pathname)) {
      try {
        if (!await hasPageSession(request, url, env.DB, Date.now())) return privateResponse(problem(404, 'invitation_unavailable'))
        return privateResponse(await env.ASSETS.fetch(new Request(new URL(pathname, url), { method: request.method })))
      } catch { return privateResponse(problem(503, 'temporarily_unavailable')) }
    }
    // Only build resources and explicitly approved decorative artwork are anonymous.
    if (/^\/site-assets\/[\w-]+-[\w-]{8}\.(?:js|css|woff2?)$/.test(pathname)
      || pathname === '/visual/floral-560.webp' || pathname === '/visual/floral-960.webp'
      || pathname === '/visual/invitation-blue.webp' || pathname === '/visual/invitation-orange.webp') {
      return env.ASSETS.fetch(new Request(new URL(pathname, url), { method: request.method }))
    }
    return problem(404, 'not_found')
  },
} }

function privateResponse(response: Response) {
  const headers = new Headers(response.headers)
  for (const [key, value] of Object.entries(sensitiveHeaders)) headers.set(key, value)
  headers.set('Cache-Control', 'private, no-store')
  headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive')
  headers.append('Vary', 'Cookie, X-RSVP-Context')
  return new Response(response.body, { status: response.status, headers })
}

export default createPublicWorker()
