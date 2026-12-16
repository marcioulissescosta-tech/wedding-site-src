import { ADMIN_PAGES, adminPage } from '../../shared/admin-pages'
import { ADMIN_API } from '../../shared/admin'
import { problem, sensitiveHeaders } from '../public/responses'
import { accessConfig, authorize, type AccessBindings } from './access'
import { adminApi } from './api'
import type { AdminDatabase } from './repository'
import { ADMIN_GIFTS_API } from '../../shared/gifts'
import { ADMIN_MESSAGES_API } from '../../shared/messages'
import { adminMessages } from '../gifts/admin-messages'
import { ADMIN_GALLERY_API } from '../../shared/gallery'
import { adminGallery } from '../gallery/admin'
import type { GalleryEnv } from '../gallery/public'
import { adminGiftApi, type GiftAdminEnv } from '../gifts/admin'
import { ADMIN_CONTENT_API } from '../../shared/siteContent'
import { adminContent } from '../content/admin'
import type { ContentBindings } from '../content/public'
import { ADMIN_GAMES_API } from '../../shared/games'
import { adminGames } from '../games'

interface AdminEnv extends AccessBindings, GiftAdminEnv, GalleryEnv, ContentBindings {
  INVITE_CODE_PEPPER?: string
  INVITE_SHARE_KEY?: string
  ASSETS: { fetch(request: Request): Promise<Response> }
  DB: AdminDatabase & GiftAdminEnv['DB']
}

function protect(response: Response): Response {
  const headers = new Headers(response.headers)
  for (const [key, value] of Object.entries(sensitiveHeaders)) headers.set(key, value)
  headers.set('Cache-Control', 'private, no-store')
  headers.set('X-Robots-Tag', 'noindex, nofollow')
  headers.set('X-Frame-Options', 'DENY')
  headers.set('Content-Security-Policy', "default-src 'self'; img-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
  return new Response(response.body, { status: response.status, headers })
}

export default {
  async fetch(request: Request, env: AdminEnv): Promise<Response> {
    const url = new URL(request.url)
    const config = accessConfig(env)
    if (!config || url.origin !== config.origin) return protect(problem(403, 'access_denied'))
    const identity = await authorize(request, config)
    if (!identity) return protect(problem(403, 'access_denied'))

    if (url.pathname.startsWith(`${ADMIN_CONTENT_API}/`)) return protect(await adminContent(request, url, env.DB, env, identity.actor))
    if (url.pathname.startsWith(`${ADMIN_GAMES_API}/`)) return protect(await adminGames(request, url, env.DB, identity.actor))
    if (url.pathname.startsWith(`${ADMIN_GALLERY_API}/`)) return protect(await adminGallery(request, url, env, identity.actor))
    if (url.pathname === ADMIN_MESSAGES_API || url.pathname.startsWith(`${ADMIN_MESSAGES_API}/`)) {
      return protect(await adminMessages(request, url, env.DB, identity.actor))
    }
    if (url.pathname === ADMIN_GIFTS_API || url.pathname.startsWith(`${ADMIN_GIFTS_API}/`)) {
      return protect(await adminGiftApi(request, url, env, identity))
    }
    if (url.pathname.startsWith(`${ADMIN_API}/`)) {
      return protect(await adminApi(request, url, env.DB, identity.actor, config.publicOrigin, env))
    }
    const page = adminPage(url.pathname)
    const asset = /^\/assets\/[a-zA-Z0-9_.-]+$/.test(url.pathname)
    if (url.pathname === '/' || page || asset) {
      if (request.method !== 'GET' && request.method !== 'HEAD') return protect(problem(405, 'method_not_allowed', { Allow: 'GET, HEAD' }))
      if (url.pathname === '/') return protect(new Response(null, { status: 302, headers: { Location: ADMIN_PAGES[0].path } }))
      const assetPath = asset ? url.pathname : '/'
      return protect(await env.ASSETS.fetch(new Request(new URL(assetPath, config.origin), { method: request.method })))
    }
    return protect(problem(404, 'not_found'))
  },
}
