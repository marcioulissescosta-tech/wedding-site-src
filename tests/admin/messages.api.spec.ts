import { expect, test } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { GIFTS_API } from '../../shared/gifts'
import { MURAL_API, REVOKE_API, type AdminMessage } from '../../shared/messages'
import { createFixtureRuntime } from '../../scripts/rsvp-fixtures'
import { publicGiftApi } from '../../worker/gifts/public'
import { mural, revokeMessage } from '../../worker/gifts/messages'
import { invitationApi } from '../../worker/public/rsvp/api'
import { sessionHeaders } from '../rsvp-fixtures'
import { call, fixture, runtime } from './helpers'
import { messageFixtures } from './messages-fixtures'

test('gates moderation on Access and valid consent and immediately enforces the backend wall', async () => {
  const base = '/gifts/messages'
  expect((await call(base, { jwt: null })).status).toBe(403)
  expect((await call(base + '/audit', { jwt: runtime().credentials.outside })).status).toBe(403)
  expect((await call(base + '/export')).status).toBe(404)
  const examples = messageFixtures()
  const privateRows = await (await call(base + '?status=PRIVATE')).json() as { items: AdminMessage[] }
  const item = privateRows.items.find(item => item.body === examples.privateBody)!
  expect(item.sender).toBe('Pessoa fictícia')
  const moderate = (id: string, action: string, version: number, origin?: string) => call(`${base}/${id}/moderation`,
    { method: 'POST', body: { action, version }, origin })
  expect((await moderate(item.id, 'APPROVE', 1)).status).toBe(409)
  const local = createFixtureRuntime(process.env.ADMIN_TEST_STATE!)
  try {
    const db = await local.getD1Database('DB')
    const origin = 'http://127.0.0.1:4321'
    const group = fixture('messages')
    const auth = await sessionHeaders(group.token, origin, request => invitationApi(request, new URL(request.url), db))
    const post = (path: string, body: object, headers?: Record<string, string>) => {
      const url = new URL(path, origin)
      return { url, request: new Request(url, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }) }
    }
    const readWall = async () => {
      const url = new URL(MURAL_API, origin)
      const response = await mural(new Request(url), url, { DB: db }, group.eventId)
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
    expect((await moderate(message.id, 'APPROVE', 1, 'https://other.example.invalid')).status).toBe(403)
    const race = await Promise.all([moderate(message.id, 'APPROVE', 1), moderate(message.id, 'APPROVE', 1)])
    expect(race.map(response => response.status).sort()).toEqual([204, 409])
    expect(await readWall()).toEqual([{ body: message.body, author: 'P.' }])
    const deniedLive = new URL(MURAL_API, 'https://test.example.invalid')
    expect(await (await mural(new Request(deniedLive), deniedLive, { DB: db }, group.eventId)).json()).toEqual({ items: [], hasMore: false })
    const revoke = async (receipt: string) => {
      const { request, url } = post(REVOKE_API, { receipt, challenge: null })
      return revokeMessage(request, url, { DB: db })
    }
    const wrong = await revoke(randomBytes(32).toString('hex'))
    expect(await wrong.json()).toEqual({ status: 'PROCESSED' })
    expect(await readWall()).toHaveLength(1)
    expect(await (await revoke(message.receipt)).json()).toEqual({ status: 'PROCESSED' })
    expect(await readWall()).toEqual([])
    expect((await revoke(message.receipt)).status).toBe(200)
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
