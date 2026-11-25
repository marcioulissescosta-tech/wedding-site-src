import { HEALTH_PATH, healthResponse } from '../../shared/health'
import { publicPath } from '../../shared/publicRoutes'
import { INVITATION_API, INVITATION_PAGE, invitationEntryToken } from '../../shared/rsvp'
import { json, problem, sensitiveHeaders } from './responses'
import { invitationApi, sessionEvent } from './rsvp/api'
import type { InviteCodeBindings } from './rsvp/code'
import type { RsvpDatabase } from './rsvp/repository'
import { GIFTS_API, INVITED_GIFTS_API } from '../../shared/gifts'
import { publicGiftApi, type GiftPublicEnv } from '../gifts/public'
import { GIFT_AI_API, MURAL_API, REVOKE_API, REVOKE_PROTECTION_API } from '../../shared/messages'
import { giftProtection } from '../gifts/abuse'
import { mural, revokeMessage } from '../gifts/messages'
import { protectionResponse, suggestGiftMessage, type GiftAiBindings } from '../gifts/ai'
import type { MessageGenerationService } from '../gifts/message-generation'
import { GALLERY_API, INVITED_GALLERY_API } from '../../shared/gallery'
import { publicGallery, type GalleryEnv } from '../gallery/public'
import { CONTENT_API, INVITED_CONTENT_API } from '../../shared/siteContent'
import { publicContent, type ContentBindings } from '../content/public'

interface PublicWorkerEnv extends GiftPublicEnv, GiftAiBindings, GalleryEnv, ContentBindings, InviteCodeBindings {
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
    if (pathname === CONTENT_API || pathname === INVITED_CONTENT_API) {
      return vary(await publicContent(request, url, env.DB, env, pathname === INVITED_CONTENT_API))
    }
    if (pathname.startsWith(`${GALLERY_API}/`) || pathname.startsWith(`${INVITED_GALLERY_API}/`)) return publicGallery(request, url, env)
    if (pathname === REVOKE_API) return revokeMessage(request, url, env)
    if (pathname === REVOKE_PROTECTION_API && request.method === 'GET' && !url.search) return json(giftProtection(url, env))
    if (pathname === GIFT_AI_API || pathname.startsWith(`${GIFTS_API}/`) || pathname.startsWith(`${INVITED_GIFTS_API}/`)) {
      try {
        const eventId = await sessionEvent(request, url, env.DB, Date.now())
        if (!eventId) return vary(problem(404, 'invitation_unavailable'))
        if (pathname === GIFT_AI_API) return vary(await suggestGiftMessage(request, url, env, eventId, fake))
        if (pathname === MURAL_API) return vary(await mural(request, url, env, eventId))
        if (pathname === `${GIFTS_API}/protection` && request.method === 'GET' && !url.search) return vary(protectionResponse(request, url, env, fake))
        return vary(await publicGiftApi(request, url, env, eventId))
      } catch { return vary(problem(503, 'temporarily_unavailable')) }
    }
    if (pathname.startsWith(`${INVITATION_API}/`)) return invitationApi(request, url, env.DB, env)

    const page = publicPath(pathname)
    const invitation = page === INVITATION_PAGE || invitationEntryToken(pathname) !== undefined
    if ((page || invitation) && (request.method === 'GET' || request.method === 'HEAD')) {
      const asset = await env.ASSETS.fetch(new Request(new URL('/', url), { method: request.method }))
      const gifts = page === '/presentes'
      const gallery = page === '/galeria'
      const restricted = gifts || page === '/evento' || page === '/hospedagem'
      const privacy = page === '/privacidade'
      if (!invitation && !restricted && !gallery && !privacy) return asset
      const headers = new Headers(asset.headers)
      for (const [key, value] of Object.entries(sensitiveHeaders)) headers.set(key, value)
      headers.set('X-Robots-Tag', restricted || gallery ? 'noindex, nofollow, noarchive' : 'noindex, nofollow')
      headers.set('X-Frame-Options', 'DENY')
      if (url.protocol === 'https:') {
        const policy = "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
        const challenge = "script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com"
        headers.set('Content-Security-Policy', gifts ? `${policy}; ${challenge}; img-src 'self' blob:`
          : invitation || privacy ? `${policy}; ${challenge}` : gallery ? `${policy}; img-src 'self' blob:` : policy)
      }
      return new Response(asset.body, { status: asset.status, headers })
    }
    return problem(404, 'not_found')
  },
} }

function vary(response: Response) {
  const headers = new Headers(response.headers)
  headers.append('Vary', 'Cookie, X-RSVP-Context')
  return new Response(response.body, { status: response.status, headers })
}

export default createPublicWorker()
