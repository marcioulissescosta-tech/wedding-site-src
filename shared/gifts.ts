import { INVITATION_API } from './rsvp.ts'

export const GIFTS_API = '/api/gifts'
export const INVITED_GIFTS_API = `${INVITATION_API}/gifts`
export const ADMIN_GIFTS_API = '/api/admin/gifts'
export const PIX_CONFIRMATION = 'CONFIRMO A CONFIGURAÇÃO PIX'
export const IMAGE_MAX_BYTES = 3 * 1024 * 1024
export const IMAGE_MAX_SIDE = 1200

export interface Gift {
  id: string
  title: string
  description: string
  suggestedCents: number
  mediaId: string | null
  alt: string | null
}

export interface PixPublic {
  kind: 'EMV' | 'BANK_LINK_WITH_VERIFIABLE_QR' | 'SIMULATION'
  receiver: string
  cents: number
  copyCode: string
  testOnly: boolean
}

export interface GiftDetail extends Gift { pix: PixPublic | null }
export interface Sender { id: string; name: string }
export interface GiftProtection { mode: 'local' | 'turnstile' | 'disabled'; siteKey?: string; suggestion?: boolean }

export interface AdminGift extends Gift {
  eventId: string
  declarationCount: number
  version: number
  sortOrder: number
  published: number
  deletedAt: number | null
}

export interface GiftContributionRow {
  id: string
  giftId: string
  title: string
  senderName: string
  mode: 'INVITED' | 'FREE'
  declaredAt: number
  status: 'DECLARED'
}

export interface AdminCatalogGift extends AdminGift {
  pixState: 'PROPOSED' | 'PUBLISHED' | 'REVOKED' | 'SUSPENDED' | null
  messageCount: number
  position: number
}

export interface AdminCatalog {
  items: AdminCatalogGift[]
  hasMore: boolean
  total: number
  counts: { all: number; published: number; draft: number }
  metrics: { active: number; published: number; review: number; messages: number }
}

export interface ItemPixSummary {
  id: string
  version: number
  kind: PixPublic['kind']
  receiver: string
  cents: number
  state: 'PROPOSED' | 'PUBLISHED' | 'REVOKED' | 'SUSPENDED' | 'SUPERSEDED'
}

export interface PixAdmin {
  version: number
  simulation: boolean
  current: ItemPixSummary | null
  proposal: (ItemPixSummary & { expiresAt: number; own: boolean }) | null
  last: ItemPixSummary | null
}

export interface GiftAuditRow { id: number; action: string; targetId: string; actor: string; occurredAt: number; result: string }
