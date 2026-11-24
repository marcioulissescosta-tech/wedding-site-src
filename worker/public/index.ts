import { HEALTH_PATH, healthResponse } from '../../shared/health'
import { publicPath } from '../../shared/publicRoutes'
import { INVITATION_API, INVITATION_PAGE, invitationEntryToken } from '../../shared/rsvp'
import { json, problem, sensitiveHeaders } from './responses'
import { invitationApi } from './rsvp/api'
import type { RsvpDatabase } from './rsvp/repository'
import { GIFTS_API, INVITED_GIFTS_API } from '../../shared/gifts'
import { publicGiftApi, type GiftPublicEnv } from '../gifts/public'
import { GIFT_AI_API, MURAL_API, REVOKE_API } from '../../shared/messages'
import { mural, revokeMessage } from '../gifts/messages'
import { protectionResponse, suggestGiftMessage, type GiftAiBindings } from '../gifts/ai'
import type { MessageGenerationService } from '../gifts/message-generation'
import { GALLERY_API, INVITED_GALLERY_API } from '../../shared/gallery'
import { publicGallery, type GalleryEnv } from '../gallery/public'
import { CONTENT_API } from '../../shared/siteContent'
import { publicContent, type ContentBindings } from '../content/public'

interface PublicWorkerEnv extends GiftPublicEnv, GiftAiBindings, GalleryEnv, ContentBindings {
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
    if (pathname === GIFT_AI_API) return suggestGiftMessage(request, url, env, fake)
    if (pathname === CONTENT_API) return publicContent(request, url, env.DB, env)
    if (pathname.startsWith(`${GALLERY_API}/`) || pathname.startsWith(`${INVITED_GALLERY_API}/`)) return publicGallery(request, url, env)
    if (pathname === MURAL_API) return mural(request, url, env)
    if (pathname === REVOKE_API) return revokeMessage(request, url, env)
    if (pathname === `${GIFTS_API}/protection` && request.method === 'GET' && !url.search) return protectionResponse(request, url, env, fake)
    if (pathname.startsWith(`${GIFTS_API}/`) || pathname.startsWith(`${INVITED_GIFTS_API}/`)) return publicGiftApi(request, url, env)
    if (pathname.startsWith(`${INVITATION_API}/`)) return invitationApi(request, url, env.DB)

    const page = publicPath(pathname)
    const invitation = page === INVITATION_PAGE || invitationEntryToken(pathname) !== undefined
    if ((page || invitation) && (request.method === 'GET' || request.method === 'HEAD')) {
      const asset = await env.ASSETS.fetch(new Request(new URL('/', url), { method: request.method }))
      const gifts = page === '/presentes'
      const gallery = page === '/galeria'
      if (!invitation && !gifts && !gallery) return asset
      const headers = new Headers(asset.headers)
      for (const [key, value] of Object.entries(sensitiveHeaders)) headers.set(key, value)
      headers.set('X-Robots-Tag', gifts || gallery ? 'noindex, nofollow, noarchive' : 'noindex, nofollow')
      headers.set('X-Frame-Options', 'DENY')
      if (url.protocol === 'https:') {
        const policy = "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
        const challenge = "script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com"
        headers.set('Content-Security-Policy', gifts ? `${policy}; ${challenge}` : gallery ? `${policy}; img-src 'self' blob:` : policy)
      }
      return new Response(asset.body, { status: asset.status, headers })
    }
    return problem(404, 'not_found')
  },
} }

export default createPublicWorker()
