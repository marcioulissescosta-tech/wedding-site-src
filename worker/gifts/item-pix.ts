import { PIX_CONFIRMATION, type AdminGift, type ItemPixSummary, type PixAdmin } from '../../shared/gifts'
import { isOpaqueId } from '../../shared/rsvp'
import type { AccessIdentity } from '../admin/access'
import { integer } from '../admin/inputs'
import { problem, sensitiveHeaders } from '../public/responses'
import { exactFields } from '../public/rsvp/validation'
import { allowedBankUrl, pixFingerprint, simulationCode, verifyPix, type PixBindings, type PixMaterial } from './pix'
import { activeEvent, loopback, type GiftDatabase, type GiftStatement, type Value } from './storage'

type Action = 'ITEM_PIX_PROPOSE' | 'ITEM_PIX_APPROVE' | 'ITEM_PIX_REVOKE'
type AuditResult = 'SUCCESS' | 'REJECTED' | 'FAILED'
type PixRow = ItemPixSummary & PixMaterial & { expiresAt: number; fingerprint: string; own: number }
const summary = 'id, version, cents, kind, receiver, state'
const latestVersion = 'coalesce((SELECT max(version) FROM gift_item_pix WHERE gift_id = ?2), 0)'
const writableGift = `SELECT 1 FROM gifts g JOIN events e ON e.id = g.event_id
  WHERE g.id = ?2 AND g.event_id = ?3 AND g.deleted_at IS NULL AND g.suggested_cents = ?4 AND ${activeEvent}`

export class ItemPixRepository {
  constructor(private readonly db: GiftDatabase, private readonly identity: AccessIdentity, private readonly now: number) {}

  private bind(sql: string, ...args: Value[]) { return this.db.prepare(sql).bind(...args) }

  private audit(gift: AdminGift, action: Action, result?: AuditResult) {
    return this.bind(`INSERT INTO gift_item_pix_audit(event_id, actor_ref, action, target_id, occurred_at, result)
      VALUES (?, ?, ?, ?, ?, ${result ? '?' : "CASE WHEN changes() > 0 THEN 'SUCCESS' ELSE 'REJECTED' END"})
      RETURNING result`, gift.eventId, this.identity.actor, action, gift.id, this.now, ...(result ? [result] : []))
  }

  private async write(gift: AdminGift, action: Action, statement: GiftStatement) {
    try {
      const results = await this.db.batch<{ result: AuditResult }>([statement, this.audit(gift, action)])
      return results[1].results[0]?.result === 'SUCCESS'
        ? new Response(null, { status: 204, headers: sensitiveHeaders }) : problem(409, 'mutation_conflict')
    } catch (error) {
      await this.audit(gift, action, 'FAILED').first().catch(() => undefined)
      throw error
    }
  }

  async state(gift: AdminGift, simulation: boolean): Promise<PixAdmin> {
    // At most the published version and the latest version, in one snapshot.
    const { results } = await this.bind(`SELECT ${summary}, CASE WHEN state = 'PROPOSED' AND expires_at <= ?2
      THEN 'SUPERSEDED' ELSE state END AS effectiveState, expires_at AS expiresAt,
      proposer = ?3 OR proposer_actor = ?4 AS own FROM gift_item_pix WHERE gift_id = ?1
      AND (state = 'PUBLISHED' OR version = (SELECT max(version) FROM gift_item_pix WHERE gift_id = ?1))
      ORDER BY version DESC`, gift.id, this.now, this.identity.account, this.identity.actor)
      .all<ItemPixSummary & { effectiveState: ItemPixSummary['state']; expiresAt: number; own: number }>()
    const rows = results.map(({ effectiveState, expiresAt, own, ...row }) => ({
      summary: { ...row, state: effectiveState }, expiresAt, own: Boolean(own),
    }))
    const pending = rows.find(row => row.summary.state === 'PROPOSED')
    return { simulation, version: rows[0]?.summary.version ?? 0, last: rows[0]?.summary ?? null,
      current: rows.find(row => row.summary.state === 'PUBLISHED')?.summary ?? null,
      proposal: pending ? { ...pending.summary, expiresAt: pending.expiresAt, own: pending.own } : null }
  }

  async previewPayload(gift: AdminGift, version: number, url: URL, env: PixBindings) {
    const row = await this.bind(`SELECT p.kind, p.receiver, p.payload, p.bank_url AS bankUrl, p.fingerprint, p.cents
      FROM gift_item_pix p JOIN gifts g ON g.id = p.gift_id AND g.event_id = p.event_id
      WHERE p.gift_id = ? AND p.version = ? AND p.state = 'PUBLISHED'
        AND p.cents = g.suggested_cents AND g.deleted_at IS NULL`, gift.id, version)
      .first<PixMaterial & { fingerprint: string; cents: number }>()
    if (row && row.fingerprint === await pixFingerprint(row, gift.eventId, gift.id, row.cents)
      && await verifyPix(row, gift.id, row.cents, url, env)) return row.payload
  }

  private proposal(gift: AdminGift, id: string) {
    return this.bind(`SELECT ${summary}, payload, bank_url AS bankUrl, fingerprint, expires_at AS expiresAt,
      proposer = ?3 OR proposer_actor = ?4 AS own FROM gift_item_pix WHERE gift_id = ?1 AND id = ?2 AND state = 'PROPOSED'`,
    gift.id, id, this.identity.account, this.identity.actor).first<PixRow>()
  }

  private propose(gift: AdminGift, version: number, material: PixMaterial, fingerprint: string) {
    return this.write(gift, 'ITEM_PIX_PROPOSE', this.bind(`INSERT INTO gift_item_pix
      (id, event_id, gift_id, version, cents, kind, test_only, receiver, payload, bank_url, fingerprint,
       proposer, proposer_actor, created_at, expires_at, updated_at)
      SELECT ?5, ?3, ?2, ?6 + 1, ?4, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?1, ?15, ?1
      WHERE EXISTS (${writableGift}) AND ${latestVersion} = ?6
        AND NOT EXISTS (SELECT 1 FROM gift_item_pix WHERE payload = ?10 AND gift_id <> ?2)`, this.now, gift.id, gift.eventId,
    gift.suggestedCents, crypto.randomUUID(), version, material.kind, Number(material.kind === 'SIMULATION'),
    material.receiver, material.payload, material.bankUrl, fingerprint, this.identity.account, this.identity.actor, this.now + 900_000))
  }

  private approve(gift: AdminGift, row: PixRow) {
    return this.write(gift, 'ITEM_PIX_APPROVE', this.bind(`UPDATE gift_item_pix SET state = 'PUBLISHED',
      approver = ?7, approver_actor = ?8, approved_at = ?1, updated_at = ?1
      WHERE gift_id = ?2 AND event_id = ?3 AND cents = ?4 AND id = ?5 AND state = 'PROPOSED' AND fingerprint = ?6
        AND proposer <> ?7 AND proposer_actor <> ?8 AND expires_at > ?1
        AND version = ${latestVersion} AND EXISTS (${writableGift} AND g.published = 1)`,
    this.now, gift.id, gift.eventId, gift.suggestedCents, row.id, row.fingerprint, this.identity.account, this.identity.actor))
  }

  private revoke(gift: AdminGift, version: number) {
    return this.write(gift, 'ITEM_PIX_REVOKE', this.bind(`UPDATE gift_item_pix SET state = 'REVOKED', updated_at = ?1
      WHERE gift_id = ?2 AND event_id = ?3 AND state IN ('PUBLISHED', 'PROPOSED')
        AND ${latestVersion} = ?5 AND EXISTS (${writableGift})`, this.now, gift.id, gift.eventId, gift.suggestedCents, version))
  }

  async mutate(gift: AdminGift, step: 'proposal' | 'approval' | 'revoke', fields: Record<string, unknown>, url: URL, env: PixBindings) {
    const action = { proposal: 'ITEM_PIX_PROPOSE', approval: 'ITEM_PIX_APPROVE', revoke: 'ITEM_PIX_REVOKE' }[step] as Action
    const reject = async (status: number, code: string) => {
      await this.audit(gift, action, 'REJECTED').first()
      return problem(status, code)
    }
    const invalid = () => reject(400, 'invalid_input')
    if (this.now - this.identity.issuedAt > 600_000) return reject(403, 'pix_session_stale')
    if (fields.confirmation !== PIX_CONFIRMATION || !integer(fields.version)) return invalid()
    if (step === 'revoke') return exactFields(fields, ['version', 'confirmation']) ? this.revoke(gift, fields.version) : invalid()
    if (typeof fields.payload !== 'string' || fields.payload.length > 512) return invalid()
    if (step === 'proposal') {
      const { kind, receiver, payload, bankUrl, qrPayload } = fields
      if (!exactFields(fields, ['version', 'confirmation', 'kind', 'receiver', 'payload', 'bankUrl', 'qrPayload'])
        || (kind !== 'SIMULATION' && kind !== 'EMV' && kind !== 'BANK_LINK_WITH_VERIFIABLE_QR')
        || typeof receiver !== 'string' || (qrPayload !== null && qrPayload !== payload)
        || (kind === 'BANK_LINK_WITH_VERIFIABLE_QR' ? typeof bankUrl !== 'string' || !allowedBankUrl(bankUrl, env.GIFTS_PIX_BANK_HOSTS) : bankUrl !== null)) return invalid()
      if (kind === 'BANK_LINK_WITH_VERIFIABLE_QR') return reject(422, 'pix_bank_verification_pending')
      if (!payload || loopback(url) !== (kind === 'SIMULATION')) return reject(422, 'pix_material_unverified')
      const material = { kind, receiver, bankUrl: null, payload: kind === 'SIMULATION' ? simulationCode(gift.id, gift.suggestedCents, payload) : payload } satisfies PixMaterial
      if (!await verifyPix(material, gift.id, gift.suggestedCents, url, env)) return reject(422, 'pix_material_unverified')
      return this.propose(gift, fields.version, material, await pixFingerprint(material, gift.eventId, gift.id, gift.suggestedCents))
    }
    if (!fields.payload || !exactFields(fields, ['version', 'confirmation', 'proposalId', 'payload'])
      || typeof fields.proposalId !== 'string' || !isOpaqueId(fields.proposalId)) return invalid()
    const row = await this.proposal(gift, fields.proposalId)
    if (!row || row.own || row.version !== fields.version || row.expiresAt <= this.now || row.cents !== gift.suggestedCents)
      return reject(409, 'mutation_conflict')
    const payload = row.kind === 'SIMULATION' ? simulationCode(gift.id, row.cents, fields.payload) : fields.payload
    if (payload !== row.payload || row.fingerprint !== await pixFingerprint(row, gift.eventId, gift.id, row.cents)
      || !await verifyPix(row, gift.id, row.cents, url, env)) return reject(409, 'mutation_conflict')
    return this.approve(gift, row)
  }
}
