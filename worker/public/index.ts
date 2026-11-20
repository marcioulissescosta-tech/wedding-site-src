import { HEALTH_PATH, healthResponse } from '../../shared/health'

const headers = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
}

export default {
  fetch(request: Request): Response {
    const { pathname } = new URL(request.url)

    if (pathname !== HEALTH_PATH) {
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
