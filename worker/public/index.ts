import { HEALTH_PATH, healthResponse } from '../../shared/health'
import { publicPath } from '../../shared/publicRoutes'

interface PublicWorkerEnv {
  ASSETS: { fetch(request: Request): Promise<Response> }
}

const headers = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
}

export default {
  fetch(request: Request, env: PublicWorkerEnv): Response | Promise<Response> {
    const { pathname } = new URL(request.url)

    if (pathname !== HEALTH_PATH) {
      // Only the declared public pages can resolve to the React shell.
      if (publicPath(pathname) && (request.method === 'GET' || request.method === 'HEAD')) {
        return env.ASSETS.fetch(new Request(new URL('/', request.url), { method: request.method }))
      }

      return Response.json({ error: 'not_found' }, { status: 404, headers })
    }

    if (request.method !== 'GET') {
      return Response.json(
        { error: 'method_not_allowed' },
        { status: 405, headers: { ...headers, Allow: 'GET' } },
      )
    }

    return Response.json(healthResponse, { headers })
  },
}
