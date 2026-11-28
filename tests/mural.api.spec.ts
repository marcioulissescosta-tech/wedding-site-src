import { expect, test } from '@playwright/test'
import { MURAL_API, type MuralPage } from '../shared/messages'
import { RSVP_CONTEXT_HEADER } from '../shared/rsvp'
import { seedGift, seedGiftMessage } from '../scripts/gifts-fixtures'
import { HOUR, seedGroup } from '../scripts/rsvp-fixtures'
import { createPublicWorker } from '../worker/public/index'
import { invitationApi } from '../worker/public/rsvp/api'
import { databaseRuntime, sessionHeaders } from './rsvp-fixtures'

const origin = 'http://127.0.0.1:4173'

test('isolates the wall and makes likes idempotent per invitation with atomic eligibility checks', async () => {
  const runtime = databaseRuntime()
  try {
    const db = await runtime.getD1Database('DB')
    const group = await seedGroup(db, 'Mural com RSVP encerrado', { deadline: Date.now() - HOUR })
    const other = await seedGroup(db, 'Outro convite do Mural', { eventId: group.eventId })
    const outside = await seedGroup(db, 'Outro evento do Mural')
    const gift = await seedGift(db, group.eventId, 'Presente sintético do Mural')
    const id = await seedGiftMessage(db, gift.id, 'Recado publicado com <em>texto literal</em>.', true)
    const pending = await seedGiftMessage(db, gift.id, 'Aguardando revisão.', true)
    const privateId = await seedGiftMessage(db, gift.id, 'Recado privado.', false)
    const rejected = await seedGiftMessage(db, gift.id, 'Recado rejeitado.', true)
    const unpublished = await seedGiftMessage(db, gift.id, 'Recado despublicado.', true)
    const whitespace = await seedGiftMessage(db, gift.id, '\t\u00a0', true)
    const now = Date.now()
    await db.batch([
      db.prepare("UPDATE gift_messages SET moderation_status='APPROVED', moderated_at=?, published_at=?, moderated_by=? WHERE id IN (?, ?)")
        .bind(now, now, 'a'.repeat(64), id, whitespace),
      db.prepare("UPDATE gift_messages SET moderation_status='REJECTED' WHERE id=?").bind(rejected),
      db.prepare("UPDATE gift_messages SET moderation_status='UNPUBLISHED' WHERE id=?").bind(unpublished),
    ])
    const a = await sessionHeaders(group.token)
    const sameGroup = await sessionHeaders(group.token)
    const b = await sessionHeaders(other.token)
    const wrong = await sessionHeaders(outside.token)
    const wall = async (headers: HeadersInit) => {
      const response = await fetch(origin + MURAL_API, { headers })
      expect(response.status).toBe(200)
      return response.json() as Promise<MuralPage>
    }
    const path = (message: string) => MURAL_API + '/' + message + '/like'
    const change = (headers: Record<string, string>, method = 'POST', message: string = id, referer = origin, body?: string) =>
      fetch(origin + path(message), { method, headers: { Origin: referer, ...headers }, ...(body ? { body } : {}) })
    expect((await fetch(origin + MURAL_API)).status).toBe(404)
    expect((await wall(wrong)).items).toEqual([])
    expect(await wall(a)).toEqual({ layout: 'CARDS', nextCursor: null,
      items: [{ id, body: 'Recado publicado com <em>texto literal</em>.', author: 'P.', likes: 0, likedByInvitation: false }] })
    for (const candidate of [pending, privateId, rejected, unpublished, whitespace, 'invalid', crypto.randomUUID()])
      expect((await change(a, 'POST', candidate)).status).toBe(404)
    expect((await change({}, 'POST')).status).toBe(404)
    expect((await change({ [RSVP_CONTEXT_HEADER]: a[RSVP_CONTEXT_HEADER] })).status).toBe(404)
    expect((await change(wrong)).status).toBe(404)
    expect((await change(a, 'POST', id, 'https://external.invalid')).status).toBe(403)
    expect((await change(a, 'POST', id, origin, JSON.stringify({ invitationId: other.invitationId }))).status).toBe(400)
    expect((await fetch(origin + path(id) + '?invitationId=other', { method: 'POST', headers: { ...a, Origin: origin } })).status).toBe(400)

    const likes = await Promise.all([change(a), change(sameGroup), change(a)])
    for (const response of likes) {
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      expect(response.headers.get('vary')).toContain(RSVP_CONTEXT_HEADER)
      expect(await response.json()).toEqual({ likes: 1, likedByInvitation: true })
    }
    expect(await (await change(b)).json()).toEqual({ likes: 2, likedByInvitation: true })
    for (const response of await Promise.all([change(sameGroup, 'DELETE'), change(a, 'DELETE')]))
      expect(await response.json()).toEqual({ likes: 1, likedByInvitation: false })
    expect((await wall(a)).items[0]).toMatchObject({ likes: 1, likedByInvitation: false })

    await db.prepare("CREATE TRIGGER test_mural_failure AFTER INSERT ON mural_reactions BEGIN SELECT RAISE(ABORT, 'test'); END").run()
    try {
      expect((await change(a)).status).toBe(503)
      expect((await wall(a)).items[0]).toMatchObject({ likes: 1, likedByInvitation: false })
    } finally { await db.prepare('DROP TRIGGER test_mural_failure').run() }

    const production = 'https://website.example.invalid'
    const secure = await sessionHeaders(group.token, production, req => invitationApi(req, new URL(req.url), db))
    const worker = createPublicWorker()
    const env = { DB: db, ASSETS: { fetch }, GIFT_PUBLIC_ORIGIN: production }
    expect(await (await worker.fetch(new Request(production + MURAL_API, { headers: secure }), env)).json())
      .toEqual({ layout: 'CARDS', items: [], nextCursor: null })
    expect((await worker.fetch(new Request(production + path(id), { method: 'POST', headers: { ...secure, Origin: production } }), env)).status).toBe(404)

    await db.prepare('UPDATE mural_reaction_limits SET window_start=?, hits=60 WHERE invitation_id=?')
      .bind(Math.floor(Date.now() / 60_000) + 1, group.invitationId).run()
    expect((await change(a)).status).toBe(429)
    await db.prepare("UPDATE gift_messages SET moderation_status='UNPUBLISHED', consent_revoked_at=?, published_at=NULL WHERE id=?")
      .bind(Date.now(), id).run()
    expect((await wall(a)).items).toEqual([])
    expect((await change(b, 'DELETE')).status).toBe(404)
    for (const sql of [
      "UPDATE invitations SET expires_at=1 WHERE id=?",
      "UPDATE invitations SET expires_at=9999999999999, token_hash=lower(hex(randomblob(32))) WHERE id=?",
      "UPDATE invitations SET state='REVOKED' WHERE id=?",
    ]) {
      await db.prepare(sql).bind(group.invitationId).run()
      expect((await fetch(origin + MURAL_API, { headers: a })).status).toBe(404)
      expect((await change(a)).status).toBe(404)
    }
  } finally { await runtime.dispose() }
})

test('continues a page across publications and withdrawals, even when the tied anchor disappears', async () => {
  const runtime = databaseRuntime()
  try {
    const db = await runtime.getD1Database('DB')
    const group = await seedGroup(db, 'Paginação Mural')
    const gift = await seedGift(db, group.eventId, 'Presente sintético da paginação')
    const tied = Date.now() - HOUR
    const approve = (id: string, time: number) => db.prepare(`UPDATE gift_messages SET moderation_status='APPROVED',
      published_at=?1, moderated_at=?1, moderated_by=?2 WHERE id=?3`).bind(time, 'a'.repeat(64), id)
    const ids: string[] = []
    for (let n = 0; n < 28; n++) ids.push(await seedGiftMessage(db, gift.id, 'Recado sintético ' + n, true, tied))
    ids.sort()
    const older = await seedGiftMessage(db, gift.id, 'Recado de um dia anterior.', true, tied - 86_400_000)
    const later = await seedGiftMessage(db, gift.id, 'Recado que será publicado depois.', true, tied)
    await db.batch([...ids.slice(0, -1).map(id => approve(id, tied)), approve(older, tied - 86_400_000)])
    const headers = await sessionHeaders(group.token)
    const request = (query = '', credentials: HeadersInit = headers) => fetch(origin + MURAL_API + query, { headers: credentials })
    const load = async (query?: string) => {
      const response = await request(query)
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      return response.json() as Promise<MuralPage>
    }
    const first = await load()
    expect(first.items.map(item => item.id)).toEqual(ids.slice(0, 24))
    expect(first.nextCursor).toMatch(/^[A-Za-z0-9_-]+$/)
    const cursor = first.nextCursor!
    expect(cursor).not.toContain(ids[23])
    const query = '?cursor=' + cursor
    const unpublish = (id: string) => db.prepare("UPDATE gift_messages SET moderation_status='UNPUBLISHED', published_at=NULL WHERE id=?").bind(id)
    await db.batch([unpublish(ids[0]), unpublish(ids[23]), unpublish(ids[24]), approve(later, Date.now()), approve(ids[27], tied)])
    const last = await load(query)
    expect(last.items.map(item => item.id)).toEqual([ids[25], ids[26], ids[27], older])
    expect(last.nextCursor).toBeNull()
    const current = await load()
    expect(current.items[0].id).toBe(later)
    expect(current.items.map(item => item.id)).not.toContain(ids[0])

    const tampered = (cursor[0] === 'A' ? 'B' : 'A') + cursor.slice(1)
    for (const invalid of ['?cursor=', '?cursor=a', '?cursor=' + tampered, query + '&cursor=' + cursor, '?offset=24'])
      expect((await request(invalid)).status).toBe(400)
    expect((await request(query, {})).status).toBe(404)
    expect((await request(query, await sessionHeaders(group.token))).status).toBe(400)
    const outside = await seedGroup(db, 'Paginação de outro evento')
    expect((await request(query, await sessionHeaders(outside.token))).status).toBe(400)
    await db.prepare("UPDATE invitations SET state='REVOKED' WHERE id=?").bind(group.invitationId).run()
    expect((await request(query)).status).toBe(404)
  } finally { await runtime.dispose() }
})
