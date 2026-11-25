import { INVITED_CONTENT_API, type SiteContent } from '../../shared/siteContent'
import { isOpaqueId } from '../../shared/rsvp'
import { GIFTS_API, type GiftDetail } from '../../shared/gifts'
import { createPublicWorker } from '../../worker/public/index'
import { json, problem } from '../../worker/public/responses'
import { fake } from '../messages-local-worker'
import { DEMO_WARNING, MAIN_EVENT, PROBE_KEY } from './constants'

const worker = createPublicWorker(fake)
type Env = Parameters<typeof worker.fetch>[1]
export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url)
    if (url.hostname !== '127.0.0.1' || url.protocol !== 'http:') return problem(403, 'local_demo_only')
    if (request.method === 'GET' && url.pathname === '/api/demo/status') {
      try {
        const [db, gifts, gallery] = await Promise.all([
          env.DB.prepare("SELECT count(*) AS total FROM d1_migrations WHERE name GLOB '000[1-7]_*.sql'").first<{ total: number }>(),
          env.GIFT_MEDIA?.get(PROBE_KEY), env.GALLERY_MEDIA?.get(PROBE_KEY),
        ])
        const values = await Promise.all([gifts, gallery].map(object => object ? new Response(object.body).text() : ''))
        const state = { migrations: db?.total ?? 0, giftsR2: values[0] === 'demo', galleryR2: values[1] === 'demo', fakeAI: Boolean(fake) }
        return json(state, state.migrations === 7 && state.giftsR2 && state.galleryR2 ? 200 : 503)
      } catch { return problem(503, 'demo_storage_unavailable') }
    }
    if (request.method === 'GET' && url.pathname === '/api/demo/mapa')
      return new Response('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Mapa simulado</title><main><h1>Mapa simulado</h1><p>DEMONSTRAÇÃO LOCAL — DADOS FICTÍCIOS</p><p>O link do mapa funciona. Nesta demonstração, o destino permanece local e não indica um endereço real.</p><a href="/evento">Voltar ao evento</a></main></html>', {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
          'Content-Security-Policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'" },
      })
    // Keep the production bindings out of the demonstration, even if present in an ambient file.
    const response = await worker.fetch(request, {
      DB: env.DB, ASSETS: env.ASSETS, GIFT_MEDIA: env.GIFT_MEDIA, GALLERY_MEDIA: env.GALLERY_MEDIA,
      SITE_EVENT_DETAILS_APPROVED: MAIN_EVENT,
      INVITE_CODE_DEMO: env.INVITE_CODE_DEMO, INVITE_CODE_PEPPER: env.INVITE_CODE_PEPPER, INVITE_CODE_ORIGIN: env.INVITE_CODE_ORIGIN,
    })
    if (request.method !== 'GET' || !response.ok) return response
    const vary = { Vary: 'Cookie, X-RSVP-Context' }
    if (url.pathname === INVITED_CONTENT_API) {
      const content = await response.json() as SiteContent
      if (content.event?.details?.mapUrl) content.event.details.mapUrl = '/api/demo/mapa'
      return json(content, 200, vary)
    }
    if (url.pathname.startsWith(GIFTS_API + '/') && isOpaqueId(url.pathname.slice(GIFTS_API.length + 1))) {
      const gift = await response.json() as GiftDetail
      if (gift.pix) {
        gift.pix = { ...gift.pix, key: `${DEMO_WARNING} · ${gift.pix.key}`,
          copyCode: `${DEMO_WARNING}\nVale-presente fictício · ${gift.title}`, simulation: true }
      }
      return json(gift, 200, vary)
    }
    return response
  },
}
