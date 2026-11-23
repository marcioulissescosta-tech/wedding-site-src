import { HEALTH_PATH, healthResponse } from '../../shared/health'
import { publicPath } from '../../shared/publicRoutes'
import { INVITATION_API, INVITATION_PAGE, invitationEntryToken } from '../../shared/rsvp'
import { json, problem, sensitiveHeaders } from './responses'
import { invitationApi } from './rsvp/api'
import type { RsvpDatabase } from './rsvp/repository'
import { GIFTS_API, INVITED_GIFTS_API } from '../../shared/gifts'
import { publicGiftApi, type GiftPublicEnv } from '../gifts/public'

interface PublicWorkerEnv extends GiftPublicEnv {
  ASSETS: { fetch(request: Request): Promise<Response> }
  DB: GiftPublicEnv['DB'] & RsvpDatabase
}

export default {
  async fetch(request: Request, env: PublicWorkerEnv): Promise<Response> {
    const url = new URL(request.url)
    const { pathname } = url

    if (pathname === HEALTH_PATH) {
      return request.method === 'GET' ? json(healthResponse) : problem(405, 'method_not_allowed', { Allow: 'GET' })
    }
    if (pathname.startsWith(`${GIFTS_API}/`) || pathname.startsWith(`${INVITED_GIFTS_API}/`)) return publicGiftApi(request, url, env)
    if (pathname.startsWith(`${INVITATION_API}/`)) return invitationApi(request, url, env.DB)

    const page = publicPath(pathname)
    const invitation = page === INVITATION_PAGE || invitationEntryToken(pathname) !== undefined
    if ((page || invitation) && (request.method === 'GET' || request.method === 'HEAD')) {
      const asset = await env.ASSETS.fetch(new Request(new URL('/', url), { method: request.method }))
      if (!invitation) return asset
      const headers = new Headers(asset.headers)
      for (const [key, value] of Object.entries(sensitiveHeaders)) headers.set(key, value)
      headers.set('X-Robots-Tag', 'noindex, nofollow')
      headers.set('X-Frame-Options', 'DENY')
      if (url.protocol === 'https:') {
        headers.set('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
      }
      return new Response(asset.body, { status: asset.status, headers })
    }
    return problem(404, 'not_found')
  },
}
