import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createFixtureRuntime, fixtureGiftBucket } from '../rsvp-fixtures.ts'
import { simulationFixtures } from '../gifts-fixtures.ts'
import { syntheticEventExtras } from '../site-content-fixtures.ts'
import { CLOSED_EVENT, MAIN_EVENT, OTHER_EVENT, PROBE_KEY, READ_ONLY_EVENT, adminDemoEvents, adminDemoGroups, demoGroups, rsvpDemoGroups } from './constants.ts'
import { abstractImage, imageHeight, imageWidth } from './image.ts'
import { createShortCode, inviteHmac, normalizeShortCode } from '../../worker/public/rsvp/security.ts'
import type { RsvpStatus } from '../../shared/rsvp.ts'

const day = 86_400_000
const zone = 'America/Sao_Paulo'
const syntheticActor = '0'.repeat(64)
const mediaBindings = [['gift_media', 'GIFT_MEDIA'], ['gallery_media', 'GALLERY_MEDIA']] as const
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
function uuid(name: string) {
  const value = hash('local-wedding-demo:' + name)
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-4${value.slice(13, 16)}-8${value.slice(17, 20)}-${value.slice(20, 32)}`
}

const albums = [
  { id: 'public', event: MAIN_EVENT, title: 'Álbum fictício público', visibility: 2, published: 1, photos: [2, 1, 0, 2] },
  { id: 'invited', event: MAIN_EVENT, title: 'Álbum fictício para convidados', visibility: 1, published: 1, photos: [2, 1] },
  { id: 'private', event: MAIN_EVENT, title: 'Álbum fictício privado', visibility: 0, published: 1, photos: [2] },
  { id: 'draft', event: MAIN_EVENT, title: 'Álbum fictício despublicado', visibility: 2, published: 0, photos: [2] },
  { id: 'closed-rsvp', event: READ_ONLY_EVENT, title: 'Álbum fictício após o RSVP', visibility: 1, published: 1, photos: [2] },
]
const gifts = [
  { id: 'breakfast', event: MAIN_EVENT, title: 'Café da manhã fictício', published: 1 },
  { id: 'garden', event: MAIN_EVENT, title: 'Passeio no jardim fictício', published: 1 },
  { id: 'draft', event: MAIN_EVENT, title: 'Presente fictício em rascunho', published: 0 },
  { id: 'no-pix', event: READ_ONLY_EVENT, title: 'Livro fictício sem Pix configurado', published: 1 },
]

function seedKey(state: string) {
  const path = join(state, 'demo.key')
  try {
    const key = readFileSync(path, 'utf8').trim()
    if (!/^[\da-f]{64}$/.test(key)) throw new Error('A chave do cenário local está inválida. Use a recuperação documentada.')
    return key
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    const key = randomBytes(32).toString('hex')
    writeFileSync(path, key, { flag: 'wx', mode: 0o600 })
    return key
  }
}

export function demoPepper(state: string) {
  const path = join(state, 'demo-code-pepper.key')
  try {
    const pepper = readFileSync(path, 'utf8').trim()
    if (!/^[a-f0-9]{64}$/.test(pepper)) throw new Error('O segredo local dos códigos está inválido.')
    return pepper
  } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
  if (existsSync(join(state, 'demo-codes.enc'))) throw new Error('O segredo dos códigos da demonstração está ausente. Restaure a cópia local do estado.')
  const pepper = randomBytes(32).toString('hex')
  writeFileSync(path, pepper, { flag: 'wx', mode: 0o600 })
  return pepper
}

function demoCodes(state: string): Record<string, string> {
  const path = join(state, 'demo-codes.enc')
  const key = createHmac('sha256', seedKey(state)).update('invite-code-fixtures').digest()
  let codes: Record<string, string> = {}
  try {
    const data = readFileSync(path)
    const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12))
    cipher.setAuthTag(data.subarray(12, 28))
    codes = JSON.parse(Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('utf8'))
  } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
  const missing = [...demoGroups.map(group => group.code), 'rsvp-rotacionado-atual'].filter(label => !codes[label])
  if (!missing.length) return codes
  const assigned = new Set(Object.values(codes))
  for (const label of missing) {
    let code = createShortCode()
    while (assigned.has(code)) code = createShortCode()
    assigned.add(code)
    codes[label] = code
  }
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const data = Buffer.concat([cipher.update(JSON.stringify(codes)), cipher.final()])
  const temporary = `${path}.${crypto.randomUUID()}.tmp`
  writeFileSync(temporary, Buffer.concat([iv, cipher.getAuthTag(), data]), { flag: 'wx', mode: 0o600 })
  renameSync(temporary, path)
  return codes
}

export function shortcuts(state: string, origin: string) {
  const key = seedKey(state)
  const codes = demoCodes(state)
  return demoGroups.map(group => {
    const token = createHmac('sha256', key).update(group.code).digest('base64url')
    return { ...group, shortCode: codes[group.code], digest: hash(token), url: `${origin}/convite#${token}` }
  })
}

export const samplePix = 'DEMO-NOVA-COBRANCA'
export const demoGift = (name: string) => uuid('gift-' + name)

const rsvpExamples: Record<string, { seats?: number; slots?: number; nominal?: RsvpStatus[]; companions?: [string, RsvpStatus][] }> = {
  'rsvp-duas': { slots: 2, nominal: ['PENDING', 'CONFIRMED', 'DECLINED'] },
  'rsvp-zero': { slots: 0, nominal: ['PENDING', 'DECLINED'] },
  'rsvp-limite': { seats: 1, slots: 2, nominal: ['CONFIRMED'] },
  'rsvp-legados': { slots: 2, companions: [['Nome Fictício Pendente', 'PENDING'], ['Nome Fictício Recusado', 'DECLINED']] },
  'rsvp-compactacao': { slots: 2, companions: [['Zélia Fictícia', 'CONFIRMED'], ['Ana Fictícia', 'CONFIRMED']] },
  'somente-leitura': { slots: 2, companions: [['Acompanhante Fictício Confirmado', 'CONFIRMED']] },
}

type Database = Awaited<ReturnType<ReturnType<typeof createFixtureRuntime>['getD1Database']>>

async function demoPixFixtures(db: Database, now: number) {
  const statements = [
    ...await simulationFixtures(db, MAIN_EVENT, demoGift('breakfast'), 9000, 'DEMO-CAFE', now, true),
    ...await simulationFixtures(db, MAIN_EVENT, demoGift('garden'), 11500, 'DEMO-JARDIM', now, true),
  ]
  for (const [name, title, order] of [
    ['legacy-only', 'Presente fictício sem Pix individual', 10],
    ['suspended', 'Presente fictício com Pix suspenso', 11],
    ['pending', 'Presente fictício com proposta Pix', 12],
    ['deleted', 'Presente fictício excluído', 13],
  ] as const) {
    const gift = demoGift(name)
    statements.push(db.prepare(`INSERT INTO gifts(id,event_id,title,description,suggested_cents,sort_order,published,created_at,updated_at,deleted_at)
      VALUES (?,?,?,'Cenário local para revisão do Pix individual.',?,?,?, ?,?,?)
      ON CONFLICT(id) DO NOTHING`).bind(gift, MAIN_EVENT, title, 6700, order, Number(name !== 'deleted'), now, now, name === 'deleted' ? now : null))
    if (name === 'suspended' || name === 'pending') {
      statements.push(...await simulationFixtures(db, MAIN_EVENT, gift, 6700, 'DEMO-' + name.toUpperCase(), now, name === 'suspended'))
      if (name === 'suspended') statements.push(db.prepare(`UPDATE gifts SET suggested_cents = 7000, version = version + 1, updated_at = ?2
        WHERE id = ?1 AND version = 1 AND created_at = ?2 AND suggested_cents = 6700`).bind(gift, now))
    }
  }
  return statements
}

async function invitationFixtures(db: Database, state: string, now: number, existing = false) {
  const pepper = demoPepper(state)
  const entries = shortcuts(state, '')
  const codes = demoCodes(state)
  const additions = new Set<string>([...rsvpDemoGroups, ...adminDemoGroups].map(group => group.code))
  const statements: ReturnType<Database['prepare']>[] = []
  for (const entry of entries) {
    const id = uuid(entry.code)
    const rotated = entry.code === 'rsvp-rotacionado'
    const digest = rotated ? hash(createHmac('sha256', seedKey(state)).update('rsvp-rotacionado-atual').digest('base64url')) : entry.digest
    const codeHash = await inviteHmac(pepper, 'invite-code', normalizeShortCode(rotated ? codes['rsvp-rotacionado-atual'] : entry.shortCode)!)
    if (existing && (!additions.has(entry.code) || await db.prepare('SELECT 1 FROM invitations WHERE id = ?').bind(id).first())) {
      statements.push(db.prepare(`UPDATE invitations SET short_code_hash = ? WHERE id = ? AND event_id = ? AND token_hash = ? AND short_code_hash IS NULL`)
        .bind(codeHash, id, entry.event, digest))
      continue
    }
    const example = rsvpExamples[entry.code] ?? {}
    statements.push(db.prepare(`INSERT INTO invitations(id,event_id,group_name,token_hash,state,expires_at,max_attendees,max_additional_guests,short_code_hash)
      VALUES (?,?,?,?,?,?,?,?,?)`).bind(id, entry.event, entry.name, digest, entry.state,
      entry.code === 'expirado' ? now - 1000 : now + 30 * day, example.seats ?? 3, example.slots ?? 1, codeHash))
    const guests = [
      ...(example.nominal ?? ['CONFIRMED', 'PENDING']).map((status, index) => ({ name: `Pessoa fictícia ${index + 1}`, type: 'REGISTERED', status })),
      ...(example.companions ?? []).map(([name, status]) => ({ name, type: 'ADDITIONAL', status })),
    ]
    for (const [index, guest] of guests.entries()) {
      statements.push(db.prepare(`INSERT INTO guests(id,invitation_id,display_name,guest_type,rsvp_status,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?)`).bind(uuid(entry.code + guest.name), id, guest.name, guest.type, guest.status, now + index, now + index))
    }
  }
  return statements
}

function adminEventFixtures(db: Database, now: number) {
  return adminDemoEvents.map(event => db.prepare(`INSERT INTO events(id,time_zone,rsvp_deadline_at,event_at)
    VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING`).bind(event.id, event.timeZone, now + 7 * day, now + 14 * day))
}

function auditFixture(db: Database, now: number) {
  const group = adminDemoGroups[1]
  const actor = hash('fixture-demo-audit')
  const invitation = uuid(group.code)
  return db.prepare(`WITH RECURSIVE rows(n) AS (VALUES (1) UNION ALL SELECT n + 1 FROM rows WHERE n < 32),
    missing AS MATERIALIZED (SELECT NOT EXISTS (SELECT 1 FROM admin_audit WHERE invitation_id = ?1 AND actor_ref = ?2) AS value)
    INSERT INTO admin_audit(actor_ref,action,target_id,invitation_id,event_id,occurred_at,result)
    SELECT ?2,'INVITE_UPDATE',?1,?1,?3,?4 - n,'SUCCESS' FROM rows WHERE (SELECT value FROM missing)
    AND EXISTS (SELECT 1 FROM invitations WHERE id = ?1)`).bind(invitation, actor, group.event, now)
}

export async function seedDemo(state: string) {
  const runtime = createFixtureRuntime(state)
  try {
    const db = await runtime.getD1Database('DB')
    if (await db.prepare('SELECT id FROM events WHERE id = ?').bind(MAIN_EVENT).first()) {
      try { readFileSync(join(state, 'demo.key')) } catch { throw new Error('A chave dos atalhos está ausente. Consulte a recuperação no guia.') }
      const now = Date.now()
      await db.batch([...adminEventFixtures(db, now), ...await invitationFixtures(db, state, now, true),
        auditFixture(db, now), ...await demoPixFixtures(db, now)])
      return false
    }
    const now = Date.now()
    const at = now + 14 * day
    const eventRows = [[MAIN_EVENT, now + 7 * day, at, null], [READ_ONLY_EVENT, now - day, at, null],
      [OTHER_EVENT, now + 7 * day, at, null], [CLOSED_EVENT, now - 3 * day, now - 2 * day, now - day]] as const
    const statements = eventRows.map(([id, deadline, date, shutdown]) => db.prepare(
      'INSERT INTO events(id,time_zone,rsvp_deadline_at,event_at,shutdown_at) VALUES (?,?,?,?,?)').bind(id, zone, deadline, date, shutdown))
    statements.push(...adminEventFixtures(db, now), ...await invitationFixtures(db, state, now), auditFixture(db, now))

    const fingerprint = hash(JSON.stringify([at, zone]))
    const contents = {
      home: {
        headline: 'Demonstração local', welcome: 'Boas-vindas à demonstração do casamento',
        introduction: 'Este texto e os dados do evento são fictícios. Use o roteiro da homologação para testar cada etapa.',
      },
      story: { blocks: [{ title: 'História de demonstração', body: 'Este trecho fictício mostra como os blocos da história aparecem após a revisão.' }] },
      event: { notice: 'Evento totalmente fictício para testes.', venue: 'Salão cenográfico fictício',
        address: 'Referência fictícia sem endereço real', instructions: 'O mapa da demonstração permanece no computador.', map: true },
      lodging: { items: [
        { kind: 'LODGING', title: 'Hospedagem fictícia', body: 'Exemplo de orientação sobre estadia. Nenhuma reserva está disponível.', url: '' },
        { kind: 'TRANSPORT', title: 'Transporte fictício', body: 'Exemplo de instruções para a viagem. Nenhum serviço foi contratado.', url: '' },
      ] },
      faq: { items: [
        { question: 'Estas informações são reais?', answer: 'Todos os dados deste cenário são de demonstração.' },
        { question: 'Como vejo meu convite fictício?', answer: 'Abra um dos atalhos na página da demonstração.' },
      ] },
    }
    for (const [section, content] of Object.entries(contents)) {
      const live = JSON.stringify(content)
      const draft = section === 'home' ? JSON.stringify({ ...contents.home, introduction: 'Novo texto fictício, ainda em rascunho.' }) : live
      statements.push(db.prepare(`INSERT INTO site_content(event_id, section, draft_json, public_json, approved_by, approved_at,
        public_revision, event_fingerprint, created_at, updated_at, version) VALUES (?,?,?,?,?,?,1,?,?,?,2)`)
        .bind(MAIN_EVENT, section, draft, live, syntheticActor, now, section === 'event' ? fingerprint : null, now, now))
    }
    for (const [section, content] of Object.entries(syntheticEventExtras())) {
      statements.push(db.prepare(`INSERT INTO site_content(event_id, section, draft_json, created_at, updated_at, version)
        VALUES (?,?,?,?,?,1)`).bind(MAIN_EVENT, section, JSON.stringify(content), now, now))
    }
    statements.push(db.prepare(`INSERT INTO site_content_selection(id,event_id,version,updated_at) VALUES (1,?,1,?)
      ON CONFLICT(id) DO UPDATE SET event_id = excluded.event_id, updated_at = excluded.updated_at,
      version = site_content_selection.version + 1 WHERE site_content_selection.event_id IS NULL`).bind(MAIN_EVENT, now))
    statements.push(db.prepare(`INSERT INTO site_content(event_id,section,draft_json,public_json,approved_by,approved_at,public_revision,created_at,updated_at,version)
      VALUES (?,'home',?,?,?,?,1,?,?,2)`).bind(CLOSED_EVENT, JSON.stringify(contents.home), JSON.stringify(contents.home), syntheticActor, now, now, now))

    const gallery = await fixtureGiftBucket(runtime, 'GALLERY_MEDIA')
    const giftBucket = await fixtureGiftBucket(runtime)
    let color = 0
    for (const [index, album] of albums.entries()) {
      const id = uuid('album-' + album.id)
      statements.push(db.prepare(`INSERT INTO gallery_albums(id,event_id,title,description,visibility,published,sort_order,created_at,updated_at)
        VALUES (?,?,?,'Ilustrações geométricas de demonstração.',?,?,?,?,?)`)
        .bind(id, album.event, album.title, album.visibility, album.published, index, now, now))
      for (const [position, visibility] of album.photos.entries()) {
        const media = uuid(`album-${album.id}-media-${position}`)
        const photo = uuid(`album-${album.id}-photo-${position}`)
        const key = `gallery/${media}.png`
        const image = abstractImage(color++)
        await gallery.put(key, image, { httpMetadata: { contentType: 'image/png' } })
        statements.push(
          db.prepare(`INSERT INTO gallery_media(id,event_id,object_key,bytes,width,height,created_at) VALUES (?,?,?,?,?,?,?)`)
            .bind(media, album.event, key, image.byteLength, imageWidth, imageHeight, now),
          db.prepare(`INSERT INTO gallery_items(id,event_id,album_id,title,label,caption,alt,sort_order,visibility,created_at,updated_at)
            VALUES (?,?,?,?,'Ilustração fictícia','Formas geométricas geradas localmente.','Círculo colorido sobre fundo abstrato',?,?,?,?)`)
            .bind(photo, album.event, id, `Ilustração ${position + 1} · ${['privada','convidados','pública'][visibility]}`, position, visibility, now, now),
          db.prepare('UPDATE gallery_items SET media_id = ?, published = ? WHERE id = ?').bind(media, Number(position !== 3), photo),
        )
      }
    }
    for (const [position, gift] of gifts.entries()) {
      const id = uuid('gift-' + gift.id)
      const media = uuid('gift-media-' + gift.id)
      const key = `gifts/${media}.png`
      const image = abstractImage(color++)
      await giftBucket.put(key, image, { httpMetadata: { contentType: 'image/png' } })
      statements.push(
        db.prepare(`INSERT INTO gift_media(id,event_id,object_key,alt,bytes,width,height,state,created_at)
          VALUES (?,?,?,'Ilustração geométrica fictícia',?,?,?,'STAGED',?)`)
          .bind(media, gift.event, key, image.byteLength, imageWidth, imageHeight, now),
        db.prepare(`INSERT INTO gifts(id,event_id,title,description,suggested_cents,sort_order,created_at,updated_at)
          VALUES (?,?,?,'Presente simbólico para experimentar o fluxo local.',?,?,?,?)`)
          .bind(id, gift.event, gift.title, 9000 + 2500 * position, position, now, now),
        db.prepare('UPDATE gifts SET media_id = ?, published = ? WHERE id = ?').bind(media, gift.published, id),
      )
    }
    statements.push(db.prepare(`INSERT INTO gift_pix(event_id,key_uuid,receiver,city,published,test_only,version,updated_at)
      VALUES (?,?,'RECEBEDOR FICTICIO','CIDADE TESTE',1,1,1,?)`).bind(MAIN_EVENT, '!'.repeat(36), now))
    statements.push(...await demoPixFixtures(db, now))
    for (const [state, message] of [
      ['PRIVATE', 'Votos privados fictícios para leitura no painel.'],
      ['PENDING_REVIEW', 'Votos fictícios que aguardam moderação.'],
      ['APPROVED', 'Votos fictícios publicados no mural da demonstração.'],
    ] as const) {
      const declaration = uuid('declaration-' + state)
      statements.push(
        db.prepare(`INSERT INTO gift_contributions(id,gift_id,sender_name,declared_at) VALUES (?,?,?,?)`)
          .bind(declaration, uuid('gift-breakfast'), 'Pessoa fictícia do mural', now),
        db.prepare(`INSERT INTO gift_messages(id,gift_contribution_id,body,creation_mode,publication_consent_at,
          moderation_status,moderated_by,moderated_at,published_at,created_at,updated_at) VALUES (?,?,?,'MANUAL',?,?,?,?,?,?,?)`)
          .bind(uuid('message-' + state), declaration, message, state === 'PRIVATE' ? null : now, state,
            state === 'APPROVED' ? syntheticActor : null, state === 'APPROVED' ? now : null, state === 'APPROVED' ? now : null, now, now),
      )
    }
    await Promise.all([gallery, giftBucket].map(bucket => bucket.put(PROBE_KEY, new TextEncoder().encode('demo').buffer)))
    await db.batch(statements)
    return true
  } finally { await runtime.dispose() }
}

export async function resetDemo(state: string) {
  const runtime = createFixtureRuntime(state)
  try {
    const db = await runtime.getD1Database('DB')
    for (const [table, binding] of mediaBindings) {
      const bucket = await fixtureGiftBucket(runtime, binding)
      const { results } = await db.prepare(`SELECT object_key AS key FROM ${table} WHERE event_id GLOB 'fixture-demo-*'`).all<{ key: string }>()
      for (const row of results) await bucket.delete(row.key)
      await bucket.delete(PROBE_KEY)
    }
    const gallery = await fixtureGiftBucket(runtime, 'GALLERY_MEDIA')
    const { results: editorialMedia } = await db.prepare(`
      SELECT id, 'home' AS section FROM site_home_media WHERE event_id GLOB 'fixture-demo-*'
      UNION ALL
      SELECT id, 'story' AS section FROM site_story_media WHERE event_id GLOB 'fixture-demo-*'
    `).all<{ id: string; section: string }>()
    for (const { id, section } of editorialMedia) await gallery.delete(`${section}/${id}.png`)
    await db.prepare("DELETE FROM events WHERE id GLOB 'fixture-demo-*'").run()
    for (const file of ['demo-codes.enc', 'demo.key']) {
      try { unlinkSync(join(state, file)) } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    }
  } finally { await runtime.dispose() }
  await seedDemo(state)
}
