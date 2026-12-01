import { expect, test } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { GIFTS_API } from '../../shared/gifts'
import { MURAL_API, REVOKE_API, type AdminMessage, type AdminMuralPage } from '../../shared/messages'
import { createFixtureRuntime } from '../../scripts/rsvp-fixtures'
import { publicGiftApi } from '../../worker/gifts/public'
import { mural, revokeMessage } from '../../worker/gifts/messages'
import { invitationApi } from '../../worker/public/rsvp/api'
import { sessionHeaders } from '../rsvp-fixtures'
import { call, fixture, runtime } from './helpers'
import { messageFixtures } from './messages-fixtures'

test('protects preview and publishes layout by event with optimistic versions and audit', async () => {
  const group = fixture('messages')
  const outside = fixture('contentOther')
  const base = '/gifts/messages/presentation/' + group.eventId
  const save = (layout: string, version: number) => call(base, { method: 'PATCH', body: { layout, version } })
  expect((await call(base + '/preview', { jwt: null })).status).toBe(403)
  expect((await call(base + '/preview', { jwt: runtime().credentials.outside })).status).toBe(403)
  expect(await (await call(base)).json()).toEqual({ draftLayout: 'CARDS', publishedLayout: 'CARDS', version: 0, publishedAt: null })
  expect((await save('TIMELINE', 0)).status).toBe(400)
  expect((await call(base, { method: 'PATCH', origin: 'https://outside.invalid', body: { layout: 'QUOTES', version: 0 } })).status).toBe(403)
  const twoSaves = await Promise.all([save('QUOTES', 0),
    call(base, { method: 'PATCH', body: { layout: 'QUOTES', version: 0 }, jwt: runtime().credentials.second })])
  expect(twoSaves.map(response => response.status).sort()).toEqual([204, 409])
  expect((await (await call(base + '/preview')).json()).settings).toMatchObject({ draftLayout: 'QUOTES', publishedLayout: 'CARDS', version: 1 })
  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    const origin = 'http://127.0.0.1:4321'
    const url = new URL(MURAL_API, origin)
    const authFor = (token: string) => sessionHeaders(token, origin, req => invitationApi(req, new URL(req.url), db))
    const auth = await authFor(group.token)
    const read = async (headers = auth) => (await mural(new Request(url, { headers }), url, { DB: db })).json()
    const initial = await read()
    expect(initial.layout).toBe('CARDS')
    expect((await call(base + '/publish', { method: 'POST', body: { version: 2 } })).status).toBe(409)
    expect((await call(base + '/publish', { method: 'POST', body: { version: 1 } })).status).toBe(204)
    expect(await read()).toEqual({ ...initial, layout: 'QUOTES' })
    expect((await read(await authFor(outside.token))).layout).toBe('CARDS')
    expect((await save('COMIC_BUBBLES', 2)).status).toBe(204)
    expect((await read()).layout).toBe('QUOTES')
    expect((await call(base + '/publish', { method: 'POST', body: { version: 3 } })).status).toBe(204)
    expect(await read()).toEqual({ ...initial, layout: 'COMIC_BUBBLES' })
    const { results } = await db.prepare('SELECT action,layout,version FROM mural_presentation_audit WHERE event_id=? ORDER BY id')
      .bind(group.eventId).all()
    expect(results).toEqual([
      { action: 'SAVE_DRAFT', layout: 'QUOTES', version: 1 }, { action: 'PUBLISH', layout: 'QUOTES', version: 2 },
      { action: 'SAVE_DRAFT', layout: 'COMIC_BUBBLES', version: 3 }, { action: 'PUBLISH', layout: 'COMIC_BUBBLES', version: 4 },
    ])
  } finally { await local.dispose() }
})

test('gates moderation on Access and valid consent and immediately enforces the backend wall', async () => {
  const base = '/gifts/messages'
  expect((await call(base, { jwt: null })).status).toBe(403)
  expect((await call(base + '/audit', { jwt: runtime().credentials.outside })).status).toBe(403)
  expect((await call(base + '/export')).status).toBe(404)
  const examples = messageFixtures()
  const privateRows = await (await call(base + '?status=PRIVATE')).json() as { items: AdminMessage[] }
  const item = privateRows.items.find(item => item.body === examples.privateBody)!
  expect(item.sender).toBe('Pessoa fictícia')
  const search = base + '?view=reports&q=' + encodeURIComponent(examples.privateBody)
  expect((await call(search, { jwt: null })).status).toBe(403)
  const searched = await call(search)
  expect(searched.headers.get('cache-control')).toBe('private, no-store')
  expect(await searched.json()).toMatchObject({ items: [{ id: item.id }], counts: { all: 1, PRIVATE: 1, queue: 0 } })
  expect(await (await call(search + '&queue=1')).json()).toMatchObject({ items: [], counts: { PRIVATE: 1, queue: 0 } })
  const view = base + '?view=mural'
  const metrics = base + '?view=metrics'
  expect((await call(view, { jwt: null })).status).toBe(403)
  expect((await call(metrics, { jwt: runtime().credentials.outside })).status).toBe(403)
  expect((await call(metrics + '&q=Pessoa')).status).toBe(400)
  const totals = await call(metrics)
  expect(totals.headers.get('cache-control')).toBe('private, no-store')
  const counts = await totals.json() as AdminMuralPage['counts']
  expect(counts.PRIVATE).toBeGreaterThan(0)
  expect(counts).not.toHaveProperty('items')
  const viewSearch = view + '&q=' + encodeURIComponent(examples.privateBody)
  const exact = await (await call(viewSearch)).json() as AdminMuralPage
  expect(exact).toMatchObject({ total: 1, items: [{ id: item.id, canApprove: false }] })
  expect(exact.counts).toEqual(counts)
  expect(await (await call(viewSearch + '&queue=1')).json()).toMatchObject({ total: 0, items: [] })
  const first = await (await call(view + '&limit=1')).json() as AdminMuralPage
  const next = await (await call(view + '&limit=1&offset=1')).json() as AdminMuralPage
  expect(first.hasMore).toBe(true)
  expect(first.items[0].id).not.toBe(next.items[0].id)
  expect(next.total).toBe(first.total)
  const moderate = (id: string, action: string, version: number, origin?: string) => call(`${base}/${id}/moderation`,
    { method: 'POST', body: { action, version }, origin })
  expect((await moderate(item.id, 'APPROVE', 1)).status).toBe(409)
  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    const origin = 'http://127.0.0.1:4321'
    const group = fixture('messages')
    const readPreview = async (eventId = group.eventId) => {
      const response = await call('/gifts/messages/presentation/' + eventId + '/preview')
      expect(response.status).toBe(200)
      return (await response.json()).items
    }
    const auth = await sessionHeaders(group.token, origin, request => invitationApi(request, new URL(request.url), db))
    const post = (path: string, body: object, headers?: Record<string, string>) => {
      const url = new URL(path, origin)
      return { url, request: new Request(url, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }) }
    }
    const readWall = async () => {
      const url = new URL(MURAL_API, origin)
      const response = await mural(new Request(url, { headers: auth }), url, { DB: db })
      expect(response.headers.get('cache-control')).toBe('no-store')
      return ((await response.json()) as { items: { body: string; author: string }[] }).items
    }
    const newMessage = async (body: string) => {
      const receipt = randomBytes(32).toString('hex')
      const { request, url } = post(`${GIFTS_API}/${examples.gift.id}/contributions`, {
        challenge: null, operationId: crypto.randomUUID(), name: 'Pessoa sintética identificável', receipt,
        message: { body, consent: true, mode: 'MANUAL' },
      }, auth)
      expect((await publicGiftApi(request, url, { DB: db }, group.eventId)).status).toBe(201)
      const queue = await (await call(base + '?queue=1')).json() as { items: AdminMessage[] }
      expect(queue.items.every(row => row.consent && row.status === 'PENDING_REVIEW' && row.body !== examples.privateBody)).toBe(true)
      const target = queue.items.find(row => row.body === body)!
      return { ...target, receipt }
    }
    const message = await newMessage('Mensagem sintética para revogar.')
    expect(await readWall()).toEqual([])
    expect(await readPreview()).toEqual([])
    expect((await moderate(message.id, 'APPROVE', 1, 'https://other.example.invalid')).status).toBe(403)
    const pendingSearch = view + '&q=' + encodeURIComponent(message.body)
    expect(await (await call(pendingSearch + '&queue=1')).json()).toMatchObject({ total: 1, items: [{ id: message.id, canApprove: true }] })
    const race = await Promise.all([moderate(message.id, 'APPROVE', 1),
      call(base + '/' + message.id + '/moderation', { method: 'POST', jwt: runtime().credentials.second, body: { action: 'APPROVE', version: 1 } })])
    expect(race.map(response => response.status).sort()).toEqual([204, 409])
    expect(await readWall()).toEqual([{ id: message.id, body: message.body, author: 'P.', likes: 0, likedByInvitation: false }])
    expect(await readPreview()).toEqual([{ id: message.id, body: message.body, author: 'P.', likes: 0 }])
    expect(await readPreview(fixture('contentOther').eventId)).toEqual([])
    const deniedLive = new URL(MURAL_API, 'https://test.example.invalid')
    expect((await mural(new Request(deniedLive), deniedLive, { DB: db })).status).toBe(404)
    const revoke = async (receipt: string) => {
      const { request, url } = post(REVOKE_API, { receipt, challenge: null })
      return revokeMessage(request, url, { DB: db })
    }
    const wrong = await revoke(randomBytes(32).toString('hex'))
    expect(await wrong.json()).toEqual({ status: 'PROCESSED' })
    expect(await readWall()).toHaveLength(1)
    expect(await (await revoke(message.receipt)).json()).toEqual({ status: 'PROCESSED' })
    expect(await readWall()).toEqual([])
    expect(await readPreview()).toEqual([])
    expect((await revoke(message.receipt)).status).toBe(200)
    expect(await (await call(pendingSearch)).json()).toMatchObject({ items: [{ id: message.id, canApprove: false, revokedAt: expect.any(Number) }] })
    expect(await (await call(pendingSearch + '&queue=1')).json()).toMatchObject({ total: 0, items: [] })
    expect((await moderate(message.id, 'APPROVE', 3)).status).toBe(409)

    for (const action of ['REJECT', 'UNPUBLISH']) {
      const target = await newMessage(`Mensagem sintética para ${action}.`)
      expect((await moderate(target.id, 'APPROVE', 1)).status).toBe(204)
      expect(await readWall()).toHaveLength(1)
      expect((await moderate(target.id, action, 2)).status).toBe(204)
      expect(await readWall()).toEqual([])
      expect((await moderate(target.id, 'APPROVE', 3)).status).toBe(409)
    }

    const hide = await newMessage('Mensagem sintética de presente oculto.')
    expect((await moderate(hide.id, 'APPROVE', 1)).status).toBe(204)
    expect(await readWall()).toHaveLength(1)
    const giftPublication = `/gifts/${examples.gift.id}/publication`
    expect((await call(giftPublication, { method: 'POST', body: { version: 1, published: false } })).status).toBe(204)
    try {
      expect(await readWall()).toEqual([])
      expect((await call(base + '?status=APPROVED')).status).toBe(200)
    } finally {
      expect((await call(giftPublication, { method: 'POST', body: { version: 2, published: true } })).status).toBe(204)
    }
    expect((await moderate(hide.id, 'UNPUBLISH', 2)).status).toBe(204)
    const logs = await (await call(base + '/audit?limit=50')).json() as { items: { action: string; messageId: string; actor: string }[] }
    expect(logs.items.filter(row => row.messageId === message.id && row.action === 'REVOKE')).toEqual([
      expect.objectContaining({ actor: 'SENDER', result: 'SUCCESS' }),
    ])
    const report = JSON.stringify(logs)
    expect(report.includes(message.receipt) || report.includes(message.body)).toBe(false)
    const legacy = await (await call(`/gifts/contributions?giftId=${examples.gift.id}`)).text()
    const csvResponse = await call('/export', { method: 'POST', body: { q: '', invitationId: fixture('messages').invitationId, status: null } })
    expect(csvResponse.status).toBe(200)
    const csv = await csvResponse.text()
    expect(legacy.includes(message.body) || csv.includes(message.body)).toBe(false)
  } finally { await local.dispose() }
})
