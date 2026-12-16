import { expect, test } from '@playwright/test'
import { ACCESS_ASSERTION_HEADER } from '../../shared/admin'
import { RSVP_CONTEXT_HEADER } from '../../shared/rsvp'
import { defaultGames, GAMES_API } from '../../shared/games'
import { ADMIN_CONTENT_API, CONTENT_API, HOME_MEDIA_API, INVITED_CONTENT_API, STORY_MEDIA_API, eventDate, eventExtraPath, type SiteContent } from '../../shared/siteContent'
import { createFixtureRuntime, fixtureGiftBucket, HOUR, seedGroup } from '../../scripts/rsvp-fixtures'
import { testPng } from '../../scripts/png-fixture'
import { syntheticEventExtras } from '../../scripts/site-content-fixtures'
import { adminContent } from '../../worker/content/admin'
import { publicContent } from '../../worker/content/public'
import { eventDetails } from '../../worker/content/validation'
import adminWorker from '../../worker/admin/index'
import { invitationApi } from '../../worker/public/rsvp/api'
import { createPublicWorker } from '../../worker/public/index'
import { sessionHeaders } from '../rsvp-fixtures'
import { call, fixture, runtime } from './helpers'

const path = (id: string, section: string) => `/content/${id}/${section}`
const save = (route: string, revision: number, draft: object) => call(route, { method: 'PATCH', body: { revision, draft } })
const publish = (route: string, revision: number, jwt?: string) => call(route + '/publish', { method: 'POST', body: { revision, approve: true }, jwt })
const notice = { notice: 'Aviso sintético', instructions: 'Orientação fictícia', venue: '', address: '', map: false }
const home = { headline: 'Chamada de teste', welcome: 'Bem-vindos à prévia fictícia', introduction: 'Primeira linha.\nSegunda linha com acentuação.' }

test('delivers the selected story, lodging and FAQ from published snapshots only', async () => {
  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    const group = await seedGroup(db, 'Conteúdo editorial')
    const other = await seedGroup(db, 'Outro evento para o conteúdo')
    const origin = 'https://site.example.invalid'
    const worker = createPublicWorker()
    const dispatch = (request: Request) => worker.fetch(request, { DB: db, ASSETS: { fetch } })
    const headers = await sessionHeaders(group.token, origin, dispatch)
    const read = (auth: HeadersInit = headers) => dispatch(new Request(origin + INVITED_CONTENT_API, { headers: auth }))
    const approved = {
      story: { blocks: [{ title: 'Capítulo aprovado', body: 'História fictícia.' }] },
      lodging: { items: [{ kind: 'TRANSPORT', title: 'Transporte aprovado', body: 'Orientação fictícia.', url: 'https://example.com/' }] },
      faq: { items: [{ question: 'Qual é o cenário?', answer: 'Uma demonstração fictícia.' }] },
    }
    expect((await select(group.eventId)).status).toBe(204)
    for (const [section, draft] of Object.entries(approved)) {
      const route = path(group.eventId, section)
      expect((await save(route, 0, draft)).status).toBe(204)
    }
    expect(await (await read()).json()).toEqual({})
    for (const section of Object.keys(approved)) expect((await publish(path(group.eventId, section), 1)).status).toBe(204)
    expect(await (await read()).json()).toEqual(approved)
    expect((await read({})).status).toBe(404)
    expect((await read(await sessionHeaders(other.token, origin, dispatch))).status).toBe(404)
    expect((await save(path(group.eventId, 'story'), 2, { blocks: [{ title: 'Novo rascunho', body: 'Ainda privado.' }] })).status).toBe(204)
    expect(await (await read()).json()).toEqual(approved)
    expect((await select(other.eventId)).status).toBe(204)
    expect((await read()).status).toBe(404)
  } finally { await local.dispose() }
})

test('isolates story block media by event, invitation and published revision', async () => {
  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    const bucket = await fixtureGiftBucket(local, 'GALLERY_MEDIA')
    const group = await seedGroup(db, 'Story photos fixture')
    const other = await seedGroup(db, 'Other story photos fixture')
    const { origin, credentials } = runtime()
    const route = path(group.eventId, 'story')
    const upload = async () => {
      const response = await fetch(origin + '/api/admin' + route + '/media', {
        method: 'PUT', body: Uint8Array.from(testPng()), headers: {
          Origin: origin, 'Content-Type': 'image/png', [ACCESS_ASSERTION_HEADER]: credentials.valid,
        },
      })
      expect(response.status).toBe(201)
      return (await response.json() as { id: string }).id
    }
    const publicOrigin = 'https://site.example.invalid'
    const worker = createPublicWorker()
    const dispatch = (request: Request) => worker.fetch(request, { DB: db, GALLERY_MEDIA: bucket, ASSETS: { fetch } })
    const session = await sessionHeaders(group.token, publicOrigin, dispatch)
    const otherSession = await sessionHeaders(other.token, publicOrigin, dispatch)
    const read = (id: string, headers: HeadersInit = session) =>
      dispatch(new Request(publicOrigin + STORY_MEDIA_API + '/' + id, { headers }))
    const draft = (id: string, alt: string) => ({
      blocks: [{ title: 'First chapter', body: 'Fictional story.', image: { id, alt } }],
    })
    expect((await select(group.eventId)).status).toBe(204)
    const initial = await upload()
    const replacement = await upload()
    expect((await call(route + '/media/' + initial, { jwt: null })).status).toBe(403)
    expect((await call(path(other.eventId, 'story') + '/media/' + initial)).status).toBe(404)
    const preview = await call(route + '/media/' + initial)
    expect(preview.status).toBe(200)
    expect(new TextDecoder().decode(await preview.arrayBuffer())).not.toContain('Synthetic metadata')
    expect((await save(path(other.eventId, 'story'), 0, draft(initial, 'Another event'))).status).toBe(409)
    expect((await save(route, 0, draft(initial, ''))).status).toBe(204)
    const approved = draft(initial, 'First photo')
    expect((await save(route, 1, approved)).status).toBe(204)
    expect((await read(initial)).status).toBe(404)
    expect((await publish(route, 2)).status).toBe(204)
    const content = await dispatch(new Request(publicOrigin + INVITED_CONTENT_API, { headers: session }))
    expect(await content.json()).toEqual({ story: approved })
    expect((await read(initial, {})).status).toBe(404)
    expect((await read(initial, otherSession)).status).toBe(404)
    expect((await dispatch(new Request(publicOrigin + HOME_MEDIA_API + '/' + initial))).status).toBe(404)
    const photo = await read(initial)
    expect(photo.status).toBe(200)
    expect(photo.headers.get('content-type')).toBe('image/png')
    expect(photo.headers.get('cache-control')).toBe('private, no-store')
    await photo.arrayBuffer()
    const decorative = draft(replacement, '')
    expect((await save(route, 3, decorative)).status).toBe(204)
    expect((await read(initial)).status).toBe(200)
    expect((await read(replacement)).status).toBe(404)
    expect((await publish(route, 4)).status).toBe(204)
    expect(await (await dispatch(new Request(publicOrigin + INVITED_CONTENT_API, { headers: session }))).json())
      .toEqual({ story: decorative })
    expect((await read(initial)).status).toBe(404)
    expect((await read(replacement)).status).toBe(200)
    expect((await call(route + '/unpublish', { method: 'POST', body: { revision: 5 } })).status).toBe(204)
    expect((await read(replacement)).status).toBe(404)
  } finally { await local.dispose() }
})

async function select(id: string) {
  const state = await (await call('/content/selection')).json() as { revision: number }
  return call('/content/selection', { method: 'POST', body: { eventId: id, revision: state.revision, approve: true } })
}

test('publishes Games by event with private access, ordered visibility and version checks', async () => {
  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    const group = await seedGroup(db, 'Games fictícios')
    const other = await seedGroup(db, 'Outro evento de Games')
    const route = `/games/${group.eventId}`
    const otherRoute = `/games/${other.eventId}`
    expect((await select(group.eventId)).status).toBe(204)
    const origin = 'https://site.example.invalid'
    const worker = createPublicWorker()
    const dispatch = (request: Request) => worker.fetch(request, { DB: db, ASSETS: { fetch } })
    const headers = await sessionHeaders(group.token, origin, dispatch)
    const outside = await sessionHeaders(other.token, origin, dispatch)
    const read = (auth: HeadersInit = headers) => dispatch(new Request(origin + GAMES_API, { headers: auth }))
    const publishGames = (body: object, options: { jwt?: null; origin?: string } = {}) =>
      call(route, { method: 'POST', body, ...options })
    const before = await (await call('/content/selection')).json()
    const original = defaultGames()
    expect((await read({})).status).toBe(404)
    expect((await read(outside)).status).toBe(404)
    const initial = await read()
    expect(initial.headers.get('cache-control')).toBe('private, no-store')
    expect(await initial.json()).toEqual({ items: original.map(item => item.id) })
    expect((await call(route, { jwt: null })).status).toBe(403)
    const adminInitial = await call(route)
    expect(adminInitial.headers.get('cache-control')).toBe('private, no-store')
    expect(await adminInitial.json()).toEqual({ version: 0, items: original })
    const changed = [...original].reverse().map(item => item.id === 'quiz' ? { ...item, visible: false } : item)
    const update = { version: 0, items: changed, approve: true }
    expect((await publishGames(update, { jwt: null })).status).toBe(403)
    expect((await publishGames(update, { origin: 'https://other.example.invalid' })).status).toBe(403)
    expect((await publishGames({ ...update, approve: false })).status).toBe(400)
    expect((await publishGames({ ...update, items: [changed[0], ...changed.slice(0, 3)] })).status).toBe(400)
    const attempts = await Promise.all([publishGames(update), publishGames(update)])
    expect(attempts.map(response => response.status).sort()).toEqual([200, 409])
    expect(await (await read()).json()).toEqual({ items: ['tie', 'bouquet', 'melvin'] })
    expect(await (await call(route)).json()).toEqual({ version: 1, items: changed })
    expect(await (await call(otherRoute)).json()).toEqual({ version: 0, items: original })
    expect(await (await call('/content/selection')).json()).toEqual(before)
    const none = changed.map(item => ({ ...item, visible: false }))
    expect((await publishGames({ version: 1, items: none, approve: true })).status).toBe(200)
    expect(await (await read()).json()).toEqual({ items: [] })
    await db.prepare("UPDATE invitations SET state = 'REVOKED' WHERE id = ?").bind(group.invitationId).run()
    expect((await read()).status).toBe(404)
  } finally { await local.dispose() }
})

test('publishes approved event copy with private facts retained, and exposes it only to the selected event', async () => {
  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    const selected = await seedGroup(db, 'Evento editorial')
    const other = await seedGroup(db, 'Outro evento editorial')
    const eventRoute = path(selected.eventId, 'event')
    const draft = { ...notice, venue: 'Local fictício restrito', address: 'Endereço fictício restrito', map: true,
      schedule: { date: '2039-10-15', time: '13:30', timeZone: 'America/Sao_Paulo' } }
    const editorial = { revision: 1, approve: true, editorialOnly: true }
    const origin = 'https://site.example.invalid'
    const worker = createPublicWorker()
    const dispatch = (request: Request) => worker.fetch(request, { DB: db, ASSETS: { fetch } })
    const headers = await sessionHeaders(selected.token, origin, dispatch)
    const read = (auth: HeadersInit) => dispatch(new Request(origin + INVITED_CONTENT_API, { headers: auth }))

    expect((await select(other.eventId)).status).toBe(204)
    expect((await save(eventRoute, 0, draft)).status).toBe(204)
    const previewRoute = eventRoute + '/preview?revision=1'
    expect((await call(previewRoute, { jwt: null })).status).toBe(403)
    const preview = await call(previewRoute)
    expect(preview.headers.get('cache-control')).toBe('private, no-store')
    const { eventPreview } = await preview.json()
    expect(eventPreview.details).toMatchObject({
      eventAt: Date.parse('2039-10-15T16:30:00Z'), timeZone: draft.schedule.timeZone,
      venue: draft.venue, address: draft.address,
    })
    expect(new URL(eventPreview.details.mapUrl).searchParams.get('query')).toBe(draft.address)
    expect((await publish(eventRoute, 1)).status).toBe(409)
    expect((await call(eventRoute + '/publish', { method: 'POST', body: editorial, jwt: null })).status).toBe(403)
    expect((await call(eventRoute + '/publish', { method: 'POST', body: editorial })).status).toBe(204)
    expect((await read(headers)).status).toBe(404)
    expect((await select(selected.eventId)).status).toBe(204)
    expect((await read({})).status).toBe(404)
    expect((await read(await sessionHeaders(other.token, origin, dispatch))).status).toBe(404)
    const response = await read(headers)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    const approved = { event: { notice: notice.notice, instructions: notice.instructions, details: null } }
    expect(await response.json()).toEqual(approved)
    expect((await (await call(eventRoute)).json()).draft).toEqual(draft)
    expect((await save(eventRoute, 2, { ...draft, notice: 'Aviso ainda em revisão' })).status).toBe(204)
    expect((await call(eventRoute + '/publish', { method: 'POST', body: editorial })).status).toBe(409)
    expect(await (await read(headers)).json()).toEqual(approved)
  } finally { await local.dispose() }
})

test('publishes event extras independently and isolates approved snapshots from drafts and other invitations', async () => {
  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    const group = await seedGroup(db, 'Catálogo editorial', { deadline: Date.now() - HOUR })
    const outside = await seedGroup(db, 'Outro catálogo')
    const event = group.eventId
    expect((await select(event)).status).toBe(204)
    const listing = syntheticEventExtras()
    const playlist = path(event, 'playlist')
    const dress = path(event, 'dress-code')
    const { credentials } = runtime()
    const origin = 'http://127.0.0.1:4173'
    const worker = createPublicWorker()
    const dispatch = (request: Request) => worker.fetch(request, { DB: db, ASSETS: { fetch } })
    const headers = await sessionHeaders(group.token, origin, dispatch)
    const read = (route: string, auth: HeadersInit = headers, method = 'GET') => dispatch(new Request(origin + route, { headers: auth, method }))
    const music = eventExtraPath('playlist')
    const colors = eventExtraPath('dress-code')
    expect((await save(playlist, 0, listing.playlist)).status).toBe(204)
    expect((await save(dress, 0, listing['dress-code'])).status).toBe(204)
    expect((await read(music)).status).toBe(204)
    expect((await read(colors)).status).toBe(204)
    expect((await call(playlist + '/preview?revision=1', { jwt: null })).status).toBe(403)
    expect((await (await call(playlist + '/preview?revision=1')).json()).draft).toEqual(listing.playlist)
    expect((await publish(playlist, 1)).status).toBe(204)
    const published = await read(music)
    expect(await published.json()).toEqual(listing.playlist)
    expect(published.headers.get('cache-control')).toBe('private, no-store')
    expect(published.headers.get('vary')).toContain('X-RSVP-Context')
    expect(published.headers.get('x-frame-options')).toBe('DENY')
    expect((await read(colors)).status).toBe(204)
    expect(await (await read(INVITED_CONTENT_API)).json()).toEqual({})
    expect(await (await read(CONTENT_API, {})).json()).toEqual({})
    expect((await read(music, {})).status).toBe(404)
    expect((await read(music, { Cookie: headers.Cookie })).status).toBe(404)
    expect((await read(music, await sessionHeaders(outside.token, origin, dispatch))).status).toBe(404)
    expect((await read(music + '/' + listing.playlist.sections[0].id)).status).toBe(404)
    expect((await read(music + '?eventId=' + event)).status).toBe(400)
    for (const method of ['HEAD', 'POST', 'PATCH', 'DELETE']) expect((await read(colors, headers, method)).status).toBe(405)

    const [first, second] = listing.playlist.sections
    const [a, b] = first.tracks
    const tracks = [a, ...Array.from({ length: 11 }, (_, index) => ({ ...a, id: crypto.randomUUID(), title: `Faixa adicional ${index + 1}` }))]
    const reordered = { sections: [{ ...second, title: first.title, tracks: [b] }, { ...first, tracks }] }
    expect((await save(playlist, 2, { sections: [{ ...first, tracks: [a, { ...b, id: a.id }] }] })).status).toBe(400)
    expect((await save(playlist, 2, { sections: [{ ...first, tracks: [{ ...a, artist: 'https://example.invalid' }] }] })).status).toBe(400)
    expect((await save(playlist, 2, { sections: [{ ...first, tracks: [{ ...a, title: 'spotify:track:ficticia' }] }] })).status).toBe(400)
    expect((await save(dress, 1, { sections: [{ ...listing['dress-code'].sections[0], colors: [{ id: a.id, name: '', note: '' }] }] })).status).toBe(400)
    const dressSection = listing['dress-code'].sections[0]
    const [dressColor, legacyColor] = dressSection.colors
    const dressWith = (swatches: unknown[]) => ({ sections: [{ ...dressSection, colors: [{ ...dressColor, swatches }, legacyColor] }] })
    for (const swatches of [['#123'], ['#123456\n'], ['url(https://example.com/)'], [123], Array(9).fill('#ffffff')])
      expect((await save(dress, 1, dressWith(swatches))).status).toBe(400)
    const writes = await Promise.all([
      call(playlist, { method: 'PATCH', body: { revision: 2, draft: reordered }, jwt: credentials.valid }),
      call(playlist, { method: 'PATCH', body: { revision: 2, draft: reordered }, jwt: credentials.second }),
    ])
    expect(writes.map(result => result.status).sort()).toEqual([204, 409])
    expect(await (await read(music)).json()).toEqual(listing.playlist)
    expect((await publish(dress, 1, credentials.second)).status).toBe(204)
    expect(await (await read(colors)).json()).toEqual(listing['dress-code'])
    expect((await save(dress, 2, dressWith(['#FFFFFF', '#C0FFEE']))).status).toBe(204)
    expect(await (await read(colors)).json()).toEqual(listing['dress-code'])
    const approvedDress = dressWith(['#ffffff', '#c0ffee'])
    expect((await publish(dress, 3)).status).toBe(204)
    expect(await (await read(colors)).json()).toEqual(approvedDress)
    expect((await publish(playlist, 2)).status).toBe(409)
    expect((await publish(playlist, 3)).status).toBe(204)
    expect(await (await read(music)).json()).toEqual(reordered)
    expect((await call(playlist + '/unpublish', { method: 'POST', body: { revision: 4 } })).status).toBe(204)
    expect((await read(music)).status).toBe(204)
    expect(await (await read(colors)).json()).toEqual(approvedDress)
    expect((await call(playlist, { method: 'DELETE', body: { revision: 5 } })).status).toBe(204)
    const audit = await (await call(path(event, 'audit'))).json() as { items: { section: string; action: string; result: string; actor: string }[] }
    expect(audit.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ section: 'playlist', action: 'REMOVE', result: 'SUCCESS' }),
      expect.objectContaining({ section: 'playlist', action: 'SAVE', result: 'REJECTED' }),
      expect.objectContaining({ section: 'dress-code', action: 'PUBLISH', result: 'SUCCESS' }),
    ]))
    expect(new Set(audit.items.filter(row => row.action !== 'SELECT').map(row => row.actor)).size).toBe(2)

    for (const change of [
      'expires_at=1',
      "state='REVOKED'",
      'token_hash=lower(hex(randomblob(32)))',
    ]) {
      const invited = await seedGroup(db, 'Sessão afetada', { eventId: event })
      const credential = await sessionHeaders(invited.token, origin, dispatch)
      await db.prepare(`UPDATE invitations SET ${change} WHERE id=?`).bind(invited.invitationId).run()
      expect((await read(colors, credential)).status).toBe(404)
    }
    await db.prepare('UPDATE invitation_sessions SET expires_at=1 WHERE context=?').bind(headers[RSVP_CONTEXT_HEADER]).run()
    expect((await read(colors)).status).toBe(404)
    const fresh = await sessionHeaders(group.token, origin, dispatch)
    const past = Date.now() - 30 * 60_000
    await db.prepare('UPDATE events SET event_at=?, shutdown_at=? WHERE id=?').bind(past, past, event).run()
    expect((await read(colors, fresh)).status).toBe(404)
  } finally { await local.dispose() }
})

test('publishes only authorized Home media from the selected approved revision', async () => {
  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    const bucket = await fixtureGiftBucket(local, 'GALLERY_MEDIA')
    const { eventId: event } = await seedGroup(db, 'Home fotográfica fictícia')
    const { eventId: other } = await seedGroup(db, 'Outra Home fictícia')
    const { origin, credentials } = runtime()
    const worker = createPublicWorker()
    const env = { DB: db, GALLERY_MEDIA: bucket, ASSETS: { async fetch() { return new Response('static shell') } } }
    const read = (pathname: string, method = 'GET') => worker.fetch(new Request('http://127.0.0.1' + pathname, { method }), env)
    const route = path(event, 'home')
    const upload = (actor: string | undefined, source = origin, bytes = Uint8Array.from(testPng())) =>
      fetch(origin + ADMIN_CONTENT_API + '/' + event + '/home/media', { method: 'PUT', body: bytes,
        headers: { Origin: source, 'Content-Type': 'image/png', ...(actor ? { [ACCESS_ASSERTION_HEADER]: actor } : {}) } })
    expect((await select(event)).status).toBe(204)
    expect((await upload(undefined)).status).toBe(403)
    expect((await upload(credentials.valid, 'https://external.invalid')).status).toBe(403)
    expect((await upload(credentials.valid, origin, Uint8Array.of(1, 2, 3))).status).toBe(400)
    const uploaded = await upload(credentials.valid)
    expect(uploaded.status).toBe(201)
    const { id } = await uploaded.json() as { id: string }
    const media = HOME_MEDIA_API + '/' + id
    expect((await call(route + '/media/' + id, { jwt: null })).status).toBe(403)
    expect((await call(path(other, 'home') + '/media/' + id)).status).toBe(404)
    const preview = await call(route + '/media/' + id)
    expect(preview.headers.get('cache-control')).toBe('private, no-store')
    expect(new TextDecoder().decode(await preview.arrayBuffer())).not.toContain('Synthetic metadata')
    let draft = { ...home, hero: { id, alt: 'Figura fictícia', approvedForPublicUse: false } }
    expect((await save(path(other, 'home'), 0, draft)).status).toBe(409)
    expect((await save(route, 0, draft)).status).toBe(204)
    expect((await publish(route, 1)).status).toBe(409)
    expect((await read(media)).status).toBe(404)
    expect((await read('/')).headers.get('link')).toBeNull()
    expect(await (await read(CONTENT_API)).json()).toEqual({})
    draft = { ...draft, hero: { ...draft.hero, approvedForPublicUse: true } }
    expect((await save(route, 1, draft)).status).toBe(204)
    expect((await publish(route, 2)).status).toBe(204)
    expect(await (await read(CONTENT_API)).json()).toEqual({ home: { ...home, hero: { id, alt: 'Figura fictícia', width: 2, height: 1 } } })
    expect((await read(media)).headers.get('cache-control')).toBe('no-store')
    const head = await read(media, 'HEAD')
    expect(head.status).toBe(200)
    expect(await head.text()).toBe('')
    expect((await read(media + '?eventId=' + other)).status).toBe(404)
    const shell = await read('/')
    expect(shell.headers.get('link')).toContain(`<${media}>; rel=preload; as=image`)
    expect(await shell.text()).not.toContain(id)
    expect((await save(route, 3, home)).status).toBe(204)
    expect((await read(media)).status).toBe(200)
    expect((await select(other)).status).toBe(204)
    expect((await read(media)).status).toBe(404)
    expect((await select(event)).status).toBe(204)
    expect((await call(route + '/unpublish', { method: 'POST', body: { revision: 4 } })).status).toBe(204)
    expect((await read(media)).status).toBe(404)
    expect((await read('/')).headers.get('link')).toBeNull()
  } finally { await local.dispose() }
})

test('isolates event snapshots, previews exact revisions and audits the two Access identities', async () => {
  const first = fixture('content').eventId
  const second = fixture('contentOther').eventId
  const route = path(first, 'home')
  const { bindings, credentials } = runtime()
  expect((await call(route, { jwt: null })).status).toBe(403)
  expect((await call(route + '/preview?revision=1', { jwt: credentials.outside })).status).toBe(403)
  expect((await call(route + '/publish', { jwt: credentials.badSignature, method: 'POST', body: { revision: 1, approve: true } })).status).toBe(403)
  const alternate = new Request('http://localhost:4173' + ADMIN_CONTENT_API + '/selection', { headers: { [ACCESS_ASSERTION_HEADER]: credentials.valid } })
  expect((await adminWorker.fetch(alternate, bindings as Parameters<typeof adminWorker.fetch>[1])).status).toBe(403)
  expect((await call(route, { origin: 'https://other.example.invalid', method: 'PATCH', body: { revision: 0, draft: home } })).status).toBe(403)
  expect((await select(first)).status).toBe(204)
  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    const url = new URL(CONTENT_API, 'https://public.example.invalid')
    const publicRead = async () => {
      const response = await publicContent(new Request(url), url, db, {})
      expect(response.headers.get('cache-control')).toBe('no-store')
      return await response.json() as SiteContent
    }
    expect((await save(route, 0, home)).status).toBe(204)
    expect(await publicRead()).toEqual({})
    const preview = await call(route + '/preview?revision=1', { jwt: credentials.second })
    expect((await preview.json()).draft).toEqual(home)
    expect(preview.headers.get('cache-control')).toBe('private, no-store')
    expect((await call(route + '/publish', { method: 'POST', body: { revision: 1, approve: false } })).status).toBe(400)
    const races = await Promise.all([publish(route, 1, credentials.second), publish(route, 1, credentials.second)])
    expect(races.map(response => response.status).sort()).toEqual([204, 409])
    expect(await publicRead()).toEqual({ home })
    const next = { ...home, welcome: 'Revisão fictícia posterior' }
    expect((await save(route, 2, next)).status).toBe(204)
    expect(await publicRead()).toEqual({ home })
    expect((await call(route + '/preview?revision=2')).status).toBe(409)
    expect((await publish(route, 2)).status).toBe(409)
    expect((await (await call(route + '/preview?revision=3')).json()).draft).toEqual(next)
    expect((await publish(route, 3)).status).toBe(204)
    expect(await publicRead()).toEqual({ home: next })
    const story = { blocks: [{ title: 'História de outro evento fictício', body: 'Texto sintético.' }] }
    expect((await save(path(second, 'story'), 0, story)).status).toBe(204)
    expect((await publish(path(second, 'story'), 1)).status).toBe(204)
    expect((await select(second)).status).toBe(204)
    expect(await publicRead()).toEqual({})
    const guestUrl = new URL(INVITED_CONTENT_API, url)
    const auth = await sessionHeaders(fixture('contentOther').token, url.origin, req => invitationApi(req, new URL(req.url), db))
    expect(await (await publicContent(new Request(guestUrl, { headers: auth }), guestUrl, db, {}, true)).json()).toEqual({ story })
    const before = await db.prepare('SELECT rsvp_deadline_at AS deadline FROM events WHERE id = ?').bind(second).first<{ deadline: number }>()
    const now = Date.now()
    await db.prepare('UPDATE events SET rsvp_deadline_at = ?, event_at = ?, shutdown_at = ? WHERE id = ?').bind(now - 30, now - 20, now - 10, second).run()
    try {
      expect(await publicRead()).toEqual({})
      await db.prepare('UPDATE events SET shutdown_at = NULL, purge_deadline_at = ? WHERE id = ?').bind(now - 10, second).run()
      expect(await publicRead()).toEqual({})
      expect((await call(path(second, 'story'))).status).toBe(404)
    } finally {
      await db.prepare('UPDATE events SET rsvp_deadline_at = ?, event_at = NULL, shutdown_at = NULL, purge_deadline_at = NULL WHERE id = ?')
        .bind(before!.deadline, second).run()
    }
    expect((await select(first)).status).toBe(204)
    expect((await call(route + '/unpublish', { method: 'POST', body: { revision: 4 } })).status).toBe(204)
    expect(await publicRead()).toEqual({})
    expect((await (await call(route)).json()).draft).toEqual(next)
    expect((await call(route, { method: 'DELETE', body: { revision: 5 } })).status).toBe(204)
    expect((await (await call(route)).json()).draft).toBeNull()
    const audit = await (await call(path(first, 'audit'))).json() as { items: { action: string; actor: string; result: string }[] }
    const saveActor = audit.items.find(entry => entry.action === 'SAVE')?.actor
    const publishActors = new Set(audit.items.filter(entry => entry.action === 'PUBLISH' && entry.result === 'SUCCESS').map(entry => entry.actor))
    expect(publishActors.size).toBe(2)
    expect(publishActors.has(saveActor!)).toBe(true)
    expect(JSON.stringify(audit)).not.toContain(home.introduction)
  } finally { await local.dispose() }
})

test('strictly validates text, links and FAQ while retaining accent and list order', async () => {
  const event = fixture('contentOther').eventId
  expect((await save(path(event, 'home'), 0, { ...home, welcome: '<img src=x onerror=alert(1)>' })).status).toBe(400)
  expect((await save(path(event, 'home'), 0, { ...home, headline: 'x'.repeat(121) })).status).toBe(400)
  expect((await save(path(event, 'home'), 0, { ...home, headline: '/convite#' + 'a'.repeat(43) })).status).toBe(400)
  for (const url of ['javascript:alert(1)', 'data:text/html,foo', 'http://example.com', 'https://example.com@redirect.com',
    'https://example.com:443/', 'https://example.com/share?q=evil', 'https://example.com/share#data',
    'https://127.0.0.1/', 'https://fake.invalid', 'https://example.com/%63onvite', 'https://example.com/share%0a']) {
    expect((await save(path(event, 'lodging'), 0, { items: [{ title: 'Teste', body: 'Sintético', kind: 'TRANSPORT', url }] })).status).toBe(400)
  }
  const lodging = { items: [
    { title: 'Hospedagem de teste', body: 'Sintético', kind: 'LODGING', url: 'https://example.com/Share-abcd1234' },
    { title: 'Transporte de teste', body: 'Sintético', kind: 'TRANSPORT', url: 'https://example.org' },
  ] }
  const lodgingPath = path(event, 'lodging')
  expect((await save(lodgingPath, 0, lodging)).status).toBe(204)
  const stored = { items: [lodging.items[0], { ...lodging.items[1], url: 'https://example.org/' }] }
  expect((await (await call(lodgingPath + '/preview?revision=1')).json()).draft).toEqual(stored)
  expect((await publish(lodgingPath, 1)).status).toBe(204)
  const entries = { items: [{ question: 'Onde está o mapa?', answer: 'Em preparação.' }, { question: 'Há transporte?', answer: 'Orientação sintética.' }] }
  expect((await save(path(event, 'faq'), 0, { items: [entries.items[1], { question: 'HA TRANSPORTE', answer: 'Duplicada' }] })).status).toBe(400)
  expect((await save(path(event, 'faq'), 0, entries)).status).toBe(204)
  expect((await (await call(path(event, 'faq') + '/preview?revision=1')).json()).draft).toEqual(entries)
})

test('gates event facts and map on DEC-010, valid operational data and review of the same timestamp', async () => {
  const event = fixture('content').eventId
  expect((await select(event)).status).toBe(204)
  const route = path(event, 'event')
  const fakeFacts = { ...notice, venue: 'Cenário fictício de teste', address: 'Referência sintética sem endereço real', map: true }
  expect((await save(route, 0, { ...fakeFacts, eventAt: 1234 })).status).toBe(400)
  expect((await save(route, 0, fakeFacts)).status).toBe(204)
  expect((await publish(route, 1)).status).toBe(409)
  expect((await (await call(route + '/preview?revision=1')).json()).eventPreview.details).toBeNull()
  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    const before = (await db.prepare('SELECT rsvp_deadline_at AS deadline, event_at AS eventAt, time_zone AS timeZone FROM events WHERE id = ?')
      .bind(event).first<{ deadline: number; eventAt: number | null; timeZone: string }>())!
    expect(before.eventAt).toBeNull()
    expect(eventDetails(fakeFacts, before.deadline, 'Zona/Inexistente')).toBeUndefined()
    expect(eventDetails({ ...fakeFacts, address: '' }, before.deadline, before.timeZone)).toBeUndefined()
    const localEnv = { SITE_EVENT_DETAILS_APPROVED: event }
    const adminUrl = new URL('/api/admin' + route + '/publish', runtime().origin)
    const enabledPublish = () => adminContent(new Request(adminUrl, { method: 'POST',
      headers: { Origin: adminUrl.origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: 1, approve: true }) }),
    adminUrl, db, localEnv, 'a'.repeat(64))
    expect((await enabledPublish()).status).toBe(409)
    const instant = before.deadline + 60_000
    await db.prepare('UPDATE events SET event_at = ? WHERE id = ?').bind(instant, event).run()
    try {
      expect((await enabledPublish()).status).toBe(204)
      const url = new URL(INVITED_CONTENT_API, 'https://public.example.invalid')
      const headers = await sessionHeaders(fixture('content').token, url.origin, request => invitationApi(request, new URL(request.url), db))
      const current = async (env = {}) => (await (await publicContent(new Request(url, { headers }), url, db, env, true)).json() as SiteContent).event
      expect((await current())?.details).toBeNull()
      const facts = (await current(localEnv))?.details
      expect(facts).toMatchObject({ eventAt: instant, timeZone: before.timeZone })
      expect(new URL(facts!.mapUrl!).searchParams.get('query')).toBe(fakeFacts.address)
      expect(eventDate(instant, before.timeZone) === eventDate(instant, 'UTC')).toBe(false)
      await db.prepare('UPDATE events SET event_at = ? WHERE id = ?').bind(instant + 60_000, event).run()
      expect((await current(localEnv))?.details).toBeNull()
      expect((await db.prepare('SELECT rsvp_deadline_at AS deadline FROM events WHERE id = ?').bind(event).first())?.deadline).toBe(before.deadline)
    } finally { await db.prepare('UPDATE events SET event_at = NULL WHERE id = ?').bind(event).run() }
    expect((await call(route + '/unpublish', { method: 'POST', body: { revision: 2 } })).status).toBe(204)
    expect((await save(route, 3, notice)).status).toBe(204)
    expect((await publish(route, 4)).status).toBe(204)
  } finally { await local.dispose() }
})

test('persists the approved schedule atomically and exposes its event time zone only to invited guests', async () => {
  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    const deadline = Date.parse('2037-01-01T00:00:00Z')
    const group = await seedGroup(db, 'Casamento fictício com fuso', { deadline })
    const event = group.eventId
    const route = path(event, 'event')
    const schedule = { date: '2037-07-04', time: '18:45', timeZone: 'America/New_York' }
    const firstInstant = Date.parse('2037-07-04T22:45:00Z')
    const env = { SITE_EVENT_DETAILS_APPROVED: event }
    const approvedRequest = (action: string, revision: number, method = 'GET') => {
      const url = new URL('/api/admin' + route + action, runtime().origin)
      if (method === 'GET') url.searchParams.set('revision', String(revision))
      return adminContent(new Request(url, method === 'GET' ? {} : { method,
        headers: { Origin: url.origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision, approve: true }) }), url, db, env, 'a'.repeat(64))
    }
    const canonical = () => db.prepare('SELECT event_at AS eventAt, time_zone AS timeZone, rsvp_deadline_at AS deadline FROM events WHERE id = ?')
      .bind(event).first()
    const origin = 'https://site.example.invalid'
    const worker = createPublicWorker()
    const dispatch = (request: Request) => worker.fetch(request, { DB: db, ASSETS: { fetch }, ...env })
    const headers = await sessionHeaders(group.token, origin, dispatch)
    const read = async () => (await (await dispatch(new Request(origin + INVITED_CONTENT_API, { headers }))).json() as SiteContent).event

    expect((await select(event)).status).toBe(204)
    const before = await canonical()
    for (const invalid of [
      { ...schedule, timeZone: 'Zona/Inexistente' },
      { ...schedule, date: '2037-03-08', time: '02:30' },
      { ...schedule, date: '2037-11-01', time: '01:30' },
    ]) expect((await save(route, 0, { ...notice, schedule: invalid })).status).toBe(400)
    expect((await save(route, 0, { ...notice, schedule })).status).toBe(204)
    expect(await canonical()).toEqual(before)
    expect(await read()).toBeUndefined()
    expect((await publish(route, 1)).status).toBe(409)
    expect((await (await approvedRequest('/preview', 1)).json()).eventPreview.details).toMatchObject({ eventAt: firstInstant, timeZone: schedule.timeZone })

    const publishResults = await Promise.all([approvedRequest('/publish', 1, 'POST'), approvedRequest('/publish', 1, 'POST')])
    expect(publishResults.map(response => response.status).sort()).toEqual([204, 409])
    expect(await canonical()).toEqual({ eventAt: firstInstant, timeZone: schedule.timeZone, deadline })
    expect((await read())?.details).toMatchObject({ eventAt: firstInstant, timeZone: schedule.timeZone, venue: '', mapUrl: null })
    expect(eventDate(firstInstant, schedule.timeZone)).toContain('18:45')
    expect((await dispatch(new Request(origin + INVITED_CONTENT_API))).status).toBe(404)

    expect((await save(route, 2, { ...notice, schedule: { ...schedule, date: '2036-12-31' } })).status).toBe(204)
    expect((await approvedRequest('/publish', 3, 'POST')).status).toBe(409)
    expect((await read())?.details?.eventAt).toBe(firstInstant)
    expect((await save(route, 3, { ...notice, schedule: { ...schedule, timeZone: 'Europe/Lisbon' } })).status).toBe(204)
    expect((await read())?.details?.timeZone).toBe(schedule.timeZone)
    expect((await approvedRequest('/publish', 4, 'POST')).status).toBe(204)
    const updated = { eventAt: Date.parse('2037-07-04T17:45:00Z'), timeZone: 'Europe/Lisbon' }
    expect(await canonical()).toEqual({ ...updated, deadline })
    expect((await read())?.details).toMatchObject(updated)
    expect(eventDate(updated.eventAt, updated.timeZone)).toContain('18:45')
  } finally { await local.dispose() }
})
